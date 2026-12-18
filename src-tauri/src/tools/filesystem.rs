//! Bounded, encoding-aware workspace file operations.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use atomicwrites::{AtomicFile, OverwriteBehavior};
use encoding_rs::{UTF_16LE, UTF_8};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::error::{AppError, Result};
use crate::security::resolve_within;

pub const MAX_READ_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_WRITE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct TextDocument {
    pub bytes: Vec<u8>,
    pub text: String,
    pub encoding: String,
    pub bom: Vec<u8>,
    pub newline: String,
    pub hash: String,
}

impl TextDocument {
    pub fn read(path: &Path) -> Result<Self> {
        let mut bytes = Vec::new();
        std::fs::File::open(path)?.take(MAX_READ_BYTES as u64 + 1).read_to_end(&mut bytes)?;
        if bytes.len() > MAX_READ_BYTES {
            return Err(AppError::invalid("file exceeds the 2 MiB text-operation limit"));
        }
        let (encoding, bom_length) = if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
            ("utf-8", 3)
        } else if bytes.starts_with(&[0xff, 0xfe]) {
            ("utf-16le", 2)
        } else {
            ("utf-8", 0)
        };
        let body = &bytes[bom_length..];
        let (text, had_errors) = if encoding == "utf-16le" {
            UTF_16LE.decode_without_bom_handling(body)
        } else {
            UTF_8.decode_without_bom_handling(body)
        };
        if had_errors {
            return Err(AppError::invalid(
                "file is not valid UTF-8/UTF-16LE; binary editing is not supported",
            ));
        }
        let text = text.into_owned();
        let newline = if text.contains("\r\n") { "\r\n" } else { "\n" }.to_string();
        let bom = bytes_prefix(&bytes, bom_length);
        Ok(Self {
            hash: hash_bytes(&bytes),
            bytes,
            text,
            encoding: encoding.into(),
            bom,
            newline,
        })
    }

    pub fn encode(&self, text: &str) -> Result<Vec<u8>> {
        if text.len() > MAX_WRITE_BYTES {
            return Err(AppError::invalid("edited file exceeds the 8 MiB limit"));
        }
        let mut output = self.bom.clone();
        if self.encoding == "utf-16le" {
            output.extend(text.encode_utf16().flat_map(u16::to_le_bytes));
        } else {
            output.extend_from_slice(text.as_bytes());
        }
        if output.len() > MAX_WRITE_BYTES {
            return Err(AppError::invalid("encoded file exceeds the 8 MiB limit"));
        }
        Ok(output)
    }
}

fn bytes_prefix(bytes: &[u8], length: usize) -> Vec<u8> {
    bytes[..length].to_vec()
}

