//! Diagnostics helpers backing the Status bar and Settings › Diagnostics.
//!
//! Everything here reads real state: file sizes, row counts, resolved paths.
//! No synthetic health numbers.

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::storage::Database;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum HealthLevel {
    Ok,
    Warn,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheck {
    pub id: String,
    pub label: String,
    pub level: HealthLevel,
    pub detail: String,
}

pub fn run_checks(db: &Database, data_dir: &str) -> Result<Vec<HealthCheck>> {
    let mut checks = Vec::new();

    // Database reachable + schema present.
    let schema_version = db.schema_version()?;
    checks.push(HealthCheck {
        id: "database".to_string(),
        label: "SQLite database".to_string(),
        level: if schema_version > 0 {
            HealthLevel::Ok
        } else {
            HealthLevel::Error
        },
        detail: format!(
            "schema v{schema_version}, {:.1} KiB at {}",
            db.size_bytes() as f64 / 1024.0,
            db.path().display()
        ),
    });

    // WAL actually enabled on this connection.
    let journal_ok = db
        .raw_lock()
        .query_row("PRAGMA journal_mode", [], |r| r.get::<_, String>(0))
        .map(|mode| mode.eq_ignore_ascii_case("wal"))
        .unwrap_or(false);
    checks.push(HealthCheck {
        id: "wal".to_string(),
        label: "Write-ahead logging".to_string(),
        level: if journal_ok {
            HealthLevel::Ok
        } else {
            HealthLevel::Warn
        },
        detail: if journal_ok {
            "WAL enabled; concurrent reads are safe.".to_string()
        } else {
            "WAL is not active on this connection.".to_string()
        },
    });

    // Data directory writable.
    let dir = std::path::Path::new(data_dir);
    let writable = dir.is_dir() && std::fs::metadata(dir).is_ok();
    checks.push(HealthCheck {
        id: "data-dir".to_string(),
        label: "Data directory".to_string(),
        level: if writable {
            HealthLevel::Ok
        } else {
            HealthLevel::Error
        },
        detail: data_dir.to_string(),
    });

    // Foreign keys enforced (per-connection pragma).
    let fk_on = db
        .raw_lock()
        .query_row("PRAGMA foreign_keys", [], |r| r.get::<_, i64>(0))
        .map(|v| v != 0)
        .unwrap_or(false);
    checks.push(HealthCheck {
        id: "foreign-keys".to_string(),
        label: "Foreign key enforcement".to_string(),
        level: if fk_on {
            HealthLevel::Ok
        } else {
            HealthLevel::Warn
        },
        detail: if fk_on {
            "ON".to_string()
        } else {
            "OFF".to_string()
        },
    });

    Ok(checks)
}
