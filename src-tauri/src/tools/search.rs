//! Ignore-aware workspace search and explicitly approximate source-symbol tools.

use std::path::{Path, PathBuf};
use std::process::Command;

use globset::{Glob, GlobSetBuilder};
use ignore::WalkBuilder;
use regex::RegexBuilder;
use serde_json::{json, Value};

use crate::error::{AppError, Result};
use crate::security::resolve_within;

use super::filesystem::{relative_path, TextDocument};

const MAX_SEARCH_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_WALK_FILES: usize = 20_000;

fn walker(root: &Path) -> ignore::Walk {
    WalkBuilder::new(root)
        .hidden(false)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .ignore(true)
        .parents(true)
        .filter_entry(|entry| {
            let name = entry.file_name().to_string_lossy();
            !matches!(
                name.as_ref(),
                "node_modules" | "target" | "dist" | "build" | ".git" | "__pycache__" | ".venv"
            )
        })
        .build()
}

fn files(root: &Path, glob: Option<&str>) -> Result<Vec<PathBuf>> {
    let matcher = if let Some(pattern) = glob.filter(|pattern| !pattern.is_empty()) {
        let mut builder = GlobSetBuilder::new();
        builder.add(Glob::new(pattern).map_err(|error| AppError::invalid(error.to_string()))?);
        Some(builder.build().map_err(|error| AppError::invalid(error.to_string()))?)
    } else {
        None
    };
    let mut output = Vec::new();
    for entry in walker(root).filter_map(std::result::Result::ok) {
        if output.len() >= MAX_WALK_FILES {
            break;
        }
        if !entry.file_type().is_some_and(|kind| kind.is_file()) {
            continue;
        }
        let path = entry.path();
        let relative = relative_path(root, path);
        if matcher.as_ref().is_some_and(|matcher| !matcher.is_match(&relative)) {
            continue;
        }
        output.push(path.to_path_buf());
    }
    Ok(output)
}

pub fn find_files(root: &Path, arguments: &Value) -> Result<Value> {
    let pattern = arguments["pattern"].as_str().unwrap_or("*");
    let limit = arguments["maxResults"].as_u64().unwrap_or(200).clamp(1, 1000) as usize;
    let mut found = files(root, Some(pattern))?;
    found.sort();
    let truncated = found.len() > limit;
    found.truncate(limit);
    let paths: Vec<String> = found.iter().map(|path| relative_path(root, path)).collect();
    Ok(json!({"files": paths, "count": paths.len(), "truncated": truncated, "engine": "ignore-aware-rust-walker"}))
}

pub fn search(root: &Path, arguments: &Value, regex: bool) -> Result<Value> {
    let pattern = arguments["pattern"].as_str().ok_or_else(|| AppError::invalid("pattern is required"))?;
    let limit = arguments["maxResults"].as_u64().unwrap_or(200).clamp(1, 2000) as usize;
    let case_sensitive = arguments["caseSensitive"].as_bool().unwrap_or(true);
    if let Some(matches) = ripgrep(root, arguments, regex, limit, case_sensitive)? {
        return Ok(matches);
    }
    let expression = if regex {
        pattern.to_string()
    } else {
        regex::escape(pattern)
    };
    let matcher = RegexBuilder::new(&expression)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|error| AppError::invalid(error.to_string()))?;
    let mut matches = Vec::new();
    let mut scanned = 0_usize;
    'files: for path in files(root, arguments["glob"].as_str())? {
        if path.metadata().map(|meta| meta.len()).unwrap_or(MAX_SEARCH_FILE_BYTES + 1) > MAX_SEARCH_FILE_BYTES {
            continue;
        }
        let Ok(document) = TextDocument::read(&path) else { continue };
        scanned += 1;
        for (index, line) in document.text.lines().enumerate() {
            if matcher.is_match(line) {
                matches.push(json!({
                    "path": relative_path(root, &path),
                    "line": index + 1,
                    "column": matcher.find(line).map(|found| found.start() + 1).unwrap_or(1),
                    "text": line.chars().take(1000).collect::<String>(),
                }));
                if matches.len() >= limit {
                    break 'files;
                }
            }
        }
    }
    Ok(json!({
        "matches": matches,
        "count": matches.len(),
        "truncated": matches.len() >= limit,
        "filesScanned": scanned,
        "engine": "bounded-rust-walker",
        "respectsGitignore": true,
    }))
}

