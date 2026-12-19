//! Owns the single SQLite connection and exposes typed repository methods.
//!
//! Concurrency model: one `parking_lot::Mutex<Connection>`. Desktop workloads
//! are bursty and small, so a single serialized connection is simpler and safer
//! than a pool, and it removes any chance of `SQLITE_BUSY` in normal use. WAL is
//! still enabled so external tooling can read the database concurrently.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use parking_lot::Mutex;
use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::error::{AppError, Result};
use crate::storage::migrations::MIGRATIONS;
use crate::storage::models::*;

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
    path: PathBuf,
}

fn bool_from_int(v: i64) -> bool {
    v != 0
}

fn map_workspace(row: &Row<'_>) -> rusqlite::Result<Workspace> {
    Ok(Workspace {
        id: row.get("id")?,
        name: row.get("name")?,
        root_path: row.get("root_path")?,
        kind: row.get("kind")?,
        is_trusted: bool_from_int(row.get("is_trusted")?),
        is_active: bool_from_int(row.get("is_active")?),
        settings_json: row.get("settings_json")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        last_opened_at: row.get("last_opened_at")?,
    })
}

fn map_conversation(row: &Row<'_>) -> rusqlite::Result<Conversation> {
    Ok(Conversation {
        id: row.get("id")?,
        workspace_id: row.get("workspace_id")?,
        title: row.get("title")?,
        kind: row.get("kind")?,
        model_id: row.get("model_id")?,
        provider_id: row.get("provider_id")?,
        mode: row.get("mode")?,
        permission_profile: row.get("permission_profile")?,
        environment_id: row.get("environment_id")?,
        pinned: bool_from_int(row.get("pinned")?),
        archived: bool_from_int(row.get("archived")?),
        metadata_json: row.get("metadata_json")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        last_message_at: row.get("last_message_at")?,
    })
}

