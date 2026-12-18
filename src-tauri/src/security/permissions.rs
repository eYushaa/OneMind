//! Central authorization policy. Model-provided risk or approval fields are
//! never consulted; the static tool registry and this module decide everything.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::agent::AgentMode;
use crate::error::Result;
use crate::storage::models::{new_id, now_ms};
use crate::storage::Database;
use crate::tools::{ToolDescriptor, ToolRisk};

use super::PermissionProfile;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PermissionDecision {
    Allow,
    Ask,
    Deny,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRequest {
    pub id: String,
    pub run_id: String,
    pub tool_call_id: String,
    pub tool_name: String,
    pub arguments: serde_json::Value,
    pub risk: ToolRisk,
    pub created_at: i64,
}

pub fn evaluate(
    profile: PermissionProfile,
    mode: AgentMode,
    descriptor: &ToolDescriptor,
    auto_reads: bool,
    auto_writes: bool,
    auto_commands: bool,
) -> PermissionDecision {
    if matches!(mode, AgentMode::Ask | AgentMode::Plan | AgentMode::Review)
        && descriptor.risk != ToolRisk::Read
    {
        return PermissionDecision::Deny;
    }
    if profile == PermissionProfile::ReadOnly && descriptor.risk != ToolRisk::Read {
        return PermissionDecision::Deny;
    }
    if descriptor.risk == ToolRisk::Read {
        return if auto_reads || profile != PermissionProfile::Custom {
            PermissionDecision::Allow
        } else {
            PermissionDecision::Ask
        };
    }
    match profile {
        PermissionProfile::ReadOnly => PermissionDecision::Deny,
        PermissionProfile::AskBeforeChanges => PermissionDecision::Ask,
        PermissionProfile::AutoApproveWorkspaceEdits => match descriptor.risk {
            ToolRisk::Write => PermissionDecision::Allow,
            _ => PermissionDecision::Ask,
        },
        PermissionProfile::TrustedWorkspace => match descriptor.risk {
            ToolRisk::Dangerous | ToolRisk::Network => PermissionDecision::Ask,
            _ => PermissionDecision::Allow,
        },
        PermissionProfile::Custom => match descriptor.risk {
            ToolRisk::Read if auto_reads => PermissionDecision::Allow,
            ToolRisk::Write if auto_writes => PermissionDecision::Allow,
            ToolRisk::Execute if auto_commands => PermissionDecision::Allow,
            _ => PermissionDecision::Ask,
        },
    }
}

pub fn persisted_decision(
    db: &Database,
    workspace_id: &str,
    conversation_id: &str,
    tool_name: &str,
) -> Result<Option<bool>> {
    let conn = db.raw_lock();
    let decision = conn.query_row(
        "SELECT decision FROM permission_grants WHERE workspace_id = ?1 AND (conversation_id = ?2 OR conversation_id IS NULL) AND subject_kind = 'tool' AND subject = ?3 AND (expires_at IS NULL OR expires_at > ?4) ORDER BY created_at DESC LIMIT 1",
        params![workspace_id, conversation_id, tool_name, now_ms()],
        |row| row.get::<_, String>(0),
    );
    match decision {
        Ok(decision) => Ok(Some(decision == "allow")),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub fn record_decision(
    db: &Database,
    workspace_id: &str,
    conversation_id: &str,
    tool_name: &str,
    allow: bool,
    scope: &str,
) -> Result<()> {
    if scope == "once" {
        return Ok(());
    }
    let conn = db.raw_lock();
    conn.execute(
        "INSERT INTO permission_grants (id, workspace_id, conversation_id, subject_kind, subject, decision, scope, expires_at, created_at) VALUES (?1, ?2, ?3, 'tool', ?4, ?5, ?6, NULL, ?7)",
        params![
            new_id(),
            workspace_id,
            if scope == "workspace" { None } else { Some(conversation_id) },
            tool_name,
            if allow { "allow" } else { "deny" },
            scope,
            now_ms(),
        ],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::{ToolCategory, ToolDescriptor};

    fn descriptor(risk: ToolRisk) -> ToolDescriptor {
        ToolDescriptor {
            name: "test".into(),
            display_name: "Test".into(),
            description: String::new(),
            category: ToolCategory::Filesystem,
            risk,
            arguments_schema: serde_json::json!({}),
            enabled: true,
            implemented: true,
        }
    }

    #[test]
    fn read_only_modes_cannot_be_overridden_by_profile() {
        for mode in [AgentMode::Ask, AgentMode::Plan, AgentMode::Review] {
            assert_eq!(
                evaluate(PermissionProfile::TrustedWorkspace, mode, &descriptor(ToolRisk::Write), true, true, true),
                PermissionDecision::Deny
            );
        }
        assert_eq!(
            evaluate(PermissionProfile::ReadOnly, AgentMode::Agent, &descriptor(ToolRisk::Execute), true, true, true),
            PermissionDecision::Deny
        );
    }

    #[test]
    fn workspace_edit_profile_still_asks_for_commands() {
        assert_eq!(
            evaluate(PermissionProfile::AutoApproveWorkspaceEdits, AgentMode::Agent, &descriptor(ToolRisk::Write), true, false, false),
            PermissionDecision::Allow
        );
        assert_eq!(
            evaluate(PermissionProfile::AutoApproveWorkspaceEdits, AgentMode::Agent, &descriptor(ToolRisk::Execute), true, true, true),
            PermissionDecision::Ask
        );
    }
}
