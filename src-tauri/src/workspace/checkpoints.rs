//! Content-addressed pre-edit snapshots with user-change-safe restoration.

use std::path::{Path, PathBuf};

use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{AppError, Result};
use crate::security::resolve_within;
use crate::storage::models::{new_id, now_ms};
use crate::storage::Database;
use crate::tools::filesystem::{atomic_write, hash_bytes};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointEntry {
    pub id: String,
    pub checkpoint_id: String,
    pub path: String,
    pub exists_before: bool,
    pub content_hash_before: Option<String>,
    pub content_hash_after: Option<String>,
    pub byte_size: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone)]
pub struct CheckpointStore {
    root: PathBuf,
}

impl CheckpointStore {
    pub fn new(data_dir: impl AsRef<Path>) -> Self {
        Self {
            root: data_dir.as_ref().join("checkpoints").join("blobs"),
        }
    }

    fn blob_path(&self, hash: &str) -> PathBuf {
        self.root.join(&hash[..2]).join(format!("{hash}.bin"))
    }

    fn save_blob(&self, bytes: &[u8]) -> Result<(String, String)> {
        let hash = hash_bytes(bytes);
        let path = self.blob_path(&hash);
        if !path.exists() {
            atomic_write(&path, bytes)?;
        }
        Ok((hash, path.to_string_lossy().to_string()))
    }

    pub fn snapshot(
        &self,
        db: &Database,
        workspace_id: &str,
        run_id: Option<&str>,
        conversation_id: Option<&str>,
        workspace_root: &Path,
        paths: &[PathBuf],
    ) -> Result<String> {
        let checkpoint_id = new_id();
        let timestamp = now_ms();
        {
            let conn = db.raw_lock();
            conn.execute(
                "INSERT INTO file_checkpoints (id, workspace_id, run_id, conversation_id, label, created_at) VALUES (?1, ?2, ?3, ?4, 'Before agent edit', ?5)",
                params![checkpoint_id, workspace_id, run_id, conversation_id, timestamp],
            )?;
        }
        for path in paths {
            let relative = path
                .strip_prefix(workspace_root)
                .unwrap_or(path)
                .to_string_lossy()
                .replace('\\', "/");
            let (exists, bytes) = if path.is_file() {
                (true, std::fs::read(path)?)
            } else {
                (false, Vec::new())
            };
            let (hash, blob) = if exists {
                let (hash, blob) = self.save_blob(&bytes)?;
                (Some(hash), Some(blob))
            } else {
                (None, None)
            };
            let conn = db.raw_lock();
            conn.execute(
                "INSERT INTO file_checkpoint_entries (id, checkpoint_id, path, exists_before, content_before, content_hash_before, byte_size, created_at, content_blob_path) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, ?8)",
                params![new_id(), checkpoint_id, relative, exists as i64, hash, bytes.len() as i64, timestamp, blob],
            )?;
        }
        Ok(checkpoint_id)
    }

    pub fn mark_after(&self, db: &Database, checkpoint_id: &str, path: &Path, workspace_root: &Path) -> Result<()> {
        let relative = path
            .strip_prefix(workspace_root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");
        let after = if path.is_file() {
            Some(hash_bytes(&std::fs::read(path)?))
        } else {
            None
        };
        let conn = db.raw_lock();
        conn.execute(
            "UPDATE file_checkpoint_entries SET content_hash_after = ?3 WHERE checkpoint_id = ?1 AND path = ?2",
            params![checkpoint_id, relative, after],
        )?;
        Ok(())
    }

    pub fn list(&self, db: &Database, run_id: Option<&str>, checkpoint_id: Option<&str>) -> Result<Vec<CheckpointEntry>> {
        let conn = db.raw_lock();
        let sql = "SELECT id, checkpoint_id, path, exists_before, content_hash_before, content_hash_after, byte_size, created_at FROM file_checkpoint_entries";
        let mut statement = match (run_id, checkpoint_id) {
            (Some(_), _) => conn.prepare(&format!("{sql} WHERE checkpoint_id IN (SELECT id FROM file_checkpoints WHERE run_id = ?1) ORDER BY created_at"))?,
            (None, Some(_)) => conn.prepare(&format!("{sql} WHERE checkpoint_id = ?1 ORDER BY created_at"))?,
            (None, None) => conn.prepare(&format!("{sql} ORDER BY created_at DESC LIMIT 500"))?,
        };
        let map = |row: &rusqlite::Row<'_>| {
            Ok(CheckpointEntry {
                id: row.get(0)?,
                checkpoint_id: row.get(1)?,
                path: row.get(2)?,
                exists_before: row.get::<_, i64>(3)? != 0,
                content_hash_before: row.get(4)?,
                content_hash_after: row.get(5)?,
                byte_size: row.get(6)?,
                created_at: row.get(7)?,
            })
        };
        let rows = match (run_id, checkpoint_id) {
            (Some(id), _) => statement.query_map(params![id], map)?,
            (None, Some(id)) => statement.query_map(params![id], map)?,
            (None, None) => statement.query_map([], map)?,
        };
        let mut output = Vec::new();
        for row in rows {
            output.push(row?);
        }
        Ok(output)
    }