pub fn hash_bytes(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

pub fn resolve(root: &Path, arguments: &Value) -> Result<PathBuf> {
    let path = arguments["path"].as_str().unwrap_or(".");
    resolve_within(root, path)
}

pub fn relative_path(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

pub fn read_lines(path: &Path, start: usize, end: Option<usize>, max_lines: usize) -> Result<Value> {
    let document = TextDocument::read(path)?;
    let lines: Vec<&str> = document.text.split('\n').map(|line| line.strip_suffix('\r').unwrap_or(line)).collect();
    let total = lines.len();
    let start = start.max(1);
    if start > total && total > 0 {
        return Err(AppError::invalid(format!("start line {start} exceeds file length {total}")));
    }
    let requested_end = end.unwrap_or(total).min(total);
    if requested_end < start && total > 0 {
        return Err(AppError::invalid("end line must be greater than or equal to start line"));
    }
    let bounded_end = requested_end.min(start.saturating_add(max_lines).saturating_sub(1));
    let selected = if start <= bounded_end {
        lines[start - 1..bounded_end].join("\n")
    } else {
        String::new()
    };
    Ok(json!({
        "content": selected,
        "startLine": start,
        "endLine": bounded_end,
        "totalLines": total,
        "truncated": bounded_end < requested_end,
        "encoding": document.encoding,
        "newline": document.newline,
        "sha256": document.hash,
        "byteSize": document.bytes.len(),
        "lineNumbering": "1-based inclusive",
    }))
}

pub fn metadata(path: &Path) -> Result<Value> {
    let metadata = std::fs::metadata(path)?;
    let modified = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as i64);
    Ok(json!({
        "byteSize": metadata.len(),
        "isFile": metadata.is_file(),
        "isDirectory": metadata.is_dir(),
        "readonly": metadata.permissions().readonly(),
        "modifiedAt": modified,
        "sha256": if metadata.is_file() && metadata.len() <= MAX_READ_BYTES as u64 {
            Some(hash_bytes(&std::fs::read(path)?))
        } else { None },
    }))
}

pub fn assert_hash(document: &TextDocument, arguments: &Value) -> Result<()> {
    if let Some(expected) = arguments["expectedHash"].as_str() {
        if !expected.is_empty() && expected != document.hash {
            return Err(AppError::conflict(format!(
                "file changed since it was read (expected {expected}, actual {})",
                document.hash
            )));
        }
    }
    Ok(())
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<()> {
    write_atomic(path, bytes, OverwriteBehavior::AllowOverwrite)
}

fn write_atomic(path: &Path, bytes: &[u8], behavior: OverwriteBehavior) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    AtomicFile::new(path, behavior)
        .write(|file| file.write_all(bytes))
        .map_err(|error| AppError::Io(match error {
            atomicwrites::Error::Internal(error) => error,
            atomicwrites::Error::User(error) => error,
        }))
}

pub fn write_new_or_existing(path: &Path, arguments: &Value, require_new: bool) -> Result<Value> {
    let content = arguments["content"].as_str().ok_or_else(|| AppError::invalid("content is required"))?;
    if content.len() > MAX_WRITE_BYTES {
        return Err(AppError::invalid("content exceeds the 8 MiB limit"));
    }
    if require_new && path.exists() {
        return Err(AppError::conflict("file already exists"));
    }
    let (bytes, before) = if path.exists() {
        let document = TextDocument::read(path)?;
        assert_hash(&document, arguments)?;
        let normalized = if document.newline == "\r\n" && !content.contains("\r\n") {
            content.replace('\n', "\r\n")
        } else {
            content.to_string()
        };
        (document.encode(&normalized)?, Some(document.hash))
    } else {
        (content.as_bytes().to_vec(), None)
    };
    if before.is_none() {
        write_atomic(path, &bytes, OverwriteBehavior::DisallowOverwrite)?;
    } else {
        atomic_write(path, &bytes)?;
    }
    Ok(json!({
        "path": path,
        "byteSize": bytes.len(),
        "sha256Before": before,
        "sha256": hash_bytes(&bytes),
        "created": before.is_none(),
    }))
}

pub fn edit_lines(path: &Path, arguments: &Value, operation: &str) -> Result<Value> {
    let mut document = TextDocument::read(path)?;
    assert_hash(&document, arguments)?;
    let original = document.text.clone();
    let mut lines: Vec<String> = document
        .text
        .split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line).to_string())
        .collect();
    let start = arguments["startLine"].as_u64().unwrap_or(1).max(1) as usize;
    let end = arguments["endLine"].as_u64().unwrap_or(start as u64) as usize;
    if start > lines.len() + usize::from(operation == "insert") ||
        (operation != "insert" && (end < start || end > lines.len())) {
        return Err(AppError::invalid("line range is outside the file"));
    }
    match operation {
        "insert" => {
            let content = arguments["content"].as_str().ok_or_else(|| AppError::invalid("content is required"))?;
            let inserted: Vec<String> = content.replace("\r\n", "\n").split('\n').map(str::to_string).collect();
            lines.splice(start - 1..start - 1, inserted);
        }
        "replace" => {
            let content = arguments["content"].as_str().ok_or_else(|| AppError::invalid("content is required"))?;
            let replacement: Vec<String> = content.replace("\r\n", "\n").split('\n').map(str::to_string).collect();
            lines.splice(start - 1..end, replacement);
        }
        "delete" => {
            lines.drain(start - 1..end);
        }
        _ => return Err(AppError::invalid("unknown line operation")),
    }
    document.text = lines.join(&document.newline);
    let bytes = document.encode(&document.text)?;
    atomic_write(path, &bytes)?;
    Ok(edit_result(path, &original, &document.text, &document.hash, &bytes))
}

