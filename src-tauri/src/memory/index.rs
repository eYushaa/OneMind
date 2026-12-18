//! Memory status reporting for the Settings and Memory panels.

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::storage::Database;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryStatus {
    pub enabled: bool,
    pub initialized: bool,
    pub scope: String,
    pub document_count: i64,
    pub symbol_count: i64,
    pub backend: String,
}

impl MemoryStatus {
    /// Reads settings + real row counts so the UI can never display a number
    /// that does not exist in the database.
    pub fn load(db: &Database, workspace_id: Option<&str>) -> Result<Self> {
        fn flag(db: &Database, key: &str, fallback: bool) -> bool {
            db.get_setting(key)
                .ok()
                .flatten()
                .and_then(|v| serde_json::from_str::<bool>(&v).ok())
                .unwrap_or(fallback)
        }
        fn text(db: &Database, key: &str, fallback: &str) -> String {
            db.get_setting(key)
                .ok()
                .flatten()
                .and_then(|v| serde_json::from_str::<String>(&v).ok())
                .unwrap_or_else(|| fallback.to_string())
        }

        let enabled = flag(db, "memory.enabled", false);
        let initialized = flag(db, "memory.initialized", false);
        let scope = text(db, "memory.scope", "workspace");
        Ok(Self {
            enabled,
            initialized,
            scope,
            document_count: db.count_memory_documents(workspace_id)?,
            symbol_count: db.count_memory_symbols(workspace_id)?,
            backend: "SQLite · file names".to_string(),
        })
    }
}

/// Only index workspace-relative names. File contents stay on disk.
pub fn files(db: &Database, id: &str, refresh: bool, query: &str) -> Result<Vec<String>> {
    let workspace = db.get_workspace(id)?;
    let status = MemoryStatus::load(db, Some(id))?;
    if !workspace.is_active || !status.enabled || status.scope == "off" {
        return Ok(vec![]);
    }
    let limit = db
        .get_setting("memory.maxDocuments")?
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(2000)
        .clamp(100, 100000);
    if refresh {
        let root = std::path::PathBuf::from(&workspace.root_path);
        let mut paths = Vec::new();
        for entry in ignore::WalkBuilder::new(&root)
            .hidden(true)
            .follow_links(false)
            .filter_entry(|e| {
                !matches!(
                    e.file_name().to_str(),
                    Some("node_modules" | "target" | "dist" | "build" | "vendor" | "__pycache__")
                )
            })
            .build()
            .flatten()
        {
            if entry.file_type().is_some_and(|t| t.is_file()) {
                if let Ok(relative) = entry.path().strip_prefix(&root) {
                    paths.push(relative.to_string_lossy().to_string());
                    if paths.len() >= limit {
                        break;
                    }
                }
            }
        }
        let mut conn = db.raw_lock();
        let tx = conn.transaction()?;
        tx.execute(
            "DELETE FROM memory_documents WHERE workspace_id=?1 AND doc_type='filename'",
            [id],
        )?;
        let now = crate::storage::models::now_ms();
        {
            let mut stmt=tx.prepare("INSERT INTO memory_documents(id,workspace_id,path,doc_type,updated_at,created_at) VALUES (?1,?2,?3,'filename',?4,?4)")?;
            for path in paths {
                stmt.execute(rusqlite::params![
                    crate::storage::models::new_id(),
                    id,
                    path,
                    now
                ])?;
            }
        }
        tx.commit()?;
    }
    let conn = db.raw_lock();
    let mut stmt=conn.prepare("SELECT w.name || ' / ' || d.path FROM memory_documents d JOIN workspaces w ON d.workspace_id=w.id WHERE d.doc_type='filename' AND (?1 OR w.id=?2) AND instr(lower(d.path),lower(?3))>0 ORDER BY w.name,d.path LIMIT 100")?;
    let rows = stmt.query_map(
        rusqlite::params![status.scope == "global", id, query],
        |row| row.get::<_, String>(0),
    )?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn index_follows_scope_and_ignores_build_output() {
        let db = Database::open_in_memory().unwrap();
        let dir = std::env::temp_dir().join(crate::storage::models::new_id());
        std::fs::create_dir_all(dir.join("target")).unwrap();
        std::fs::write(dir.join("project.md"), "local only").unwrap();
        std::fs::write(dir.join("target/output.log"), "build").unwrap();
        let ws = db
            .insert_workspace(&dir.to_string_lossy(), "Test", "folder", true)
            .unwrap();
        db.set_active_workspace(&ws.id).unwrap();
        assert!(files(&db, &ws.id, true, "").unwrap().is_empty());
        db.set_setting("memory.enabled", "true", "global").unwrap();
        assert_eq!(files(&db, &ws.id, true, "").unwrap(), ["Test / project.md"]);
        assert!(files(&db, &ws.id, false, "other").unwrap().is_empty());
        db.set_setting("memory.scope", r#""off""#, "global")
            .unwrap();
        assert!(files(&db, &ws.id, false, "").unwrap().is_empty());
        std::fs::remove_file(dir.join("project.md")).unwrap();
        std::fs::remove_file(dir.join("target/output.log")).unwrap();
        std::fs::remove_dir(dir.join("target")).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
