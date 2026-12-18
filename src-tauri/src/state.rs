//! Shared application state managed by Tauri.

use std::sync::Arc;

use crate::agent::LocalAgentEngine;
use crate::security::{KeyringSecretStore, SecretStore};
use crate::storage::Database;
use crate::workspace::checkpoints::CheckpointStore;

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub agent: Arc<LocalAgentEngine>,
    pub secrets: Arc<dyn SecretStore>,
    pub checkpoints: CheckpointStore,
    pub data_dir: String,
    pub database_path: String,
    pub identifier: String,
}

impl AppState {
    pub fn new(db: Database, data_dir: String, database_path: String, identifier: String) -> Self {
        let secrets: Arc<dyn SecretStore> = Arc::new(KeyringSecretStore::new(&identifier));
        let checkpoints = CheckpointStore::new(&data_dir);
        let agent = Arc::new(LocalAgentEngine::new(
            db.clone(),
            Arc::clone(&secrets),
            std::path::PathBuf::from(&data_dir),
        ));
        Self {
            db,
            agent,
            secrets,
            checkpoints,
            data_dir,
            database_path,
            identifier,
        }
    }
}