pub fn replace_text(path: &Path, arguments: &Value) -> Result<Value> {
    let mut document = TextDocument::read(path)?;
    assert_hash(&document, arguments)?;
    let search = arguments["search"].as_str().ok_or_else(|| AppError::invalid("search is required"))?;
    let replacement = arguments["replacement"].as_str().unwrap_or_default();
    if search.is_empty() {
        return Err(AppError::invalid("search cannot be empty"));
    }
    let matches = document.text.matches(search).count();
    let replace_all = arguments["replaceAll"].as_bool().unwrap_or(false);
    if !replace_all && matches != 1 {
        return Err(AppError::conflict(format!(
            "expected exactly one match, found {matches}; set replaceAll to replace every occurrence"
        )));
    }
    let original = document.text.clone();
    document.text = if replace_all {
        document.text.replace(search, replacement)
    } else {
        document.text.replacen(search, replacement, 1)
    };
    let bytes = document.encode(&document.text)?;
    atomic_write(path, &bytes)?;
    Ok(edit_result(path, &original, &document.text, &document.hash, &bytes))
}

pub fn append(path: &Path, arguments: &Value) -> Result<Value> {
    let mut document = TextDocument::read(path)?;
    assert_hash(&document, arguments)?;
    let content = arguments["content"].as_str().ok_or_else(|| AppError::invalid("content is required"))?;
    let original = document.text.clone();
    document.text.push_str(content);
    let bytes = document.encode(&document.text)?;
    atomic_write(path, &bytes)?;
    Ok(edit_result(path, &original, &document.text, &document.hash, &bytes))
}

fn edit_result(path: &Path, before: &str, after: &str, before_hash: &str, bytes: &[u8]) -> Value {
    let diff = similar::TextDiff::from_lines(before, after);
    let patch = diff
        .unified_diff()
        .context_radius(3)
        .header("a/file", "b/file")
        .to_string();
    let additions = diff.iter_all_changes().filter(|change| change.tag() == similar::ChangeTag::Insert).count();
    let deletions = diff.iter_all_changes().filter(|change| change.tag() == similar::ChangeTag::Delete).count();
    json!({
        "path": path,
        "sha256Before": before_hash,
        "sha256": hash_bytes(bytes),
        "diff": patch,
        "additions": additions,
        "deletions": deletions,
    })
}

struct PendingPatch {
    path: PathBuf,
    original: String,
    original_bytes: Option<Vec<u8>>,
    after: String,
    before_hash: String,
    bytes: Vec<u8>,
}

