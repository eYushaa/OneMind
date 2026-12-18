//! Agent *profiles and teams* (the declarative side of orchestration).
//!
//! This is distinct from [`crate::orchestration`], which owns execution
//! coordination. Phase 1 provides types and real persistence so the schema is
//! exercised; no agents run.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};
use crate::storage::Database;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentRole {
    Coordinator,
    Worker,
    Reviewer,
    Researcher,
    Specialist,
}

impl AgentRole {
    pub fn as_str(&self) -> &'static str {
        match self {
            AgentRole::Coordinator => "coordinator",
            AgentRole::Worker => "worker",
            AgentRole::Reviewer => "reviewer",
            AgentRole::Researcher => "researcher",
            AgentRole::Specialist => "specialist",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentProfile {
    pub id: String,
    pub name: String,
    pub display_name: Option<String>,
    pub description: Option<String>,
    pub role: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTeam {
    pub id: String,
    pub name: String,
    pub strategy: String,
    pub max_parallelism: i64,
    pub enabled: bool,
    pub member_count: i64,
}

pub fn list_profiles(db: &Database) -> Result<Vec<AgentProfile>> {
    let conn = db.raw_lock();
    let mut stmt = conn.prepare(
        "SELECT id, name, display_name, description, role, enabled FROM agent_profiles \
         ORDER BY name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(AgentProfile {
            id: r.get("id")?,
            name: r.get("name")?,
            display_name: r.get("display_name")?,
            description: r.get("description")?,
            role: r.get("role")?,
            enabled: r.get::<_, i64>("enabled")? != 0,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn create_profile(
    db: &Database,
    name: &str,
    role: AgentRole,
    description: Option<&str>,
) -> Result<AgentProfile> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid("agent profile name is required"));
    }
    let id = crate::storage::models::new_id();
    let ts = crate::storage::models::now_ms();
    {
        let conn = db.raw_lock();
        conn.execute(
            "INSERT INTO agent_profiles (id, name, display_name, description, role, system_prompt, \
             default_model_id, default_provider_id, tool_allowlist_json, capabilities_json, enabled, \
             created_at, updated_at) \
             VALUES (?1, ?2, ?2, ?3, ?4, NULL, NULL, NULL, '[]', '{}', 1, ?5, ?5)",
            rusqlite::params![id, trimmed, description, role.as_str(), ts],
        )?;
    }
    list_profiles(db)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| AppError::internal("profile creation failed"))
}

pub fn list_teams(db: &Database) -> Result<Vec<AgentTeam>> {
    let conn = db.raw_lock();
    let mut stmt = conn.prepare(
        "SELECT t.id, t.name, t.strategy, t.max_parallelism, t.enabled, \
         (SELECT COUNT(*) FROM agent_team_members m WHERE m.team_id = t.id) AS member_count \
         FROM agent_teams t ORDER BY t.name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(AgentTeam {
            id: r.get("id")?,
            name: r.get("name")?,
            strategy: r.get("strategy")?,
            max_parallelism: r.get("max_parallelism")?,
            enabled: r.get::<_, i64>("enabled")? != 0,
            member_count: r.get("member_count")?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}
