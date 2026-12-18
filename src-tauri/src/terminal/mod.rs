//! Terminal integration contracts.
//!
//! Phase 1 defines the session model and resolves the user's default shell so
//! the selector is real. No process is spawned: `TerminalManager::spawn` is
//! intentionally unimplemented and says so.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalProfile {
    pub id: String,
    pub label: String,
    pub program: String,
    /// `true` when the program was found on this machine.
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSession {
    pub id: String,
    pub profile_id: String,
    pub cwd: Option<String>,
    /// `created` | `running` | `exited` | `error`.
    pub status: String,
    pub created_at: i64,
}

/// Candidate shells, in preference order, for the host platform.
pub fn detect_profiles() -> Vec<TerminalProfile> {
    let mut candidates: Vec<(&str, &str, String)> = Vec::new();
    if cfg!(windows) {
        candidates.push(("pwsh", "PowerShell 7", "pwsh.exe".to_string()));
        candidates.push((
            "powershell",
            "Windows PowerShell",
            "powershell.exe".to_string(),
        ));
        candidates.push(("cmd", "Command Prompt", "cmd.exe".to_string()));
    } else {
        candidates.push(("bash", "Bash", "/bin/bash".to_string()));
        candidates.push(("zsh", "Zsh", "/bin/zsh".to_string()));
        candidates.push(("sh", "sh", "/bin/sh".to_string()));
    }

    candidates
        .into_iter()
        .map(|(id, label, program)| {
            let available = which(&program).is_some();
            TerminalProfile {
                id: id.to_string(),
                label: label.to_string(),
                program,
                available,
            }
        })
        .collect()
}

/// Minimal `which`: checks `PATH` for an executable, no shell involved, so it
/// works identically for paths containing spaces.
pub fn which(program: &str) -> Option<String> {
    if program.contains('/') || program.contains('\\') {
        let p = std::path::Path::new(program);
        return p.is_file().then(|| program.to_string());
    }
    let path_var = std::env::var_os("PATH")?;
    let exts: Vec<String> = if cfg!(windows) {
        std::env::var("PATHEXT")
            .unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_string())
            .split(';')
            .map(|s| s.to_ascii_lowercase())
            .collect()
    } else {
        vec![String::new()]
    };
    for dir in std::env::split_paths(&path_var) {
        let base = dir.join(program);
        if base.is_file() {
            return Some(base.to_string_lossy().to_string());
        }
        if cfg!(windows) && base.extension().is_none() {
            for ext in &exts {
                let with_ext = dir.join(format!("{program}{ext}"));
                if with_ext.is_file() {
                    return Some(with_ext.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

pub trait TerminalManager: Send + Sync {
    fn profiles(&self) -> Vec<TerminalProfile>;
    fn sessions(&self) -> Vec<TerminalSession>;
}

pub struct UnavailableTerminalManager;

impl TerminalManager for UnavailableTerminalManager {
    fn profiles(&self) -> Vec<TerminalProfile> {
        detect_profiles()
    }

    fn sessions(&self) -> Vec<TerminalSession> {
        Vec::new()
    }
}

pub fn spawn_unsupported() -> Result<()> {
    Err(AppError::NotImplemented(
        "pty-backed terminal sessions arrive in the terminal phase".into(),
    ))
}