pub fn apply_unified_patch(root: &Path, arguments: &Value) -> Result<Value> {
    let patch = arguments["patch"].as_str().ok_or_else(|| AppError::invalid("patch is required"))?;
    let lines: Vec<&str> = patch.lines().collect();
    let mut index = 0;
    let mut pending = Vec::new();
    while index < lines.len() {
        if !lines[index].starts_with("--- ") {
            index += 1;
            continue;
        }
        let old_header = lines[index];
        index += 1;
        if index >= lines.len() || !lines[index].starts_with("+++ ") {
            return Err(AppError::invalid("unified diff is missing +++ header"));
        }
        let new_header = lines[index];
        index += 1;
        if new_header[4..].split_whitespace().next() == Some("/dev/null") {
            return Err(AppError::NotImplemented("file deletion via unified diff is unsupported".into()));
        }
        let path_header = new_header;
        let raw_path = path_header[4..].split('\t').next().unwrap_or_default();
        let clean_path = raw_path.strip_prefix("a/").or_else(|| raw_path.strip_prefix("b/")).unwrap_or(raw_path);
        let path = resolve_within(root, clean_path)?;
        if pending.iter().any(|item: &PendingPatch| item.path == path) {
            return Err(AppError::invalid("a unified diff cannot contain the same file twice"));
        }
        if old_header[4..].split_whitespace().next() == Some("/dev/null") && path.exists() {
            return Err(AppError::conflict("patch would create an existing file"));
        }
        let mut document = if path.exists() { Some(TextDocument::read(&path)?) } else { None };
        if let Some(current) = &document {
            assert_hash(current, arguments)?;
        }
        let original = document.as_ref().map(|doc| doc.text.clone()).unwrap_or_default();
        let source: Vec<String> = original.lines().map(str::to_string).collect();
        let mut output = Vec::new();
        let mut source_index = 0_usize;
        let mut has_hunk = false;
        while index < lines.len() && !lines[index].starts_with("--- ") {
            if !lines[index].starts_with("@@") {
                if lines[index].starts_with(['+', '-', ' ']) {
                    return Err(AppError::invalid("unexpected content outside patch hunk"));
                }
                index += 1;
                continue;
            }
            let (old_start, old_count, new_count) = parse_hunk_header(lines[index])?;
            has_hunk = true;
            index += 1;
            let target = if old_count == 0 { old_start } else { old_start.saturating_sub(1) };
            if target < source_index || target > source.len() {
                return Err(AppError::conflict("patch hunk line numbers do not match the file"));
            }
            output.extend(source[source_index..target].iter().cloned());
            source_index = target;
            let output_start = output.len();
            while index < lines.len() && (source_index - target < old_count || output.len() - output_start < new_count) {
                let line = lines[index];
                if line.starts_with('\\') {
                    index += 1;
                    continue;
                }
                let prefix = line.chars().next().unwrap_or(' ');
                let content = line.get(1..).unwrap_or_default();
                match prefix {
                    ' ' => {
                        if source.get(source_index).map(String::as_str) != Some(content) {
                            return Err(AppError::conflict(format!("patch context mismatch at line {}", source_index + 1)));
                        }
                        output.push(content.to_string());
                        source_index += 1;
                    }
                    '-' => {
                        if source.get(source_index).map(String::as_str) != Some(content) {
                            return Err(AppError::conflict(format!("patch deletion mismatch at line {}", source_index + 1)));
                        }
                        source_index += 1;
                    }
                    '+' => output.push(content.to_string()),
                    _ => return Err(AppError::invalid("invalid unified diff hunk line")),
                }
                index += 1;
            }
            if source_index - target != old_count || output.len() - output_start != new_count {
                return Err(AppError::invalid("incomplete unified diff hunk"));
            }
        }
        if !has_hunk {
            return Err(AppError::invalid("file patch contains no hunks"));
        }
        output.extend(source[source_index..].iter().cloned());
        let mut after = output.join("\n");
        if !output.is_empty() && (original.ends_with('\n') || (original.is_empty() && patch.ends_with('\n'))) {
            after.push('\n');
        }
        let newline = document.as_ref().map(|doc| doc.newline.as_str()).unwrap_or("\n");
        if newline == "\r\n" {
            after = after.replace('\n', "\r\n");
        }
        let bytes = if let Some(current) = &mut document {
            current.encode(&after)?
        } else {
            after.as_bytes().to_vec()
        };
        pending.push(PendingPatch {
            path,
            original,
            original_bytes: document.as_ref().map(|doc| doc.bytes.clone()),
            after,
            before_hash: document.as_ref().map(|doc| doc.hash.clone()).unwrap_or_default(),
            bytes,
        });
    }
    if pending.is_empty() {
        return Err(AppError::invalid("unified diff contains no file hunks"));
    }
    // Every hunk and hash has been validated. Recheck hashes before committing
    // the staged writes so a concurrent user edit cannot be overwritten.
    for item in &pending {
        if item.path.exists() != item.original_bytes.is_some() {
            return Err(AppError::conflict("file appeared or disappeared while preparing the patch"));
        }
        if item.path.exists() {
            let current = TextDocument::read(&item.path)?;
            if current.hash != item.before_hash {
                return Err(AppError::conflict(format!("{} changed while preparing the patch", item.path.display())));
            }
        }
    }
    let mut results = Vec::new();
    for (committed, item) in pending.iter().enumerate() {
        let behavior = if item.original_bytes.is_some() { OverwriteBehavior::AllowOverwrite } else { OverwriteBehavior::DisallowOverwrite };
        if let Err(error) = write_atomic(&item.path, &item.bytes, behavior) {
            // Best-effort rollback of writes already committed in this batch.
            // The pre-edit checkpoint remains available if the filesystem itself
            // is failing and prevents a rollback write.
            for previous in pending.iter().take(committed) {
                if let Some(bytes) = &previous.original_bytes {
                    let _ = atomic_write(&previous.path, bytes);
                } else {
                    let _ = std::fs::remove_file(&previous.path);
                }
            }
            return Err(error);
        }
        results.push(edit_result(&item.path, &item.original, &item.after, &item.before_hash, &item.bytes));
    }
    Ok(json!({"files": results, "fileCount": results.len()}))
}

