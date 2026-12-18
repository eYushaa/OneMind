//! Memory subsystem contracts.
//!
//! Phase 1 implements *initialisation state only*: the store records whether
//! memory is enabled, its scope and its document count. Indexing, embeddings
//! and retrieval arrive later; nothing is synthesised in the meantime.

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::storage::Database;

pub mod index;

pub use index::MemoryStatus;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MemoryScope {
    /// Only the active workspace is indexed.
    Workspace,
    /// Every registered workspace shares one index.
    Global,
    /// Memory is disabled.
    Off,
}

impl MemoryScope {
    pub fn as_str(&self) -> &'static str {
        match self {
            MemoryScope::Workspace => "workspace",
            MemoryScope::Global => "global",
            MemoryScope::Off => "off",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryDocument {
    pub id: String,
    pub workspace_id: Option<String>,
    pub path: String,
    pub title: Option<String>,
    pub doc_type: String,
    pub status: String,
    pub updated_at: i64,
}

/// Counts what is actually stored, never an optimistic guess.
pub fn document_counts(db: &Database, workspace_id: Option<&str>) -> Result<(i64, i64)> {
    let documents = db.count_memory_documents(workspace_id)?;
    let symbols = db.count_memory_symbols(workspace_id)?;
    Ok((documents, symbols))
}
