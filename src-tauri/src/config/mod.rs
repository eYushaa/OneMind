//! Application configuration: paths, defaults and the typed settings model.
//!
//! `Settings` mirrors `src/shared/settings.ts` exactly. Settings are persisted
//! as individual JSON rows keyed by dotted path so a single field can be
//! written without rewriting the whole document.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::error::Result;
use crate::storage::Database;

pub mod defaults;

pub use defaults::*;

/// Resolves the OneMind data directory (`%APPDATA%\OneMind` on Windows).
pub fn data_dir(app: &AppHandle) -> Result<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| crate::error::AppError::internal(format!("no app data dir: {e}")))?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

pub fn database_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(data_dir(app)?.join("onemind.db"))
}

/// A single persisted setting.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedSetting {
    pub key: String,
    pub value: serde_json::Value,
    pub scope: String,
}

/// Reads every stored setting, returning raw JSON values keyed by path.
pub fn read_all(db: &Database) -> Result<Vec<PersistedSetting>> {
    let entries = db.list_settings()?;
    let mut out = Vec::with_capacity(entries.len());
    for entry in entries {
        let value = serde_json::from_str(&entry.value_json)
            .unwrap_or(serde_json::Value::String(entry.value_json.clone()));
        out.push(PersistedSetting {
            key: entry.key,
            value,
            scope: entry.scope,
        });
    }
    Ok(out)
}
