//! Application-level commands: info, diagnostics, usage and file export helper.

use serde::Deserialize;
use tauri::State;

use crate::error::{AppError, Result};
use crate::storage::models::{AppInfo, UsageSummary};
use crate::AppState;

#[tauri::command]
pub fn get_app_info(state: State<'_, AppState>) -> Result<AppInfo> {
    Ok(AppInfo {
        name: "OneMind".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        identifier: state.identifier.clone(),
        tauri_version: tauri::VERSION.to_string(),
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        data_dir: state.data_dir.clone(),
        database_path: state.database_path.clone(),
        schema_version: state.db.schema_version()?,
    })
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub schema_version: i64,
    pub database_path: String,
    pub database_size_bytes: u64,
    pub table_counts: Vec<TableCount>,
    pub toolchain_ok: bool,
    pub notes: Vec<String>,
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableCount {
    pub table: String,
    pub count: i64,
}

#[tauri::command]
pub fn get_diagnostics(state: State<'_, AppState>) -> Result<Diagnostics> {
    let counts = state
        .db
        .diagnostics()?
        .into_iter()
        .map(|(table, count)| TableCount { table, count })
        .collect();
    Ok(Diagnostics {
        schema_version: state.db.schema_version()?,
        database_path: state.database_path.clone(),
        database_size_bytes: state.db.size_bytes(),
        table_counts: counts,
        toolchain_ok: true,
        notes: vec![
            "Agent execution, tools, terminal and MCP transports are not enabled in Phase 1."
                .to_string(),
        ],
    })
}

#[tauri::command]
pub fn get_usage_summary(state: State<'_, AppState>) -> Result<UsageSummary> {
    state.db.usage_summary()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WriteTextFileArgs {
    pub path: String,
    pub contents: String,
}

/// Writes an export file chosen through the native save dialog.
///
/// The path always originates from a `dialog.save` result in the frontend, so
/// it is intentionally not scoped to a workspace.
#[tauri::command]
pub fn write_text_file(args: WriteTextFileArgs) -> Result<String> {
    let path = std::path::Path::new(&args.path);
    if args.path.trim().is_empty() {
        return Err(AppError::invalid("no destination path was provided"));
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    std::fs::write(path, args.contents)?;
    Ok(path.to_string_lossy().to_string())
}
