//! Context assembly contracts (§ context panel).
//!
//! Phase 1 exposes the typed context *budget* model and a file-based collection
//! that later token counting will consume.

use serde::{Deserialize, Serialize};

use crate::error::Result;

pub mod budget;

pub use budget::{BudgetReport, ContextBudget};

/// One item that will be sent to the model.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextItem {
    pub id: String,
    /// `system` | `agents_md` | `files` | `symbols` | `memory` | `history` | `attachments`.
    pub source: String,
    pub label: String,
    pub path: Option<String>,
    pub token_estimate: i64,
    pub included: bool,
    pub truncated: bool,
}

/// Assembled view rendered by the Context panel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextSnapshotView {
    pub conversation_id: String,
    pub items: Vec<ContextItem>,
    pub total_tokens: i64,
    pub budget_tokens: i64,
    pub model_id: Option<String>,
}

/// Rough token estimate used before a real tokenizer exists.
///
/// English/code averages ~4 bytes per token; this is deliberately conservative
/// and documented as an estimate wherever it is displayed.
pub fn estimate_tokens(text: &str) -> i64 {
    let bytes = text.len() as i64;
    (bytes / 4).max(1)
}

/// Convenience probe used by the Context panel when no snapshot exists yet.
pub fn empty_snapshot(conversation_id: &str, budget_tokens: i64) -> ContextSnapshotView {
    ContextSnapshotView {
        conversation_id: conversation_id.to_string(),
        items: Vec::new(),
        total_tokens: 0,
        budget_tokens,
        model_id: None,
    }
}

/// Reads AGENTS.md files from a workspace, closest-first, so the eventual
/// context builder can include them. Missing files are not an error.
pub fn collect_agents_md(root: &str) -> Result<Vec<(String, String)>> {
    let mut out = Vec::new();
    let candidate = std::path::Path::new(root).join("AGENTS.md");
    if candidate.is_file() {
        if let Ok(text) = std::fs::read_to_string(&candidate) {
            out.push((candidate.to_string_lossy().to_string(), text));
        }
    }
    Ok(out)
}