fn parse_hunk_header(line: &str) -> Result<(usize, usize, usize)> {
    fn range(field: Option<&str>, sign: char) -> Result<(usize, usize)> {
        let raw = field.and_then(|s| s.strip_prefix(sign))
            .ok_or_else(|| AppError::invalid("missing unified diff range"))?;
        let (start, count) = raw.split_once(',').unwrap_or((raw, "1"));
        let start = start.parse().map_err(|_| AppError::invalid("invalid hunk start"))?;
        let count = count.parse().map_err(|_| AppError::invalid("invalid hunk length"))?;
        if start == 0 && count != 0 {
            return Err(AppError::invalid("nonempty hunk must start on a line"));
        }
        Ok((start, count))
    }
    let mut fields = line.split_whitespace();
    if fields.next() != Some("@@") {
        return Err(AppError::invalid("invalid hunk header"));
    }
    let (start, count) = range(fields.next(), '-')?;
    let (_, new_count) = range(fields.next(), '+')?;
    if fields.next() != Some("@@") {
        return Err(AppError::invalid("incomplete hunk header"));
    }
    Ok((start, count, new_count))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(name: &str, bytes: &[u8]) -> PathBuf {
        let directory = std::env::temp_dir().join(format!("onemind-fs-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn utf16_edits_preserve_encoding_and_line_endings() {
        let encode = |s: &str| s.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<_>>();
        let path = temp_file("utf16.txt", &encode("\u{feff}İlk\r\nson"));
        edit_lines(&path, &json!({"startLine": 3, "content": "üç\r\ndört"}), "insert").unwrap();
        assert_eq!(std::fs::read(path).unwrap(), encode("\u{feff}İlk\r\nson\r\nüç\r\ndört"));
    }

    #[test]
    fn patch_inserts_after_anchor_and_rejects_truncated_hunks() {
        let path = temp_file("test.txt", b"first\nlast");
        let root = path.parent().unwrap();
        let patch = "--- a/test.txt\n+++ b/test.txt\n@@ -1,0 +2,1 @@\n+middle\n";
        let truncated = patch.replace("+2,1", "+2,2");
        assert!(apply_unified_patch(root, &json!({"patch":truncated})).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"first\nlast");
        apply_unified_patch(root, &json!({"patch":patch})).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"first\nmiddle\nlast");
    }

    #[test]
    fn line_operations_are_inclusive_and_preserve_crlf_bom() {
        let path = temp_file("test.txt", b"\xef\xbb\xbfone\r\ntwo\r\nthree\r\n");
        let document = TextDocument::read(&path).unwrap();
        edit_lines(&path, &json!({"startLine": 2, "endLine": 2, "content": "changed", "expectedHash": document.hash}), "replace").unwrap();
        let bytes = std::fs::read(&path).unwrap();
        assert!(bytes.starts_with(&[0xef, 0xbb, 0xbf]));
        assert_eq!(String::from_utf8_lossy(&bytes[3..]), "one\r\nchanged\r\nthree\r\n");
    }

    #[test]
    fn stale_hash_is_a_conflict() {
        let path = temp_file("test.txt", b"one\ntwo\n");
        let error = replace_text(&path, &json!({"search": "one", "replacement": "1", "expectedHash": "stale"})).unwrap_err();
        assert_eq!(error.kind(), "conflict");
    }

    #[test]
    fn unified_patch_applies_and_rejects_bad_context() {
        let path = temp_file("test.txt", b"one\ntwo\nthree\n");
        let root = path.parent().unwrap();
        let patch = "--- a/test.txt\n+++ b/test.txt\n@@ -1,3 +1,3 @@\n one\n-two\n+2\n three\n";
        apply_unified_patch(root, &json!({"patch": patch})).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "one\n2\nthree\n");
        let bad = patch.replace(" one", " wrong");
        assert!(apply_unified_patch(root, &json!({"patch": bad})).is_err());
    }
}
