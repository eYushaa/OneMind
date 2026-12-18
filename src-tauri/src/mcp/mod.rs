//! MCP (Model Context Protocol) server registry.
//!
//! Phase 1 stores server definitions and reports their enabled/unknown status.
//! Nothing is spawned, so `status` stays `unknown` until the MCP phase proves
//! a handshake.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};
use crate::storage::Database;
use crate::storage::models::{new_id, now_ms};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServer {
    pub id: String,
    pub name: String,
    pub transport: String,
    pub command: Option<String>,
    pub args: Vec<String>,
    pub enabled: bool,
    pub status: String,
    pub last_error: Option<String>,
    pub tool_count: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMcpServer {
    pub name: String,
    pub transport: Option<String>,
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
    pub url: Option<String>,
}

pub fn list(db: &Database) -> Result<Vec<McpServer>> {
    db.list_mcp_servers()
}

pub fn add(db: &Database, new: &NewMcpServer) -> Result<McpServer> {
    let name = new.name.trim();
    if name.is_empty() {
        return Err(AppError::invalid("server name is required"));
    }
    let transport = new.transport.clone().unwrap_or_else(|| "stdio".to_string());
    if transport == "stdio" && new.command.as_deref().unwrap_or("").trim().is_empty() {
        return Err(AppError::invalid("a command is required for stdio transport"));
    }
    if transport != "stdio" && new.url.as_deref().unwrap_or("").trim().is_empty() {
        return Err(AppError::invalid("a URL is required for HTTP transports"));
    }
    let id = new_id();
    {
        let conn = db.raw_lock();
        conn.execute(
            "INSERT INTO mcp_servers (id, name, transport, command, args_json, env_json, url, \
             enabled, status, last_error, tool_count, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, '{}', ?6, 1, 'unknown', NULL, 0, ?7, ?7)",
            rusqlite::params![
                id,
                name,
                transport,
                new.command,
                serde_json::to_string(&new.args.clone().unwrap_or_default())?,
                new.url,
                now_ms()
            ],
        )?;
    }
    get(db, &id)
}

pub fn get(db: &Database, id: &str) -> Result<McpServer> {
    list(db)?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| AppError::not_found(format!("mcp server {id}")))
}

pub fn remove(db: &Database, id: &str) -> Result<()> {
    let conn = db.raw_lock();
    let affected = conn.execute("DELETE FROM mcp_servers WHERE id = ?1", rusqlite::params![id])?;
    if affected == 0 {
        return Err(AppError::not_found(format!("mcp server {id}")));
    }
    Ok(())
}

/// Connects to a server. Deliberately unimplemented in Phase 1.
pub fn connect(_db: &Database, _id: &str) -> Result<()> {
    Err(AppError::NotImplemented(
        "MCP transport handshakes arrive in the MCP phase".into(),
    ))
}
