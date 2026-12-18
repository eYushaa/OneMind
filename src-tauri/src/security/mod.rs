//! Security primitives: permission profiles, path guarding and secret storage.

use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};

pub mod permissions;
pub mod secret_store;

pub use secret_store::{KeyringSecretStore, SecretStore, UnavailableSecretStore};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PermissionProfile {
    #[default]
    AskBeforeChanges,
    AutoApproveWorkspaceEdits,
    TrustedWorkspace,
    ReadOnly,
    Custom,
}

impl PermissionProfile {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::AskBeforeChanges => "ask-before-changes",
            Self::AutoApproveWorkspaceEdits => "auto-approve-workspace-edits",
            Self::TrustedWorkspace => "trusted-workspace",
            Self::ReadOnly => "read-only",
            Self::Custom => "custom",
        }
    }

    pub fn parse(value: &str) -> Self {
        match value {
            "auto-approve-workspace-edits" | "balanced" => Self::AutoApproveWorkspaceEdits,
            "trusted-workspace" | "autonomous" => Self::TrustedWorkspace,
            "read-only" => Self::ReadOnly,
            "custom" => Self::Custom,
            _ => Self::AskBeforeChanges,
        }
    }

    pub fn allows_writes(&self) -> bool {
        *self != Self::ReadOnly
    }

    pub fn is_auto_approved(&self, risk: &str) -> bool {
        match self {
            Self::AskBeforeChanges | Self::ReadOnly | Self::Custom => risk == "read" && self != &Self::AskBeforeChanges,
            Self::AutoApproveWorkspaceEdits => matches!(risk, "read" | "write"),
            Self::TrustedWorkspace => !matches!(risk, "dangerous" | "network"),
        }
    }

    pub fn description(&self) -> &'static str {
        match self {
            Self::AskBeforeChanges => "Approve every file change and command.",
            Self::AutoApproveWorkspaceEdits => "Auto-approve reads and in-workspace edits; ask for commands.",
            Self::TrustedWorkspace => "Run read/write/command steps without prompting; ask for dangerous operations.",
            Self::ReadOnly => "Inspect only — no file changes, no commands.",
            Self::Custom => "Granular grants listed in the Permissions section.",
        }
    }
}

/// Resolves `candidate` inside `root`, rejecting traversal and absolute escapes.
pub fn resolve_within(root: &Path, candidate: &str) -> Result<PathBuf> {
    let candidate_path = PathBuf::from(candidate);
    let relative = if candidate_path.is_absolute() {
        candidate_path
            .strip_prefix(root)
            .map_err(|_| AppError::invalid("path is outside the active workspace"))?
            .to_path_buf()
    } else {
        candidate_path
    };
    for component in relative.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            Component::ParentDir => return Err(AppError::invalid("path escapes the active workspace")),
            Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::invalid("absolute paths are not allowed here"));
            }
        }
    }
    let joined = root.join(relative);
    let root_canon = root
        .canonicalize()
        .map_err(|_| AppError::invalid("the active workspace root is unavailable"))?;
    let (existing_ancestor, remainder) = nearest_existing_ancestor(&joined)?;
    let ancestor_canon = existing_ancestor.canonicalize()?;
    let resolved = remainder
        .iter()
        .fold(ancestor_canon, |acc, component| acc.join(component));
    if !resolved.starts_with(&root_canon) {
        return Err(AppError::invalid("path escapes the active workspace"));
    }
    Ok(resolved)
}

fn nearest_existing_ancestor(path: &Path) -> Result<(PathBuf, Vec<std::ffi::OsString>)> {
    let mut current = path.to_path_buf();
    let mut remainder: Vec<std::ffi::OsString> = Vec::new();
    loop {
        if current.exists() {
            remainder.reverse();
            return Ok((current, remainder));
        }
        match current.file_name() {
            Some(name) => {
                remainder.push(name.to_os_string());
                current = current
                    .parent()
                    .ok_or_else(|| AppError::invalid("invalid path"))?
                    .to_path_buf();
            }
            None => return Err(AppError::invalid("invalid path")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permission_profiles_behave() {
        assert!(!PermissionProfile::AskBeforeChanges.is_auto_approved("read"));
        assert!(PermissionProfile::AutoApproveWorkspaceEdits.is_auto_approved("read"));
        assert!(!PermissionProfile::AutoApproveWorkspaceEdits.is_auto_approved("execute"));
        assert!(PermissionProfile::TrustedWorkspace.is_auto_approved("execute"));
        assert!(!PermissionProfile::TrustedWorkspace.is_auto_approved("dangerous"));
        assert!(!PermissionProfile::ReadOnly.allows_writes());
        assert_eq!(PermissionProfile::parse("nonsense"), PermissionProfile::AskBeforeChanges);
    }

    #[test]
    fn path_escape_is_rejected() {
        let root = std::env::temp_dir();
        assert!(resolve_within(&root, "../secrets.txt").is_err());
        assert!(resolve_within(&root, "nested/file.txt").is_ok());
    }
}
