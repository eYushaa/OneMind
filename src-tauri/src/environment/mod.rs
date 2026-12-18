//! Environment detection for the Environment panel and status bar.
//!
//! Reports only what can be observed locally and synchronously. Package-manager
//! probes deliberately avoid spawning processes (that would be a fake cost in
//! Phase 1); they report the *configured* detection command instead.

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::terminal;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainProbe {
    pub name: String,
    pub command: String,
    pub detected_path: Option<String>,
    pub detected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentInfo {
    pub os: String,
    pub os_version: String,
    pub arch: String,
    pub hostname: String,
    pub username: Option<String>,
    pub shell: Option<String>,
    pub home_dir: Option<String>,
    pub path_separator: String,
    pub is_windows: bool,
    pub toolchains: Vec<ToolchainProbe>,
    pub cpu_count: usize,
}

const PROBES: &[(&str, &str)] = &[
    ("Node.js", "node"),
    ("npm", "npm"),
    ("pnpm", "pnpm"),
    ("Rust", "cargo"),
    ("Python", "python"),
    ("Git", "git"),
    ("Docker", "docker"),
];

pub fn detect() -> Result<EnvironmentInfo> {
    let shell = terminal::detect_profiles()
        .into_iter()
        .find(|p| p.available)
        .map(|p| p.program);

    let toolchains = PROBES
        .iter()
        .map(|(name, command)| {
            let detected_path = terminal::which(command);
            ToolchainProbe {
                name: (*name).to_string(),
                command: (*command).to_string(),
                detected: detected_path.is_some(),
                detected_path,
            }
        })
        .collect();

    Ok(EnvironmentInfo {
        os: std::env::consts::OS.to_string(),
        os_version: os_version(),
        arch: std::env::consts::ARCH.to_string(),
        hostname: hostname(),
        username: std::env::var("USERNAME")
            .or_else(|_| std::env::var("USER"))
            .ok(),
        shell,
        home_dir: std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .ok(),
        path_separator: std::path::MAIN_SEPARATOR.to_string(),
        is_windows: cfg!(windows),
        toolchains,
        cpu_count: std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(1),
    })
}

fn hostname() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "unknown".to_string())
}

fn os_version() -> String {
    // `os_info` is intentionally not a dependency; the OS family is enough for
    // the Environment panel in Phase 1.
    std::env::var("OS").unwrap_or_else(|_| std::env::consts::OS.to_string())
}