fn ripgrep(root: &Path, arguments: &Value, regex: bool, limit: usize, case_sensitive: bool) -> Result<Option<Value>> {
    let pattern = arguments["pattern"].as_str().unwrap_or_default();
    let mut command = Command::new("rg");
    command
        .arg("--json")
        .arg("--max-count").arg(limit.to_string())
        .arg("--max-filesize").arg("2M")
        .arg("--glob").arg("!node_modules/**")
        .arg("--glob").arg("!target/**")
        .arg("--glob").arg("!dist/**")
        .arg("--glob").arg("!build/**")
        .arg("--glob").arg("!.git/**")
        .arg("--glob").arg("!__pycache__/**")
        .arg("--glob").arg("!.venv/**")
        .current_dir(root);
    if !regex {
        command.arg("--fixed-strings");
    }
    if !case_sensitive {
        command.arg("--ignore-case");
    }
    if let Some(glob) = arguments["glob"].as_str() {
        command.arg("--glob").arg(glob);
    }
    command.arg("--").arg(pattern).arg(".");
    let output = match command.output() {
        Ok(output) => output,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    if !output.status.success() && output.status.code() != Some(1) {
        return Err(AppError::Unavailable(format!(
            "ripgrep failed: {}",
            String::from_utf8_lossy(&output.stderr).chars().take(1000).collect::<String>()
        )));
    }
    let mut matches = Vec::new();
    for line in String::from_utf8_lossy(&output.stdout).lines().take(limit * 4) {
        let Ok(value) = serde_json::from_str::<Value>(line) else { continue };
        if value["type"] != "match" {
            continue;
        }
        let data = &value["data"];
        matches.push(json!({
            "path": data["path"]["text"].as_str().unwrap_or_default().replace('\\', "/"),
            "line": data["line_number"].as_u64().unwrap_or(0),
            "column": data["submatches"][0]["start"].as_u64().unwrap_or(0) + 1,
            "text": data["lines"]["text"].as_str().unwrap_or_default().trim_end(),
        }));
        if matches.len() >= limit {
            break;
        }
    }
    Ok(Some(json!({
        "matches": matches,
        "count": matches.len(),
        "truncated": matches.len() >= limit,
        "engine": "ripgrep",
        "respectsGitignore": true,
    })))
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Symbol {
    name: String,
    kind: String,
    path: String,
    line_start: usize,
    line_end: usize,
    signature: String,
    body: Option<String>,
}

fn symbols_in(path: &Path, root: &Path) -> Option<Vec<Symbol>> {
    let document = TextDocument::read(path).ok()?;
    let extension = path.extension()?.to_string_lossy().to_ascii_lowercase();
    let pattern = match extension.as_str() {
        "rs" => r"(?m)^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(fn|struct|enum|trait|impl|mod)\s+([A-Za-z_][A-Za-z0-9_]*)",
        "py" => r"(?m)^\s*(?:async\s+)?(def|class)\s+([A-Za-z_][A-Za-z0-9_]*)",
        "js" | "jsx" | "ts" | "tsx" | "mjs" | "cjs" => r"(?m)^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)",
        "go" => r"(?m)^\s*(func|type)\s+(?:\([^)]*\)\s*)?([A-Za-z_][A-Za-z0-9_]*)",
        "java" | "cs" | "cpp" | "cc" | "c" | "h" | "hpp" => r"(?m)^\s*(?:public|private|protected|static|final|async|internal|sealed|class|struct|enum|interface|\s)+[\w<>\[\],.?]*\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^;]*\)|\{)",
        _ => return Some(Vec::new()),
    };
    let expression = regex::Regex::new(pattern).ok()?;
    let lines: Vec<&str> = document.text.lines().collect();
    let mut symbols = Vec::new();
    for (index, line) in lines.iter().enumerate() {
        let Some(captures) = expression.captures(line) else { continue };
        let (kind, name) = if extension == "java" || extension == "cs" || extension == "cpp" || extension == "cc" || extension == "c" || extension == "h" || extension == "hpp" {
            (if line.contains('(') { "function" } else { "class" }.to_string(), captures.get(1)?.as_str().to_string())
        } else {
            (captures.get(1)?.as_str().to_string(), captures.get(2)?.as_str().to_string())
        };
        let kind = match kind.as_str() {
            "fn" | "def" | "func" | "function" => "function",
            "const" | "let" | "var" if line.contains("=>") => "function",
            "struct" | "enum" | "trait" | "interface" | "type" | "class" => "class",
            other => other,
        }.to_string();
        let start = index;
        let end = body_end(&lines, start);
        symbols.push(Symbol {
            name,
            kind,
            path: relative_path(root, path),
            line_start: start + 1,
            line_end: end + 1,
            signature: line.trim().to_string(),
            body: Some(lines[start..=end].join("\n")),
        });
    }
    Some(symbols)
}

fn body_end(lines: &[&str], start: usize) -> usize {
    let signature = lines[start];
    if !signature.contains('{') {
        return start;
    }
    let mut depth = 0_i32;
    let mut seen = false;
    for (index, line) in lines.iter().enumerate().skip(start) {
        for character in line.chars() {
            if character == '{' {
                depth += 1;
                seen = true;
            } else if character == '}' {
                depth -= 1;
            }
        }
        if seen && depth <= 0 {
            return index;
        }
    }
    lines.len().saturating_sub(1).max(start)
}

pub fn symbols(root: &Path, arguments: &Value, operation: &str) -> Result<Value> {
    let candidates = if let Some(path) = arguments["path"].as_str() {
        vec![resolve_within(root, path)?]
    } else {
        files(root, arguments["glob"].as_str())?
    };
    let query = arguments["name"].as_str().or_else(|| arguments["symbol"].as_str()).unwrap_or_default();
    let kind_filter = arguments["kind"].as_str();
    let mut found = Vec::new();
    for path in candidates.into_iter().take(2000) {
        for symbol in symbols_in(&path, root).unwrap_or_default() {
            if !query.is_empty() && symbol.name != query {
                continue;
            }
            if kind_filter.is_some_and(|kind| match kind {
                "function" => symbol.kind != "function",
                "class" => symbol.kind != "class",
                _ => false,
            }) {
                continue;
            }
            found.push(symbol);
        }
    }
    if operation == "get_function_body" {
        if found.len() != 1 {
            return Err(AppError::not_found("exactly one matching function is required"));
        }
        return Ok(json!({
            "symbol": found[0],
            "analysis": "approximate-text",
            "semantic": false,
            "note": "Brace/declaration text analysis; not a compiler or tree-sitter parse.",
        }));
    }
    Ok(json!({
        "symbols": found,
        "count": found.len(),
        "analysis": "approximate-text",
        "semantic": false,
        "note": "Declaration text analysis; not a compiler or tree-sitter parse.",
    }))
}

pub fn references(root: &Path, arguments: &Value) -> Result<Value> {
    let name = arguments["name"].as_str().or_else(|| arguments["symbol"].as_str()).ok_or_else(|| AppError::invalid("name is required"))?;
    let mut search_arguments = arguments.clone();
    search_arguments["pattern"] = json!(format!(r"\b{}\b", regex::escape(name)));
    let mut result = search(root, &search_arguments, true)?;
    result["analysis"] = json!("approximate-text");
    result["semantic"] = json!(false);
    result["note"] = json!("Textual identifier references; includes comments and strings.");
    Ok(result)
}

pub fn imports(root: &Path, arguments: &Value) -> Result<Value> {
    let path = resolve_within(root, arguments["path"].as_str().unwrap_or_default())?;
    let document = TextDocument::read(&path)?;
    let imports: Vec<Value> = document
        .text
        .lines()
        .enumerate()
        .filter(|(_, line)| {
            let line = line.trim_start();
            line.starts_with("use ") || line.starts_with("import ") || line.starts_with("from ") || line.starts_with("#include") || line.starts_with("require(")
        })
        .map(|(index, line)| json!({"line": index + 1, "text": line.trim()}))
        .collect();
    Ok(json!({"path": relative_path(root, &path), "imports": imports, "analysis": "approximate-text", "semantic": false}))
}

pub fn dependencies(root: &Path) -> Result<Value> {
    let manifests = ["package.json", "Cargo.toml", "pyproject.toml", "requirements.txt", "go.mod"];
    let mut found = Vec::new();
    for name in manifests {
        let path = root.join(name);
        if path.is_file() {
            found.push(json!({"path": name, "content": TextDocument::read(&path)?.text}));
        }
    }
    Ok(json!({"manifests": found, "analysis": "manifest-text", "semantic": false}))
}

pub fn project_structure(root: &Path, arguments: &Value) -> Result<Value> {
    let max_depth = arguments["maxDepth"].as_u64().unwrap_or(3).clamp(1, 8) as usize;
    let max_entries = arguments["maxEntries"].as_u64().unwrap_or(1000).clamp(1, 5000) as usize;
    let mut entries = Vec::new();
    for entry in WalkBuilder::new(root)
        .max_depth(Some(max_depth))
        .hidden(false)
        .git_ignore(true)
        .filter_entry(|entry| !matches!(entry.file_name().to_string_lossy().as_ref(), "node_modules" | "target" | "dist" | "build" | ".git" | "__pycache__" | ".venv"))
        .build()
        .filter_map(std::result::Result::ok)
        .skip(1)
        .take(max_entries)
    {
        entries.push(json!({
            "path": relative_path(root, entry.path()),
            "isDirectory": entry.file_type().is_some_and(|kind| kind.is_dir()),
            "depth": entry.depth(),
        }));
    }
    Ok(json!({"entries": entries, "count": entries.len(), "truncated": entries.len() >= max_entries}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approximate_symbols_are_labelled_and_bounded() {
        let root = std::env::temp_dir().join(format!("onemind-search-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("main.rs"), "fn one() {\n println!(\"one\");\n}\nfn two() {}\n").unwrap();
        let result = symbols(&root, &json!({"name": "one"}), "get_function_body").unwrap();
        assert_eq!(result["semantic"], false);
        assert!(result["symbol"]["body"].as_str().unwrap().contains("println"));
        std::fs::remove_dir_all(root).unwrap();
    }
}
