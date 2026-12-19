//! Persisted and streamed agent event vocabulary.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "type"
)]
pub enum AgentEventKind {
    TeamMessage {
        sender: String,
        recipient: String,
        body: String,
        kind: String,
    },
    StateChanged {
        status: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error_message: Option<String>,
    },
    TextDelta {
        text: String,
        #[serde(alias = "message_id")]
        message_id: String,
    },
    ReasoningDelta {
        text: String,
        message_id: String,
    },
    ToolCallRequested {
        #[serde(alias = "tool_call_id")]
        tool_call_id: String,
        #[serde(alias = "tool_name")]
        tool_name: String,
        arguments: serde_json::Value,
    },
    ToolCallCompleted {
        #[serde(alias = "tool_call_id")]
        tool_call_id: String,
        #[serde(alias = "tool_name")]
        tool_name: String,
        ok: bool,
        output: serde_json::Value,
        #[serde(alias = "duration_ms")]
        duration_ms: i64,
    },
    PlanUpdated {
        #[serde(alias = "plan_id")]
        plan_id: String,
    },
    Usage {
        #[serde(alias = "input_tokens")]
        input_tokens: i64,
        #[serde(alias = "output_tokens")]
        output_tokens: i64,
        #[serde(alias = "cached_tokens")]
        cached_tokens: i64,
        #[serde(alias = "cost_usd")]
        cost_usd: f64,
        estimated: bool,
    },
    ApprovalRequested {
        approval: crate::security::permissions::ApprovalRequest,
    },
    QuestionRequested {
        question_id: String,
        question: String,
        options: Vec<String>,
    },
    ApprovalResolved {
        #[serde(alias = "approval_id")]
        approval_id: String,
        allow: bool,
        scope: String,
    },
    MessageUpdated {
        #[serde(alias = "message_id")]
        message_id: String,
        status: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error_message: Option<String>,
    },
    RunNotice {
        message: String,
        level: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentEvent {
    pub run_id: String,
    pub sequence: i64,
    pub created_at: i64,
    pub payload: AgentEventKind,
}

pub const AGENT_EVENT_CHANNEL: &str = "agent://event";

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn old_events_round_trip_to_frontend_field_names() {
        for (legacy, expected) in [
            (
                json!({"type":"textDelta","message_id":"m","text":"Hi"}),
                json!({"type":"textDelta","messageId":"m","text":"Hi"}),
            ),
            (
                json!({"type":"approvalResolved","approval_id":"a","allow":true,"scope":"once"}),
                json!({"type":"approvalResolved","approvalId":"a","allow":true,"scope":"once"}),
            ),
            (
                json!({"type":"usage","input_tokens":1,"output_tokens":2,"cached_tokens":0,"cost_usd":0.5,"estimated":true}),
                json!({"type":"usage","inputTokens":1,"outputTokens":2,"cachedTokens":0,"costUsd":0.5,"estimated":true}),
            ),
            (
                json!({"type":"messageUpdated","messageId":"m","status":"streaming"}),
                json!({"type":"messageUpdated","messageId":"m","status":"streaming"}),
            ),
            (
                json!({"type":"stateChanged","status":"generating"}),
                json!({"type":"stateChanged","status":"generating"}),
            ),
        ] {
            let event: AgentEventKind = serde_json::from_value(legacy).unwrap();
            assert_eq!(serde_json::to_value(event).unwrap(), expected);
            serde_json::from_value::<AgentEventKind>(expected).unwrap();
        }
    }

    #[test]
    fn terminal_events_carry_error_message() {
        let message: AgentEventKind = serde_json::from_value(
            json!({"type":"messageUpdated","messageId":"m","status":"error","errorMessage":"provider timed out"}),
        )
        .unwrap();
        assert_eq!(
            serde_json::to_value(message).unwrap(),
            json!({"type":"messageUpdated","messageId":"m","status":"error","errorMessage":"provider timed out"})
        );
        let state: AgentEventKind = serde_json::from_value(
            json!({"type":"stateChanged","status":"failed","errorMessage":"provider timed out"}),
        )
        .unwrap();
        assert_eq!(
            serde_json::to_value(state).unwrap(),
            json!({"type":"stateChanged","status":"failed","errorMessage":"provider timed out"})
        );
    }
}
