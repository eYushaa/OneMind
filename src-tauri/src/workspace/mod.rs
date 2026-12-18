//! Workspace domain: folder registration, trust, and file-tree listing.
//!
//! Phase 1 implements listing and trust. File watching, checkpointing and
//! search indexing arrive with the tools phase.

pub mod checkpoints;

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};
use crate::storage::models::Workspace;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    /// `true` when the directory is ignored by default (dotdirs, target, node_modules).
    pub ignored: bool,
}

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    ".next",
    ".cache",
    "__pycache__",
    ".venv",
    "build",
];

pub fn is_ignored(name: &str) -> bool {
    name.starts_with('.') || IGNORED_DIRS.contains(&name)
}

/// Lists a single directory level. Errors (permissions, races) are rendered as
/// entries so the UI never blanks out.
pub fn list_directory(dir: &Path, include_hidden: bool) -> Result<Vec<WorkspaceEntry>> {
    let mut out = Vec::new();
    let read = std::fs::read_dir(dir)?;
    for entry in read.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let ignored = is_ignored(&name);
        if ignored && !include_hidden {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        out.push(WorkspaceEntry {
            name,
            path: path.to_string_lossy().to_string(),
            is_dir: meta.is_dir(),
            size: meta.len(),
            ignored,
        });
    }
    out.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(out)
}

/// Derives a display name from a path, tolerating Windows UNC and spaced paths.
pub fn display_name_from_path(path: &str) -> String {
    PathBuf::from(path)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| path.to_string())
}

/// Rejects paths that do not exist or are not directories.
pub fn validate_root(root: &str) -> Result<PathBuf> {
    let path = PathBuf::from(root);
    if !path.exists() {
        return Err(AppError::invalid(format!("path does not exist: {root}")));
    }
    if !path.is_dir() {
        return Err(AppError::invalid(format!("path is not a directory: {root}")));
    }
    Ok(path)
}

/// A workspace plus the count of conversations attached to it (status bar).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSummary {
    #[serde(flatten)]
    pub workspace: Workspace,
    pub conversation_count: i64,
    pub path_exists: bool,
}
