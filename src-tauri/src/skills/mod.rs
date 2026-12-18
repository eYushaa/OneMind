//! Skills registry: discovery + enable/disable.
//!
//! Two sources are supported in Phase 1:
//! * `~/.agents/skills/<name>/SKILL.md` — the on-disk skills format already
//!   used on this machine.
//! * registered rows in the `skills` table.
//!
//! Loading a skill's *behaviour* (injecting its instructions into a run) is a
//! later concern; Phase 1 only records and lists real files.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::storage::Database;
use crate::storage::models::{new_id, now_ms};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillEntry {
    pub id: String,
    pub name: String,
    pub display_name: Option<String>,
    pub description: Option<String>,
    pub source_path: Option<String>,
    pub source_kind: String,
    pub enabled: bool,
    pub last_loaded_at: Option<i64>,
}

/// A skill discovered on disk that has not been imported yet.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredSkill {
    pub name: String,
    pub description: Option<String>,
    pub source_path: String,
    pub imported: bool,
}

/// Root directory scanned for `SKILL.md` files.
pub fn skills_root() -> Option<PathBuf> {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(home).join(".agents").join("skills"))
}

fn frontmatter_description(markdown: &str) -> Option<String> {
    // Minimal parser: first `description:` line inside a leading `---` block.
    let mut lines = markdown.lines();
    if lines.next()?.trim() != "---" {
        return None;
    }
    for line in lines {
        let trimmed = line.trim();
        if trimmed == "---" {
            break;
        }
        if let Some(rest) = trimmed.strip_prefix("description:") {
            return Some(rest.trim().trim_matches('"').to_string());
        }
    }
    None
}

pub fn discover() -> Result<Vec<DiscoveredSkill>> {
    let Some(root) = skills_root() else {
        return Ok(Vec::new());
    };
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&root)?.flatten() {
        let skill_md = entry.path().join("SKILL.md");
        if !skill_md.is_file() {
            continue;
        }
        let text = std::fs::read_to_string(&skill_md).unwrap_or_default();
        out.push(DiscoveredSkill {
            name: entry.file_name().to_string_lossy().to_string(),
            description: frontmatter_description(&text),
            source_path: skill_md.to_string_lossy().to_string(),
            imported: false,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

/// Marks which discovered skills already exist in the database.
pub fn discover_annotated(db: &Database) -> Result<Vec<DiscoveredSkill>> {
    let existing = list(db)?;
    let mut found = discover()?;
    for skill in &mut found {
        skill.imported = existing
            .iter()
            .any(|e| e.name == skill.name || e.source_path.as_deref() == Some(&skill.source_path));
    }
    Ok(found)
}

pub fn list(db: &Database) -> Result<Vec<SkillEntry>> {
    db.list_skills()
}

pub fn import_discovered(db: &Database, name: &str) -> Result<SkillEntry> {
    let found = discover()?;
    let skill = found
        .into_iter()
        .find(|s| s.name == name)
        .ok_or_else(|| crate::error::AppError::not_found(format!("skill {name}")))?;
    let id = new_id();
    let ts = now_ms();
    {
        let conn = db.raw_lock();
        conn.execute(
            "INSERT INTO skills (id, name, display_name, description, source_path, source_kind, \
             enabled, manifest_json, last_loaded_at, created_at, updated_at) \
             VALUES (?1, ?2, ?2, ?3, ?4, 'agents_dir', 1, '{}', NULL, ?5, ?5) \
             ON CONFLICT(name) DO UPDATE SET description = excluded.description, \
             source_path = excluded.source_path, updated_at = excluded.updated_at",
            rusqlite::params![id, skill.name, skill.description, skill.source_path, ts],
        )?;
    }
    list(db)?
        .into_iter()
        .find(|s| s.name == skill.name)
        .ok_or_else(|| crate::error::AppError::internal("skill import failed"))
}

pub fn set_enabled(db: &Database, id: &str, enabled: bool) -> Result<SkillEntry> {
    {
        let conn = db.raw_lock();
        let affected = conn.execute(
            "UPDATE skills SET enabled = ?2, updated_at = ?3 WHERE id = ?1",
            rusqlite::params![id, enabled as i64, now_ms()],
        )?;
        if affected == 0 {
            return Err(crate::error::AppError::not_found(format!("skill {id}")));
        }
    }
    list(db)?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| crate::error::AppError::not_found(format!("skill {id}")))
}