fn map_message(row: &Row<'_>) -> rusqlite::Result<Message> {
    Ok(Message {
        id: row.get("id")?,
        conversation_id: row.get("conversation_id")?,
        parent_message_id: row.get("parent_message_id")?,
        role: row.get("role")?,
        status: row.get("status")?,
        author_label: row.get("author_label")?,
        model_id: row.get("model_id")?,
        token_input: row.get("token_input")?,
        token_output: row.get("token_output")?,
        error_message: row.get::<_, Option<String>>("error_json")?
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|error| error["message"].as_str().map(str::to_owned)),
        metadata_json: row.get("metadata_json")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn map_message_part(row: &Row<'_>) -> rusqlite::Result<MessagePart> {
    Ok(MessagePart {
        id: row.get("id")?,
        message_id: row.get("message_id")?,
        ordinal: row.get("ordinal")?,
        part_type: row.get("part_type")?,
        content_json: row.get("content_json")?,
        created_at: row.get("created_at")?,
    })
}

impl Database {
    /// Opens (creating if needed) the database at `path` and runs migrations.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(&path)?;
        Self::configure(&conn)?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
            path,
        };
        db.migrate()?;
        Ok(db)
    }

    /// In-memory database used by backend unit tests.
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        Self::configure(&conn)?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
            path: PathBuf::from(":memory:"),
        };
        db.migrate()?;
        Ok(db)
    }

    fn configure(conn: &Connection) -> Result<()> {
        // WAL + NORMAL is the recommended local-first pairing. `foreign_keys`
        // is per-connection in SQLite and must be set on every connection.
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "temp_store", "MEMORY")?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        Ok(())
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn migrate(&self) -> Result<()> {
        let mut conn = self.conn.lock();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (\
                version INTEGER PRIMARY KEY,\
                name TEXT NOT NULL,\
                applied_at INTEGER NOT NULL\
            )",
        )?;
        let tx = conn.transaction()?;
        for (version, name, sql) in MIGRATIONS {
            let applied: Option<i64> = tx
                .query_row(
                    "SELECT version FROM schema_migrations WHERE version = ?1",
                    params![version],
                    |r| r.get(0),
                )
                .optional()?;
            if applied.is_some() {
                continue;
            }
            tx.execute_batch(sql)?;
            tx.execute(
                "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?1, ?2, ?3)",
                params![version, name, now_ms()],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Escape hatch for module-local queries (mcp/, skills/) that own their own
    /// SQL. Prefer adding a typed method here when a query is reused.
    pub fn raw_lock(&self) -> parking_lot::MutexGuard<'_, Connection> {
        self.conn.lock()
    }

    pub fn schema_version(&self) -> Result<i64> {
        let conn = self.conn.lock();
        let version: Option<i64> = conn
            .query_row(
                "SELECT MAX(version) FROM schema_migrations",
                [],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        Ok(version.unwrap_or(0))
    }

    pub fn size_bytes(&self) -> u64 {
        std::fs::metadata(&self.path).map(|m| m.len()).unwrap_or(0)
    }

    // ---------------------------------------------------------------- settings

    pub fn get_setting(&self, key: &str) -> Result<Option<String>> {
        let conn = self.conn.lock();
        let value = conn
            .query_row(
                "SELECT value_json FROM application_settings WHERE key = ?1",
                params![key],
                |r| r.get::<_, String>(0),
            )
            .optional()?;
        Ok(value)
    }

    pub fn set_setting(&self, key: &str, value_json: &str, scope: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO application_settings (key, value_json, scope, updated_at) \
             VALUES (?1, ?2, ?3, ?4) \
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, \
             scope = excluded.scope, updated_at = excluded.updated_at",
            params![key, value_json, scope, now_ms()],
        )?;
        Ok(())
    }

    pub fn set_settings(&self, entries: &[(String, String)], scope: &str) -> Result<()> {
        let mut conn = self.conn.lock();
        let tx = conn.transaction()?;
        let ts = now_ms();
        for (key, value) in entries {
            tx.execute(
                "INSERT INTO application_settings (key, value_json, scope, updated_at) \
                 VALUES (?1, ?2, ?3, ?4) \
                 ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, \
                 scope = excluded.scope, updated_at = excluded.updated_at",
                params![key, value, scope, ts],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn list_settings(&self) -> Result<Vec<SettingEntry>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT key, value_json, scope, updated_at FROM application_settings ORDER BY key",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(SettingEntry {
                key: r.get(0)?,
                value_json: r.get(1)?,
                scope: r.get(2)?,
                updated_at: r.get(3)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn reset_settings(&self) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM application_settings", [])?;
        Ok(())
    }

    // ------------------------------------------------------------------ counts

    pub fn count_memory_documents(&self, workspace_id: Option<&str>) -> Result<i64> {
        let conn = self.conn.lock();
        let count: i64 = match workspace_id {
            Some(id) => conn.query_row(
                "SELECT COUNT(*) FROM memory_documents WHERE workspace_id = ?1",
                params![id],
                |r| r.get(0),
            )?,
            None => conn.query_row("SELECT COUNT(*) FROM memory_documents", [], |r| r.get(0))?,
        };
        Ok(count)
    }

    pub fn count_memory_symbols(&self, workspace_id: Option<&str>) -> Result<i64> {
        let conn = self.conn.lock();
        let count: i64 = match workspace_id {
            Some(id) => conn.query_row(
                "SELECT COUNT(*) FROM memory_symbols s \
                 JOIN memory_documents d ON d.id = s.document_id WHERE d.workspace_id = ?1",
                params![id],
                |r| r.get(0),
            )?,
            None => conn.query_row("SELECT COUNT(*) FROM memory_symbols", [], |r| r.get(0))?,
        };
        Ok(count)
    }

    pub fn count_conversations_for_workspace(&self, workspace_id: &str) -> Result<i64> {
        let conn = self.conn.lock();
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM conversations WHERE workspace_id = ?1 AND deleted_at IS NULL",
            params![workspace_id],
            |r| r.get(0),
        )?;
        Ok(count)
    }

    // -------------------------------------------------------------- workspaces

    pub fn list_workspaces(&self) -> Result<Vec<Workspace>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT * FROM workspaces WHERE kind != 'system' ORDER BY is_active DESC, name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], map_workspace)?;
        collect(rows)
    }

    pub fn get_workspace(&self, id: &str) -> Result<Workspace> {
        let conn = self.conn.lock();
        conn.query_row("SELECT * FROM workspaces WHERE id = ?1", params![id], map_workspace)
            .optional()?
            .ok_or_else(|| AppError::not_found(format!("workspace {id}")))
    }

    pub fn find_workspace_by_path(&self, root_path: &str) -> Result<Option<Workspace>> {
        let conn = self.conn.lock();
        let found = conn
            .query_row(
                "SELECT * FROM workspaces WHERE root_path = ?1",
                params![root_path],
                map_workspace,
            )
            .optional()?;
        Ok(found)
    }

    pub fn insert_workspace(
        &self,
        root_path: &str,
        name: &str,
        kind: &str,
        trusted: bool,
    ) -> Result<Workspace> {
        let id = new_id();
        let ts = now_ms();
        {
            let conn = self.conn.lock();
            conn.execute(
                "INSERT INTO workspaces (id, name, root_path, kind, is_trusted, is_active, \
                 settings_json, created_at, updated_at, last_opened_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, 0, '{}', ?6, ?6, NULL)",
                params![id, name, root_path, kind, trusted as i64, ts],
            )?;
        }
        self.get_workspace(&id)
    }

    pub fn set_active_workspace(&self, id: &str) -> Result<Workspace> {
        let ts = now_ms();
        {
            let conn = self.conn.lock();
            let tx_exists: Option<String> = conn
                .query_row(
                    "SELECT id FROM workspaces WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .optional()?;
            if tx_exists.is_none() {
                return Err(AppError::not_found(format!("workspace {id}")));
            }
            conn.execute("UPDATE workspaces SET is_active = 0", [])?;
            conn.execute(
                "UPDATE workspaces SET is_active = 1, last_opened_at = ?2, updated_at = ?2 WHERE id = ?1",
                params![id, ts],
            )?;
        }
        self.get_workspace(id)
    }

    pub fn remove_workspace(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        // `kind = 'system'` rows are managed by the app and cannot be removed.
        let affected = conn.execute(
            "DELETE FROM workspaces WHERE id = ?1 AND kind != 'system'",
            params![id],
        )?;
        if affected == 0 {
            return Err(AppError::invalid("the default workspace cannot be removed"));
        }
        Ok(())
    }

    // ----------------------------------------------------------- conversations

    pub fn list_conversations(&self, include_archived: bool) -> Result<Vec<Conversation>> {
        let conn = self.conn.lock();
        let sql = if include_archived {
            "SELECT * FROM conversations WHERE deleted_at IS NULL ORDER BY pinned DESC, updated_at DESC"
        } else {
            "SELECT * FROM conversations WHERE deleted_at IS NULL AND archived = 0 \
             ORDER BY pinned DESC, updated_at DESC"
        };
        let mut stmt = conn.prepare(sql)?;
        let rows = stmt.query_map([], map_conversation)?;
        collect(rows)
    }

    pub fn get_conversation(&self, id: &str) -> Result<Conversation> {
        let conn = self.conn.lock();
        conn.query_row(
            "SELECT * FROM conversations WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            map_conversation,
        )
        .optional()?
        .ok_or_else(|| AppError::not_found(format!("conversation {id}")))
    }

    pub fn create_conversation(&self, new: &NewConversation) -> Result<Conversation> {
        let id = new_id();
        let ts = now_ms();
        let title = new
            .title
            .clone()
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| "New chat".to_string());
        {
            let conn = self.conn.lock();
            conn.execute(
                "INSERT INTO conversations (id, workspace_id, title, kind, model_id, provider_id, mode, \
                 permission_profile, environment_id, pinned, archived, metadata_json, created_at, \
                 updated_at, last_message_at, deleted_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, 0, 0, '{}', ?9, ?9, NULL, NULL)",
                params![
                    id,
                    new.workspace_id,
                    title,
                    new.kind.clone().unwrap_or_else(|| "chat".to_string()),
                    new.model_id,
                    new.provider_id,
                    new.mode.clone().unwrap_or_else(|| "agent".to_string()),
                    new.permission_profile
                        .clone()
                        .unwrap_or_else(|| "ask".to_string()),
                    ts
                ],
            )?;
        }
        self.get_conversation(&id)
    }

    pub fn update_conversation(&self, id: &str, patch: &ConversationPatch) -> Result<Conversation> {
        {
            let conn = self.conn.lock();
            let affected = conn.execute(
                "UPDATE conversations SET \
                   title = COALESCE(?2, title), \
                   pinned = COALESCE(?3, pinned), \
                   archived = COALESCE(?4, archived), \
                   model_id = COALESCE(?5, model_id), \
                   provider_id = COALESCE(?6, provider_id), \
                   mode = COALESCE(?7, mode), \
                   permission_profile = COALESCE(?8, permission_profile), \
                   workspace_id = COALESCE(?9, workspace_id), \
                   environment_id = COALESCE(?10, environment_id), \
                   updated_at = ?11 \
                 WHERE id = ?1 AND deleted_at IS NULL",
                params![
                    id,
                    patch.title,
                    patch.pinned.map(|b| b as i64),
                    patch.archived.map(|b| b as i64),
                    patch.model_id,
                    patch.provider_id,
                    patch.mode,
                    patch.permission_profile,
                    patch.workspace_id,
                    patch.environment_id,
                    now_ms()
                ],
            )?;
            if affected == 0 {
                return Err(AppError::not_found(format!("conversation {id}")));
            }
        }
        self.get_conversation(id)
    }

    /// Soft-deletes so `usage_statistics` / `agent_runs` history survives.
    pub fn delete_conversation(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        let affected = conn.execute(
            "UPDATE conversations SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
            params![id, now_ms()],
        )?;
        if affected == 0 {
            return Err(AppError::not_found(format!("conversation {id}")));
        }
        Ok(())
    }

    pub fn duplicate_conversation(&self, id: &str) -> Result<Conversation> {
        let source = self.get_conversation(id)?;
        let new_id_str = new_id();
        let ts = now_ms();
        {
            let mut db = self.conn.lock();
            let conn = db.transaction()?;
            conn.execute(
                "INSERT INTO conversations (id, workspace_id, title, kind, model_id, provider_id, mode, \
                 permission_profile, environment_id, pinned, archived, metadata_json, created_at, \
                 updated_at, last_message_at, deleted_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, 0, ?10, ?11, ?11, ?12, NULL)",
                params![
                    new_id_str,
                    source.workspace_id,
                    format!("{} (copy)", source.title),
                    source.kind,
                    source.model_id,
                    source.provider_id,
                    source.mode,
                    source.permission_profile,
                    source.environment_id,
                    source.metadata_json,
                    ts,
                    source.last_message_at
                ],
            )?;
            let rows = {
                let mut stmt = conn.prepare(
                    "SELECT id, parent_message_id FROM messages WHERE conversation_id=?1 ORDER BY created_at, rowid",
                )?;
                let rows = stmt.query_map([id], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
                })?;
                rows.collect::<rusqlite::Result<Vec<_>>>()?
            };
            let mut ids = std::collections::HashMap::new();
            for (old, _) in &rows {
                let new = new_id();
                conn.execute(
                    "INSERT INTO messages (id,conversation_id,role,status,author_label,model_id,
                     token_input,token_output,error_json,metadata_json,created_at,updated_at)
                     SELECT ?1,?2,role,CASE WHEN status='streaming' THEN 'cancelled' ELSE status END,
                     author_label,model_id,token_input,token_output,error_json,metadata_json,created_at,updated_at
                     FROM messages WHERE id=?3",
                    params![new, new_id_str, old],
                )?;
                conn.execute(
                    "INSERT INTO message_parts (id,message_id,ordinal,part_type,content_json,created_at)
                     SELECT lower(hex(randomblob(16))),?1,ordinal,part_type,content_json,created_at
                     FROM message_parts WHERE message_id=?2",
                    params![new, old],
                )?;
                ids.insert(old, new);
            }
            for (old, parent) in &rows {
                if let Some(parent) = parent.as_ref().and_then(|key| ids.get(key)) {
                    conn.execute("UPDATE messages SET parent_message_id=?1 WHERE id=?2", params![parent, ids[old]])?;
                }
            }
            conn.commit()?;
        }
        self.get_conversation(&new_id_str)
    }

    // --------------------------------------------------------------- messages

    pub fn list_messages(&self, conversation_id: &str) -> Result<Vec<Message>> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare("SELECT * FROM messages WHERE conversation_id = ?1 ORDER BY created_at ASC, rowid ASC")?;
        let rows = stmt.query_map(params![conversation_id], map_message)?;
        collect(rows)
    }

    pub fn list_message_parts(&self, message_ids: &[String]) -> Result<Vec<MessagePart>> {
        if message_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; message_ids.len()].join(",");
        let sql = format!(
            "SELECT * FROM message_parts WHERE message_id IN ({placeholders}) ORDER BY message_id, ordinal"
        );
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(rusqlite::params_from_iter(message_ids), map_message_part)?;
        collect(rows)
    }

    pub(super) fn insert_message(tx: &Connection, conversation_id: &str, role: &str, body: &str) -> Result<String> {
        let id = new_id();
        let part_id = new_id();
        let ts = now_ms();
        tx.execute(
            "INSERT INTO messages (id, conversation_id, parent_message_id, role, status, \
             author_label, model_id, token_input, token_output, error_json, metadata_json, \
             created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, 'complete', NULL, NULL, NULL, NULL, NULL, '{}', ?4, ?4)",
            params![id, conversation_id, role, ts],
        )?;
        tx.execute(
            "INSERT INTO message_parts (id, message_id, ordinal, part_type, content_json, created_at) \
             VALUES (?1, ?2, 0, 'text', ?3, ?4)",
            params![
                part_id,
                id,
                serde_json::json!({ "text": body }).to_string(),
                ts
            ],
        )?;
        tx.execute(
            "UPDATE conversations SET last_message_at = ?2, updated_at = ?2 WHERE id = ?1",
            params![conversation_id, ts],
        )?;
        if role == "user" {
            tx.execute(
                "UPDATE conversations SET title = ?2 WHERE id = ?1 AND title IN ('New chat', '') AND COALESCE((SELECT value_json FROM application_settings WHERE key='behavior.autoTitleConversations'),'true')='true'",
                params![conversation_id, body.trim().chars().take(60).collect::<String>()],
            )?;
        }
        Ok(id)
    }

    pub fn create_message(&self, conversation_id: &str, role: &str, body: &str) -> Result<Message> {
        let mut conn = self.conn.lock();
        let tx = conn.transaction()?;
        let id = Self::insert_message(&tx, conversation_id, role, body)?;
        tx.commit()?;
        conn.query_row("SELECT * FROM messages WHERE id = ?1", params![id], map_message)
            .map_err(AppError::from)
    }

    // ----------------------------------------------------------------- export

    pub fn export_conversation(&self, id: &str) -> Result<ConversationExport> {
        let conversation = self.get_conversation(id)?;
        let messages = self.list_messages(id)?;
        let ids: Vec<String> = messages.iter().map(|m| m.id.clone()).collect();
        let parts = self.list_message_parts(&ids)?;
        Ok(ConversationExport {
            format: "onemind.conversation".to_string(),
            version: 1,
            exported_at: now_ms(),
            conversation,
            messages,
            message_parts: parts,
        })
    }

    // ----------------------------------------------------------------- search

    pub fn search_conversations(&self, query: &str, limit: i64) -> Result<Vec<Conversation>> {
        let like = format!("%{}%", query.replace('%', "\\%").replace('_', "\\_"));
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT * FROM conversations \
             WHERE deleted_at IS NULL AND (title LIKE ?1 ESCAPE '\\' OR id IN (\
               SELECT DISTINCT conversation_id FROM messages WHERE conversation_id IS NOT NULL AND id IN (\
                 SELECT message_id FROM message_parts WHERE content_json LIKE ?1 ESCAPE '\\'))) \
             ORDER BY updated_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![like, limit], map_conversation)?;
        collect(rows)
    }

    // ------------------------------------------------------------------ usage

    pub fn usage_summary(&self) -> Result<UsageSummary> {
        let conn = self.conn.lock();
        let conversations: i64 = conn.query_row(
            "SELECT COUNT(*) FROM conversations WHERE deleted_at IS NULL",
            [],
            |r| r.get(0),
        )?;
        let messages: i64 = conn.query_row("SELECT COUNT(*) FROM messages", [], |r| r.get(0))?;
        let (input_tokens, output_tokens, cost_usd) = conn.query_row(
            "SELECT COALESCE(SUM(input_tokens),0), COALESCE(SUM(output_tokens),0), \
             COALESCE(SUM(cost_usd),0.0) FROM usage_statistics",
            [],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, f64>(2)?)),
        )?;
        drop(conn);
        Ok(UsageSummary {
            conversations,
            messages,
            input_tokens,
            output_tokens,
            cost_usd,
            database_path: self.path.to_string_lossy().to_string(),
            database_size_bytes: self.size_bytes(),
            schema_version: self.schema_version()?,
        })
    }

    // ----------------------------------------------------------- mcp / skills

    pub fn list_mcp_servers(&self) -> Result<Vec<crate::mcp::McpServer>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT id, name, transport, command, args_json, enabled, status, last_error, tool_count \
             FROM mcp_servers ORDER BY name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], |r| {
            let args_json: String = r.get("args_json")?;
            Ok(crate::mcp::McpServer {
                id: r.get("id")?,
                name: r.get("name")?,
                transport: r.get("transport")?,
                command: r.get("command")?,
                args: serde_json::from_str(&args_json).unwrap_or_default(),
                enabled: bool_from_int(r.get("enabled")?),
                status: r.get("status")?,
                last_error: r.get("last_error")?,
                tool_count: r.get("tool_count")?,
            })
        })?;
        collect(rows)
    }

    pub fn list_skills(&self) -> Result<Vec<crate::skills::SkillEntry>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT id, name, display_name, description, source_path, source_kind, enabled, last_loaded_at \
             FROM skills ORDER BY name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(crate::skills::SkillEntry {
                id: r.get("id")?,
                name: r.get("name")?,
                display_name: r.get("display_name")?,
                description: r.get("description")?,
                source_path: r.get("source_path")?,
                source_kind: r.get("source_kind")?,
                enabled: bool_from_int(r.get("enabled")?),
                last_loaded_at: r.get("last_loaded_at")?,
            })
        })?;
        collect(rows)
    }

    pub fn list_model_providers(&self) -> Result<Vec<crate::providers::ProviderWithModels>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT id, provider_kind, display_name, base_url, enabled, is_default, status, credential_profile_id \
             FROM model_providers ORDER BY is_default DESC, display_name COLLATE NOCASE",
        )?;
        let providers = stmt.query_map([], |r| {
            Ok(crate::providers::ProviderConfig {
                id: r.get("id")?,
                kind: r.get("provider_kind")?,
                display_name: r.get("display_name")?,
                base_url: r.get("base_url")?,
                enabled: bool_from_int(r.get("enabled")?),
                is_default: bool_from_int(r.get("is_default")?),
                status: r.get("status")?,
                credential_profile_id: r.get("credential_profile_id")?,
                has_credential: r.get::<_, Option<String>>("credential_profile_id")?.is_some(),
            })
        })?;
        let mut out = Vec::new();
        for provider in providers {
            let provider = provider?;
            let provider_kind = provider.kind.clone();
            let mut model_stmt = conn.prepare(
                "SELECT id, provider_id, model_key, display_name, context_window, max_output_tokens, \
                 supports_tools, supports_vision, enabled, favorite, input_price_per_mtok, output_price_per_mtok FROM models WHERE provider_id = ?1 ORDER BY favorite DESC, display_name",
            )?;
            let models = model_stmt.query_map(params![provider.id], |r| {
                Ok(crate::providers::ModelDescriptor {
                    id: r.get("id")?,
                    provider_id: r.get("provider_id")?,
                    model_key: r.get("model_key")?,
                    display_name: r.get("display_name")?,
                    context_window: r.get("context_window")?,
                    max_output_tokens: r.get("max_output_tokens")?,
                    supports_tools: bool_from_int(r.get("supports_tools")?),
                    supports_vision: bool_from_int(r.get("supports_vision")?),
                    enabled: bool_from_int(r.get("enabled")?),
                    favorite: bool_from_int(r.get("favorite")?),
                    is_local: matches!(provider_kind.as_str(), "ollama" | "lm-studio"),
                    input_price_per_mtok: r.get("input_price_per_mtok")?,
                    output_price_per_mtok: r.get("output_price_per_mtok")?,
                })
            })?;
            out.push(crate::providers::ProviderWithModels {
                provider,
                models: collect(models)?,
                credential_profiles: Vec::new(),
            });
        }
        Ok(out)
    }

    pub fn upsert_model_provider(
        &self,
        kind: &str,
        display_name: &str,
        base_url: Option<&str>,
        is_default: bool,
        config_json: &str,
        status: &str,
    ) -> Result<String> {
        let id = new_id();
        let ts = now_ms();
        let conn = self.conn.lock();
        if is_default {
            conn.execute("UPDATE model_providers SET is_default = 0", [])?;
        }
        conn.execute(
            "INSERT INTO model_providers (id, provider_kind, display_name, base_url, enabled, is_default, \
             status, config_json, credential_ref, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7, NULL, ?8, ?8)",
            params![
                id,
                kind,
                display_name,
                base_url,
                is_default as i64,
                status,
                config_json,
                ts
            ],
        )?;
        Ok(id)
    }

    // ------------------------------------------------------------ diagnostics

    /// Lightweight integrity probe used by `get_diagnostics`.
    pub fn diagnostics(&self) -> Result<Vec<(String, i64)>> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT 'workspaces', COUNT(*) FROM workspaces \
             UNION ALL SELECT 'conversations', COUNT(*) FROM conversations \
             UNION ALL SELECT 'messages', COUNT(*) FROM messages \
             UNION ALL SELECT 'settings', COUNT(*) FROM application_settings \
             UNION ALL SELECT 'mcp_servers', COUNT(*) FROM mcp_servers \
             UNION ALL SELECT 'agent_profiles', COUNT(*) FROM agent_profiles",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
        collect(rows)
    }
}

