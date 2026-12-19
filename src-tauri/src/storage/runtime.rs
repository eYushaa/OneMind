//! Persistence for provider configuration and live agent runs.

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::agent::events::{AgentEvent, AgentEventKind};
use crate::error::{AppError, Result};
use crate::providers::{ModelDescriptor, ProviderConfig, TokenUsage};

use super::models::{new_id, now_ms};
use super::Database;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentRunRecord {
    pub id: String,
    pub conversation_id: String,
    pub workspace_id: Option<String>,
    pub status: String,
    pub state: String,
    pub goal: Option<String>,
    pub mode: Option<String>,
    pub model_id: Option<String>,
    pub provider_id: Option<String>,
    pub recovery_note: Option<String>,
    pub error_message: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItemRecord {
    pub id: String,
    pub title: String,
    pub detail: Option<String>,
    pub status: String,
    pub ordinal: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPlanRecord {
    pub id: String,
    pub title: String,
    pub status: String,
    pub run_id: Option<String>,
    pub items: Vec<TaskItemRecord>,
}

impl Database {
    pub fn get_provider(&self, id: &str) -> Result<ProviderConfig> {
        let conn = self.raw_lock();
        conn.query_row(
            "SELECT id, provider_kind, display_name, base_url, enabled, is_default, status, credential_profile_id FROM model_providers WHERE id = ?1",
            params![id],
            |row| {
                Ok(ProviderConfig {
                    id: row.get(0)?,
                    kind: row.get(1)?,
                    display_name: row.get(2)?,
                    base_url: row.get(3)?,
                    enabled: row.get::<_, i64>(4)? != 0,
                    is_default: row.get::<_, i64>(5)? != 0,
                    status: row.get(6)?,
                    credential_profile_id: row.get(7)?,
                    has_credential: row.get::<_, Option<String>>(7)?.is_some(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found(format!("provider {id}")))
    }

    pub fn list_credential_profiles(&self, provider_id: &str) -> Result<Vec<crate::providers::CredentialProfile>> {
        let conn = self.raw_lock();
        let active = conn.query_row(
            "SELECT credential_profile_id FROM model_providers WHERE id=?1",
            params![provider_id],
            |row| row.get::<_, Option<String>>(0),
        ).optional()?.flatten();
        let mut statement = conn.prepare(
            "SELECT id, provider_id, label, storage_kind, secret_ref, created_at, updated_at FROM credential_profile_references WHERE provider_id=?1 ORDER BY created_at",
        )?;
        let rows = statement.query_map(params![provider_id], |row| {
            let id: String = row.get(0)?;
            Ok(crate::providers::CredentialProfile {
                is_active: active.as_deref() == Some(id.as_str()),
                has_credential: row.get::<_, Option<String>>(4)?.is_some(),
                id,
                provider_id: row.get(1)?,
                label: row.get(2)?,
                storage_kind: row.get(3)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })?;
        let mut profiles = Vec::new();
        for row in rows {
            profiles.push(row?);
        }
        Ok(profiles)
    }

    pub fn save_credential_profile(&self, profile: &crate::providers::CredentialProfile) -> Result<()> {
        let conn = self.raw_lock();
        Self::write_credential_profile(&conn, profile)
    }

    fn write_credential_profile(conn: &rusqlite::Connection, profile: &crate::providers::CredentialProfile) -> Result<()> {
        conn.execute(
            "INSERT INTO credential_profile_references (id, provider_id, label, storage_kind, secret_ref, scopes_json, created_at, updated_at) VALUES (?1, ?2, ?3, 'os_keychain', ?4, '[]', ?5, ?6) ON CONFLICT(id) DO UPDATE SET label=excluded.label, secret_ref=excluded.secret_ref, updated_at=excluded.updated_at",
            params![profile.id, profile.provider_id, profile.label, profile.id, profile.created_at, profile.updated_at],
        )?;
        Ok(())
    }

    pub fn require_credential_profile(&self, provider_id: &str, profile_id: &str) -> Result<()> {
        let conn = self.raw_lock();
        let exists = conn.query_row(
            "SELECT 1 FROM credential_profile_references WHERE id=?1 AND provider_id=?2",
            params![profile_id, provider_id],
            |_| Ok(()),
        ).optional()?.is_some();
        if !exists {
            return Err(AppError::not_found("credential profile"));
        }
        Ok(())
    }

    pub fn set_credential_profile(&self, provider_id: &str, profile_id: &str) -> Result<()> {
        self.require_credential_profile(provider_id, profile_id)?;
        let conn = self.raw_lock();
        conn.execute(
            "UPDATE model_providers SET credential_profile_id=?2, updated_at=?3 WHERE id=?1",
            params![provider_id, profile_id, now_ms()],
        )?;
        Ok(())
    }

    pub fn delete_credential_profile(&self, provider_id: &str, profile_id: &str) -> Result<Option<String>> {
        let mut conn = self.raw_lock();
        let transaction = conn.transaction()?;
        let active = transaction.query_row(
            "SELECT credential_profile_id FROM model_providers WHERE id=?1",
            params![provider_id],
            |row| row.get::<_, Option<String>>(0),
        ).optional()?.flatten();
        transaction.execute("DELETE FROM credential_profile_references WHERE id=?1 AND provider_id=?2", params![profile_id, provider_id])?;
        let replacement = if active.as_deref() == Some(profile_id) {
            let next = transaction.query_row(
                "SELECT id FROM credential_profile_references WHERE provider_id=?1 ORDER BY created_at LIMIT 1",
                params![provider_id],
                |row| row.get::<_, String>(0),
            ).optional()?;
            transaction.execute(
                "UPDATE model_providers SET credential_profile_id=?2, updated_at=?3 WHERE id=?1",
                params![provider_id, next, now_ms()],
            )?;
            next
        } else {
            active
        };
        transaction.commit()?;
        Ok(replacement)
    }

    pub fn save_provider(
        &self,
        config: &ProviderConfig,
        profile: Option<&crate::providers::CredentialProfile>,
        store_key: impl FnOnce() -> Result<()>,
    ) -> Result<()> {
        let timestamp = now_ms();
        let mut connection = self.raw_lock();
        let conn = connection.transaction()?;
        if config.is_default {
            conn.execute("UPDATE model_providers SET is_default = 0", [])?;
        }
        conn.execute(
            "INSERT INTO model_providers (id, provider_kind, display_name, base_url, enabled, is_default, status, config_json, credential_ref, credential_profile_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '{}', NULL, ?8, ?9, ?9) ON CONFLICT(id) DO UPDATE SET provider_kind=excluded.provider_kind, display_name=excluded.display_name, base_url=excluded.base_url, enabled=excluded.enabled, is_default=excluded.is_default, status=excluded.status, credential_profile_id=COALESCE(excluded.credential_profile_id, model_providers.credential_profile_id), updated_at=excluded.updated_at",
            params![config.id, config.kind, config.display_name, config.base_url, config.enabled as i64, config.is_default as i64, config.status, config.credential_profile_id, timestamp],
        )?;
        // The profile references its provider. Roll back both if the keychain fails.
        if let Some(profile) = profile {
            Self::write_credential_profile(&conn, profile)?;
            store_key()?;
        }
        conn.commit()?;
        Ok(())
    }

    pub fn delete_provider(&self, id: &str) -> Result<()> {
        let conn = self.raw_lock();
        if conn.execute("DELETE FROM model_providers WHERE id = ?1", params![id])? == 0 {
            return Err(AppError::not_found(format!("provider {id}")));
        }
        Ok(())
    }

    pub fn set_provider_status(&self, id: &str, status: &str) -> Result<()> {
        let conn = self.raw_lock();
        conn.execute(
            "UPDATE model_providers SET status = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, status, now_ms()],
        )?;
        Ok(())
    }

    pub fn cache_discovered_models(&self, config: &ProviderConfig, models: &[ModelDescriptor]) -> Result<()> {
        let mut conn = self.raw_lock();
        let tx = conn.transaction()?;
        // Ignore responses from an endpoint or credential profile changed during the request.
        if tx.execute(
            "UPDATE model_providers SET status='reachable', updated_at=?1
             WHERE id=?2 AND base_url IS ?3 AND credential_profile_id IS ?4 AND enabled=1",
            params![now_ms(), config.id, config.base_url, config.credential_profile_id],
        )? == 0 {
            return Err(AppError::Unavailable("Provider configuration changed. Refresh models again.".into()));
        }
        {
            // Keep stable IDs, manual edits, prices, favorites and disabled models across refreshes.
            let mut insert = tx.prepare(
                "INSERT INTO models (id, provider_id, model_key, display_name, context_window,
                 max_output_tokens, supports_tools, supports_vision, input_price_per_mtok,
                 output_price_per_mtok, enabled, favorite, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                 ON CONFLICT(provider_id, model_key) DO NOTHING",
            )?;
            for model in models {
                insert.execute(params![
                    model.id, config.id, model.model_key, model.display_name, model.context_window,
                    model.max_output_tokens, model.supports_tools, model.supports_vision,
                    model.input_price_per_mtok, model.output_price_per_mtok, model.enabled,
                    model.favorite, now_ms(),
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn upsert_model(&self, model: &ModelDescriptor) -> Result<()> {
        let conn = self.raw_lock();
        conn.execute(
            "INSERT INTO models (id, provider_id, model_key, display_name, context_window, max_output_tokens, supports_tools, supports_vision, input_price_per_mtok, output_price_per_mtok, enabled, favorite, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13) ON CONFLICT(provider_id, model_key) DO UPDATE SET display_name=excluded.display_name, context_window=COALESCE(excluded.context_window, models.context_window), max_output_tokens=COALESCE(excluded.max_output_tokens, models.max_output_tokens), supports_tools=excluded.supports_tools, supports_vision=excluded.supports_vision, input_price_per_mtok=COALESCE(excluded.input_price_per_mtok, models.input_price_per_mtok), output_price_per_mtok=COALESCE(excluded.output_price_per_mtok, models.output_price_per_mtok), enabled=excluded.enabled",
            params![model.id, model.provider_id, model.model_key, model.display_name, model.context_window, model.max_output_tokens, model.supports_tools as i64, model.supports_vision as i64, model.input_price_per_mtok, model.output_price_per_mtok, model.enabled as i64, model.favorite as i64, now_ms()],
        )?;
        Ok(())
    }

    pub fn get_model(&self, id: &str) -> Result<ModelDescriptor> {
        let conn = self.raw_lock();
        conn.query_row(
            "SELECT m.id, m.provider_id, m.model_key, m.display_name, m.context_window, m.max_output_tokens, m.supports_tools, m.supports_vision, m.enabled, m.favorite, m.input_price_per_mtok, m.output_price_per_mtok, p.provider_kind FROM models m JOIN model_providers p ON p.id=m.provider_id WHERE m.id=?1",
            params![id],
            |row| {
                let kind = row.get::<_, String>(12)?;
                Ok(ModelDescriptor {
                    id: row.get(0)?, provider_id: row.get(1)?, model_key: row.get(2)?, display_name: row.get(3)?,
                    context_window: row.get(4)?, max_output_tokens: row.get(5)?, supports_tools: row.get::<_, i64>(6)? != 0,
                    supports_vision: row.get::<_, i64>(7)? != 0, enabled: row.get::<_, i64>(8)? != 0,
                    favorite: row.get::<_, i64>(9)? != 0, input_price_per_mtok: row.get(10)?, output_price_per_mtok: row.get(11)?,
                    is_local: matches!(kind.as_str(), "ollama" | "lm-studio"),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found(format!("model {id}")))
    }

    pub fn update_model_preferences(&self, id: &str, favorite: Option<bool>, enabled: Option<bool>, input_price: Option<Option<f64>>, output_price: Option<Option<f64>>) -> Result<()> {
        let conn = self.raw_lock();
        conn.execute(
            "UPDATE models SET favorite=COALESCE(?2,favorite), enabled=COALESCE(?3,enabled), input_price_per_mtok=CASE WHEN ?4 THEN ?5 ELSE input_price_per_mtok END, output_price_per_mtok=CASE WHEN ?6 THEN ?7 ELSE output_price_per_mtok END WHERE id=?1",
            params![id, favorite.map(|value| value as i64), enabled.map(|value| value as i64), input_price.is_some(), input_price.flatten(), output_price.is_some(), output_price.flatten()],
        )?;
        Ok(())
    }

    pub fn create_run(&self, conversation_id: &str, workspace_id: Option<&str>, goal: &str, mode: &str, model_id: Option<&str>, provider_id: Option<&str>) -> Result<String> {
        let id = new_id();
        let timestamp = now_ms();
        let mut db = self.raw_lock();
        let conn = db.transaction()?;
        Self::insert_message(&conn, conversation_id, "user", goal)?;
        conn.execute(
            "INSERT INTO agent_runs (id, conversation_id, workspace_id, status, goal, mode, model_id, provider_id, started_at, state, created_at, updated_at) VALUES (?1, ?2, ?3, 'running', ?4, ?5, ?6, ?7, ?8, 'planning', ?8, ?8)",
            params![id, conversation_id, workspace_id, goal, mode, model_id, provider_id, timestamp],
        )?;
        conn.commit()?;
        Ok(id)
    }

    pub fn set_run_state(&self, id: &str, status: &str, state: &str, error: Option<&str>, recovery_note: Option<&str>) -> Result<()> {
        let timestamp = now_ms();
        let conn = self.raw_lock();
        conn.execute(
            "UPDATE agent_runs SET status=?2, state=?3, error_json=?4, recovery_note=?5, cancel_requested=CASE WHEN ?2='cancelled' THEN 1 ELSE cancel_requested END, finished_at=CASE WHEN ?2 IN ('completed','failed','cancelled') THEN ?6 ELSE finished_at END, updated_at=?6 WHERE id=?1",
            params![id, status, state, error.map(|message| serde_json::json!({"message": message}).to_string()), recovery_note, timestamp],
        )?;
        Ok(())
    }

    pub fn get_run(&self, id: &str) -> Result<AgentRunRecord> {
        let conn = self.raw_lock();
        conn.query_row(
            "SELECT id, conversation_id, workspace_id, status, state, goal, mode, model_id, provider_id, recovery_note,
                    CASE WHEN error_json IS NULL THEN NULL ELSE COALESCE(json_extract(error_json, '$.message'), error_json) END,
                    created_at, updated_at FROM agent_runs WHERE id=?1",
            params![id],
            |row| Ok(AgentRunRecord {
                id: row.get(0)?, conversation_id: row.get(1)?, workspace_id: row.get(2)?, status: row.get(3)?, state: row.get(4)?,
                goal: row.get(5)?, mode: row.get(6)?, model_id: row.get(7)?, provider_id: row.get(8)?, recovery_note: row.get(9)?,
                error_message: row.get(10)?, created_at: row.get(11)?, updated_at: row.get(12)?,
            }),
        ).optional()?.ok_or_else(|| AppError::not_found(format!("agent run {id}")))
    }

    pub fn active_run_for_conversation(&self, conversation_id: &str) -> Result<Option<String>> {
        let conn = self.raw_lock();
        conn.query_row(
            "SELECT id FROM agent_runs WHERE conversation_id=?1 AND status IN ('running','paused','waiting') ORDER BY created_at DESC LIMIT 1",
            params![conversation_id], |row| row.get(0),
        ).optional().map_err(Into::into)
    }

    pub fn append_agent_event(&self, run_id: &str, payload: &AgentEventKind) -> Result<AgentEvent> {
        let event_type = match payload {
            AgentEventKind::TeamMessage { .. } => "team_message",
            AgentEventKind::StateChanged { .. } => "state_changed",
            AgentEventKind::TextDelta { .. } => "text_delta",
            AgentEventKind::ReasoningDelta { .. } => "reasoning_delta",
            AgentEventKind::ToolCallRequested { .. } => "tool_call_requested",
            AgentEventKind::ToolCallCompleted { .. } => "tool_call_completed",
            AgentEventKind::PlanUpdated { .. } => "plan_updated",
            AgentEventKind::Usage { .. } => "usage",
            AgentEventKind::ApprovalRequested { .. } => "approval_requested",
            AgentEventKind::QuestionRequested { .. } => "question_requested",
            AgentEventKind::ApprovalResolved { .. } => "approval_resolved",
            AgentEventKind::MessageUpdated { .. } => "message_updated",
            AgentEventKind::RunNotice { .. } => "run_notice",
        };
        let conn = self.raw_lock();
        let sequence: i64 = conn.query_row("SELECT COALESCE(MAX(sequence),0)+1 FROM agent_events WHERE run_id=?1", params![run_id], |row| row.get(0))?;
        let timestamp = now_ms();
        let event = AgentEvent { run_id: run_id.into(), sequence, created_at: timestamp, payload: payload.clone() };
        conn.execute(
            "INSERT INTO agent_events (id, run_id, sequence, event_type, payload_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![new_id(), run_id, sequence, event_type, serde_json::to_string(payload)?, timestamp],
        )?;
        Ok(event)
    }

    pub fn list_agent_events(&self, run_id: &str) -> Result<Vec<AgentEvent>> {
        let conn = self.raw_lock();
        let mut statement = conn.prepare("SELECT run_id, sequence, payload_json, created_at FROM agent_events WHERE run_id=?1 ORDER BY sequence")?;
        let rows = statement.query_map(params![run_id], |row| {
            let payload: String = row.get(2)?;
            Ok(AgentEvent { run_id: row.get(0)?, sequence: row.get(1)?, payload: serde_json::from_str(&payload).unwrap_or(AgentEventKind::RunNotice { message: "Unreadable persisted event".into(), level: "error".into() }), created_at: row.get(3)? })
        })?;
        let mut output = Vec::new();
        for row in rows { output.push(row?); }
        Ok(output)
    }

    pub fn latest_run_for_conversation(&self, conversation_id: &str) -> Result<Option<String>> {
        let conn = self.raw_lock();
        conn.query_row("SELECT id FROM agent_runs WHERE conversation_id=?1 ORDER BY created_at DESC LIMIT 1", params![conversation_id], |row| row.get(0)).optional().map_err(Into::into)
    }

    pub fn create_streaming_message(&self, conversation_id: &str, model_id: Option<&str>) -> Result<String> {
        let id = new_id();
        let timestamp = now_ms();
        let conn = self.raw_lock();
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, status, model_id, metadata_json, created_at, updated_at) VALUES (?1, ?2, 'assistant', 'streaming', ?3, '{}', ?4, ?4)",
            params![id, conversation_id, model_id, timestamp],
        )?;
        conn.execute(
            "INSERT INTO message_parts (id, message_id, ordinal, part_type, content_json, created_at) VALUES (?1, ?2, 0, 'text', ?3, ?4)",
            params![new_id(), id, serde_json::json!({"text": ""}).to_string(), timestamp],
        )?;
        Ok(id)
    }

    pub fn append_web_sources(&self, message_id: &str, ordinal: usize, sources: &serde_json::Value) -> Result<()> {
        self.raw_lock().execute(
            "INSERT INTO message_parts (id,message_id,ordinal,part_type,content_json,created_at)
             VALUES (?1,?2,?3,'web_sources',?4,?5)",
            params![new_id(),message_id,ordinal,sources.to_string(),now_ms()],
        )?;
        Ok(())
    }

    pub fn append_message_delta(&self, message_id: &str, delta: &str, reasoning: bool) -> Result<()> {
        let conn = self.raw_lock();
        let kind = if reasoning { "reasoning" } else { "text" };
        let updated = conn.execute(
            "UPDATE message_parts SET content_json=json_set(content_json,'$.text',
                COALESCE(json_extract(content_json,'$.text'),'') || ?3)
             WHERE message_id=?1 AND part_type=?2",
            params![message_id, kind, delta],
        )?;
        if updated == 0 {
            conn.execute(
                "INSERT INTO message_parts (id,message_id,ordinal,part_type,content_json,created_at)
                 VALUES (?1,?2,?3,?4,json_object('text',?5),?6)",
                params![new_id(), message_id, if reasoning { -1 } else { 0 }, kind, delta, now_ms()],
            )?;
        }
        Ok(())
    }

    pub fn finish_message(&self, message_id: &str, status: &str, usage: Option<&TokenUsage>, error: Option<&str>) -> Result<()> {
        let conn = self.raw_lock();
        conn.execute(
            "UPDATE messages SET status=?2, token_input=COALESCE(?3,token_input), token_output=COALESCE(?4,token_output), error_json=?5, updated_at=?6 WHERE id=?1",
            params![message_id, status, usage.map(|usage| usage.input_tokens), usage.map(|usage| usage.output_tokens), error.map(|message| serde_json::json!({"message": message}).to_string()), now_ms()],
        )?;
        Ok(())
    }

    pub fn record_tool_call(&self, run_id: &str, call_id: &str, tool_name: &str, arguments: &Value, status: &str, approval_state: &str) -> Result<()> {
        let timestamp = now_ms();
        let conn = self.raw_lock();
        conn.execute(
            "INSERT INTO tool_calls (id, run_id, tool_name, arguments_json, status, approval_state, started_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) ON CONFLICT(id) DO UPDATE SET arguments_json=excluded.arguments_json, status=excluded.status, approval_state=excluded.approval_state",
            params![call_id, run_id, tool_name, arguments.to_string(), status, approval_state, timestamp],
        )?;
        Ok(())
    }

    pub fn finish_tool_call(&self, call_id: &str, ok: bool, output: &Value, error: Option<&str>, duration_ms: i64, truncated: bool) -> Result<()> {
        let timestamp = now_ms();
        let conn = self.raw_lock();
        conn.execute("UPDATE tool_calls SET status=?2, finished_at=?3 WHERE id=?1", params![call_id, if ok { "completed" } else { "failed" }, timestamp])?;
        conn.execute(
            "INSERT INTO tool_results (id, tool_call_id, ok, output_json, error_text, duration_ms, truncated, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![new_id(), call_id, ok as i64, output.to_string(), error, duration_ms, truncated as i64, timestamp],
        )?;
        Ok(())
    }

    pub fn recover_interrupted_runs(&self) -> Result<usize> {
        let conn = self.raw_lock();
        let count = conn.execute(
            "UPDATE agent_runs SET status='failed', state='failed', recovery_note='Application restarted while this run was active. Partial messages, tool results, and checkpoints are preserved; start a new run to continue.', finished_at=?1, updated_at=?1 WHERE status IN ('running','paused','waiting')",
            params![now_ms()],
        )?;
        conn.execute(
            "UPDATE messages SET status='error', error_json='{\"message\":\"Interrupted by application restart\"}', updated_at=?1 WHERE status='streaming'",
            params![now_ms()],
        )?;
        Ok(count)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_usage(&self, workspace_id: Option<&str>, conversation_id: &str, run_id: &str, provider_id: &str, model_id: &str, usage: &TokenUsage, cost: f64, estimated: bool) -> Result<()> {
        let conn = self.raw_lock();
        conn.execute(
            "INSERT INTO usage_statistics (id, workspace_id, conversation_id, run_id, provider_id, model_id, input_tokens, output_tokens, cached_tokens, cost_usd, cost_estimated, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![new_id(), workspace_id, conversation_id, run_id, provider_id, model_id, usage.input_tokens, usage.output_tokens, usage.cached_tokens, cost, estimated as i64, now_ms()],
        )?;
        Ok(())
    }

    pub fn queue_message(&self, conversation_id: &str, run_id: &str, body: &str) -> Result<String> {
        let id = new_id();
        let mut db = self.raw_lock();
        let conn = db.transaction()?;
        Self::insert_message(&conn, conversation_id, "user", body)?;
        conn.execute("INSERT INTO queued_messages (id, conversation_id, run_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)", params![id, conversation_id, run_id, body, now_ms()])?;
        conn.commit()?;
        Ok(id)
    }

    pub fn take_queued_messages(&self, run_id: &str) -> Result<Vec<String>> {
        let mut conn = self.raw_lock();
        let transaction = conn.transaction()?;
        let mut statement = transaction.prepare("SELECT id, body FROM queued_messages WHERE run_id=?1 AND status='queued' ORDER BY created_at")?;
        let rows = statement.query_map(params![run_id], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
        let mut output = Vec::new();
        for row in rows {
            let (id, body) = row?;
            transaction.execute("UPDATE queued_messages SET status='consumed' WHERE id=?1", params![id])?;
            output.push(body);
        }
        drop(statement);
        transaction.commit()?;
        Ok(output)
    }

    pub fn latest_plan(&self, conversation_id: &str) -> Result<Option<TaskPlanRecord>> {
        let conn = self.raw_lock();
        let plan = conn.query_row("SELECT id, title, status, run_id FROM task_plans WHERE conversation_id=?1 ORDER BY created_at DESC LIMIT 1", params![conversation_id], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, Option<String>>(3)?))).optional()?;
        let Some((id, title, status, run_id)) = plan else { return Ok(None) };
        let mut statement = conn.prepare("SELECT id, title, detail, status, ordinal FROM task_items WHERE plan_id=?1 ORDER BY ordinal")?;
        let rows = statement.query_map(params![id], |row| Ok(TaskItemRecord { id: row.get(0)?, title: row.get(1)?, detail: row.get(2)?, status: row.get(3)?, ordinal: row.get(4)? }))?;
        let mut items = Vec::new();
        for row in rows { items.push(row?); }
        Ok(Some(TaskPlanRecord { id, title, status, run_id, items }))
    }

    pub fn set_plan_status(&self, plan_id: &str, status: &str) -> Result<()> {
        if !matches!(status, "active" | "paused" | "cancelled" | "completed") {
            return Err(AppError::invalid("invalid plan status"));
        }
        let conn = self.raw_lock();
        conn.execute("UPDATE task_plans SET status=?2, updated_at=?3 WHERE id=?1", params![plan_id, status, now_ms()])?;
        Ok(())
    }
}