    pub fn restore_file(&self, db: &Database, workspace_root: &Path, entry_id: &str) -> Result<CheckpointEntry> {
        let entry = self.list(db, None, None)?.into_iter().find(|entry| entry.id == entry_id)
            .ok_or_else(|| AppError::not_found(format!("checkpoint entry {entry_id}")))?;
        self.restore_entry(db, workspace_root, &entry)?;
        Ok(entry)
    }

    pub fn restore_run(&self, db: &Database, workspace_root: &Path, run_id: &str) -> Result<Vec<CheckpointEntry>> {
        let mut entries = self.list(db, Some(run_id), None)?;
        // Only the newest snapshot for each path describes the current agent
        // state. Older snapshots become valid as newer ones are rolled back.
        entries.sort_by_key(|entry| std::cmp::Reverse(entry.created_at));
        let mut validated = std::collections::HashSet::new();
        for entry in &entries {
            if validated.insert(entry.path.clone()) {
                self.validate_current(workspace_root, entry)?;
            }
        }
        for entry in &entries {
            self.restore_entry(db, workspace_root, entry)?;
        }
        Ok(entries)
    }

    fn validate_current(&self, workspace_root: &Path, entry: &CheckpointEntry) -> Result<PathBuf> {
        let path = resolve_within(workspace_root, &entry.path)?;
        let current = if path.is_file() {
            Some(hash_bytes(&std::fs::read(&path)?))
        } else {
            None
        };
        if current != entry.content_hash_after {
            return Err(AppError::conflict(format!(
                "{} changed after the agent edit; restore refused to overwrite user changes",
                entry.path
            )));
        }
        Ok(path)
    }

    fn restore_entry(&self, db: &Database, workspace_root: &Path, entry: &CheckpointEntry) -> Result<()> {
        let path = self.validate_current(workspace_root, entry)?;
        if entry.exists_before {
            let hash = entry.content_hash_before.as_deref().ok_or_else(|| AppError::internal("checkpoint hash is missing"))?;
            let blob_path = {
                let conn = db.raw_lock();
                conn.query_row(
                    "SELECT content_blob_path FROM file_checkpoint_entries WHERE id = ?1",
                    params![entry.id],
                    |row| row.get::<_, Option<String>>(0),
                )?
            }.ok_or_else(|| AppError::not_found("checkpoint content blob"))?;
            let bytes = std::fs::read(blob_path)?;
            if format!("{:x}", Sha256::digest(&bytes)) != hash {
                return Err(AppError::conflict("checkpoint blob failed its integrity check"));
            }
            atomic_write(&path, &bytes)?;
        } else if path.exists() {
            std::fs::remove_file(path)?;
        }
        let conn = db.raw_lock();
        conn.execute(
            "UPDATE file_checkpoint_entries SET content_hash_after = ?2 WHERE id = ?1",
            params![entry.id, entry.content_hash_before],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checkpoint_restores_and_preserves_later_user_changes() {
        let root = std::env::temp_dir().join(format!("onemind-checkpoint-{}", new_id()));
        let data = root.join("data");
        std::fs::create_dir_all(&root).unwrap();
        let file = root.join("a.txt");
        std::fs::write(&file, "before").unwrap();
        let db = Database::open_in_memory().unwrap();
        let workspace = db.insert_workspace(root.to_str().unwrap(), "test", "folder", true).unwrap();
        let store = CheckpointStore::new(&data);
        let checkpoint = store.snapshot(&db, &workspace.id, None, None, &root, std::slice::from_ref(&file)).unwrap();
        std::fs::write(&file, "agent").unwrap();
        store.mark_after(&db, &checkpoint, &file, &root).unwrap();
        let entry = store.list(&db, None, Some(&checkpoint)).unwrap().remove(0);
        store.restore_file(&db, &root, &entry.id).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "before");

        std::fs::write(&file, "agent again").unwrap();
        store.mark_after(&db, &checkpoint, &file, &root).unwrap();
        std::fs::write(&file, "user edit").unwrap();
        assert_eq!(store.restore_file(&db, &root, &entry.id).unwrap_err().kind(), "conflict");
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "user edit");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn run_restore_uses_reverse_snapshot_order() {
        let root = std::env::temp_dir().join(format!("onemind-checkpoint-run-{}", new_id()));
        let data = root.join("data");
        std::fs::create_dir_all(&root).unwrap();
        let file = root.join("a.txt");
        std::fs::write(&file, "original").unwrap();
        let db = Database::open_in_memory().unwrap();
        let workspace = db.insert_workspace(root.to_str().unwrap(), "test", "folder", true).unwrap();
        let conversation = db.create_conversation(&crate::storage::models::NewConversation {
            workspace_id: Some(workspace.id.clone()), title: None, model_id: None, provider_id: None,
            mode: None, permission_profile: None, kind: None,
        }).unwrap();
        let run = db.create_run(&conversation.id, Some(&workspace.id), "test", "agent", None, None).unwrap();
        let store = CheckpointStore::new(&data);
        for content in ["first", "second"] {
            let checkpoint = store.snapshot(&db, &workspace.id, Some(&run), Some(&conversation.id), &root, std::slice::from_ref(&file)).unwrap();
            std::fs::write(&file, content).unwrap();
            store.mark_after(&db, &checkpoint, &file, &root).unwrap();
        }
        store.restore_run(&db, &root, &run).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "original");
        std::fs::remove_dir_all(root).unwrap();
    }
}