fn collect<T>(rows: rusqlite::MappedRows<'_, impl FnMut(&Row<'_>) -> rusqlite::Result<T>>) -> Result<Vec<T>> {
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_apply_and_are_idempotent() {
        let db = Database::open_in_memory().unwrap();
        let first = db.schema_version().unwrap();
        assert!(first >= 2);
        db.migrate().unwrap();
        assert_eq!(db.schema_version().unwrap(), first);
    }

    #[test]
    fn conversation_roundtrip() {
        let db = Database::open_in_memory().unwrap();
        let created = db
            .create_conversation(&NewConversation {
                workspace_id: None,
                title: None,
                model_id: None,
                provider_id: None,
                mode: None,
                permission_profile: None,
                kind: None,
            })
            .unwrap();
        assert_eq!(created.title, "New chat");

        db.create_message(&created.id, "user", "hello world").unwrap();
        let messages = db.list_messages(&created.id).unwrap();
        assert_eq!(messages.len(), 1);

        let pinned = db
            .update_conversation(
                &created.id,
                &ConversationPatch {
                    pinned: Some(true),
                    ..Default::default()
                },
            )
            .unwrap();
        assert!(pinned.pinned);

        let copy = db.duplicate_conversation(&created.id).unwrap();
        assert!(copy.title.ends_with("(copy)"));

        let exported = db.export_conversation(&created.id).unwrap();
        assert_eq!(exported.messages.len(), 1);
        assert_eq!(exported.message_parts.len(), 1);
        let copied = db.export_conversation(&copy.id).unwrap();
        assert_eq!(copied.messages.len(), 1);
        assert_ne!(copied.messages[0].id, exported.messages[0].id);
        assert_eq!(copied.message_parts[0].message_id, copied.messages[0].id);
        assert_eq!(copied.message_parts[0].content_json, exported.message_parts[0].content_json);

        db.delete_conversation(&created.id).unwrap();
        assert!(db.get_conversation(&created.id).is_err());
    }

    #[test]
    fn first_provider_and_profile_save_together() {
        use crate::providers::{CredentialProfile, ProviderConfig};
        let db = Database::open_in_memory().unwrap();
        let config = ProviderConfig {
            id: new_id(),
            kind: "nvidia".into(),
            display_name: "NVIDIA NIM".into(),
            base_url: Some("https://integrate.api.nvidia.com/v1".into()),
            enabled: true,
            is_default: true,
            status: "configured".into(),
            credential_profile_id: Some(new_id()),
            has_credential: true,
        };
        let profile = CredentialProfile {
            id: config.credential_profile_id.clone().unwrap(),
            provider_id: config.id.clone(),
            label: "Default".into(),
            storage_kind: "os_keychain".into(),
            has_credential: true,
            is_active: true,
            created_at: now_ms(),
            updated_at: now_ms(),
        };
        let failed = db.save_provider(&config, Some(&profile), || Err(AppError::internal("locked")));
        assert!(failed.is_err());
        assert!(db.list_model_providers().unwrap().is_empty());
        assert!(db.list_credential_profiles(&config.id).unwrap().is_empty());
        db.save_provider(&config, Some(&profile), || Ok(())).unwrap();
        assert!(db.require_credential_profile(&config.id, &profile.id).is_ok());
        assert!(db.require_credential_profile("other", &profile.id).is_err());
        assert!(db.get_provider(&config.id).unwrap().has_credential);
        assert!(db.list_credential_profiles(&config.id).unwrap()[0].is_active);
    }

    #[test]
    fn startup_lookup_finds_hidden_home_workspace() {
        let db = Database::open_in_memory().unwrap();
        let home = r"C:\Users\Test User";
        let system = db.insert_workspace(home, "Home", "system", true).unwrap();
        assert!(db.list_workspaces().unwrap().is_empty());
        let found = db.find_workspace_by_path(home).unwrap().unwrap();
        assert_eq!(found.id, system.id);
    }

    #[test]
    fn run_error_message_round_trips() {
        let db = Database::open_in_memory().unwrap();
        let conversation = db
            .create_conversation(&NewConversation {
                workspace_id: None,
                title: None,
                model_id: None,
                provider_id: None,
                mode: None,
                permission_profile: None,
                kind: None,
            })
            .unwrap();
        let run_id = db
            .create_run(&conversation.id, None, "Merhaba!", "agent", None, None)
            .unwrap();
        assert_eq!(db.get_run(&run_id).unwrap().error_message, None);
        db.set_run_state(
            &run_id,
            "failed",
            "failed",
            Some("provider timed out after 60s"),
            Some("Partial output kept."),
        )
        .unwrap();
        let run = db.get_run(&run_id).unwrap();
        assert_eq!(run.status, "failed");
        assert_eq!(
            run.error_message.as_deref(),
            Some("provider timed out after 60s")
        );
        db.set_run_state(&run_id, "running", "generating", None, None)
            .unwrap();
        assert_eq!(db.get_run(&run_id).unwrap().error_message, None);
    }

    #[test]
    fn settings_reset_and_workspace_paths() {
        let db = Database::open_in_memory().unwrap();
        db.set_setting("appearance.theme", "\"dark\"", "application")
            .unwrap();
        assert_eq!(
            db.get_setting("appearance.theme").unwrap().as_deref(),
            Some("\"dark\"")
        );
        db.reset_settings().unwrap();
        assert!(db.get_setting("appearance.theme").unwrap().is_none());

        // Windows paths with spaces must round-trip untouched.
        let path = "C:\\Users\\Test User\\My Projects\\OneMind Demo";
        let ws = db
            .insert_workspace(path, "OneMind Demo", "folder", true)
            .unwrap();
        assert_eq!(ws.root_path, path);
        let active = db.set_active_workspace(&ws.id).unwrap();
        assert!(active.is_active);
    }
}
