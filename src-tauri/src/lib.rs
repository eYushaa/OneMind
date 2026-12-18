//! OneMind backend.
//!
//! Module layout follows §27: each top-level module is a bounded domain with
//! real types and behaviour for its phase. The desktop foundation, provider
//! transports, local agent loop, permission-aware tools and checkpoints share
//! the same SQLite persistence and typed error contract.

pub mod agent;
pub mod agents;
pub mod commands;
pub mod config;
pub mod context;
pub mod diagnostics;
pub mod environment;
pub mod error;
pub mod mcp;
pub mod memory;
pub mod orchestration;
pub mod providers;
pub mod security;
pub mod skills;
pub mod state;
pub mod storage;
pub mod terminal;
pub mod tools;
pub mod workspace;

pub use error::{AppError, Result};
pub use state::AppState;

use tauri::Manager;

/// Boots the OneMind desktop application.
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = config::data_dir(&handle)?;
            let db_path = config::database_path(&handle)?;
            let db = storage::Database::open(&db_path)?;
            db.recover_interrupted_runs()?;

            // Seed any setting that has never been written, so the frontend can
            // always read a complete settings document.
            let missing: Vec<(String, String)> = config::defaults::DEFAULTS
                .iter()
                .filter(|(key, _)| db.get_setting(key).ok().flatten().is_none())
                .map(|(key, value)| ((*key).to_string(), (*value).to_string()))
                .collect();
            if !missing.is_empty() {
                db.set_settings(&missing, "application")?;
            }

            // Register a system workspace so the app is useful before the user
            // has chosen a folder. It cannot be removed from the UI.
            let home = std::env::var("USERPROFILE")
                .or_else(|_| std::env::var("HOME"))
                .unwrap_or_else(|_| data_dir.to_string_lossy().to_string());
            // list_workspaces deliberately hides system rows from the picker.
            if db.find_workspace_by_path(&home)?.is_none() {
                let system = db.insert_workspace(&home, "Home", "system", true)?;
                db.set_active_workspace(&system.id)?;
            }

            let identifier = app.config().identifier.clone();
            let state = AppState::new(
                db,
                data_dir.to_string_lossy().to_string(),
                db_path.to_string_lossy().to_string(),
                identifier,
            );
            state.agent.set_app_handle(handle);
            app.manage(state);
            Ok(())
        })
        .invoke_handler(commands::handlers())
        .run(tauri::generate_context!())
        .expect("error while running OneMind");
}
