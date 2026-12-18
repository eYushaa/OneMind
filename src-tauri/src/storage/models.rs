//! Serializable row types shared between the storage layer and Tauri commands.
//!
//! Field naming is `camelCase` on the wire so the TypeScript types in
//! `src/shared/types.ts` mirror these structs one-to-one.

use serde::{Deserialize, Serialize};

pub fn now_ms() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    pub name: String,
    pub root_path: String,
    pub kind: String,
    pub is_trusted: bool,
    pub is_active: bool,
    pub settings_json: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_opened_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub workspace_id: Option<String>,
    pub title: String,
    pub kind: String,
    pub model_id: Option<String>,
    pub provider_id: Option<String>,
    pub mode: String,
    pub permission_profile: String,
    pub environment_id: Option<String>,
    pub pinned: bool,
    pub archived: bool,
    pub metadata_json: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_message_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub conversation_id: String,
    pub parent_message_id: Option<String>,
    pub role: String,
    pub status: String,
    pub author_label: Option<String>,
    pub model_id: Option<String>,
    pub token_input: Option<i64>,
    pub token_output: Option<i64>,
    #[serde(default)]
    pub error_message: Option<String>,
    pub metadata_json: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagePart {
    pub id: String,
    pub message_id: String,
    pub ordinal: i64,
    pub part_type: String,
    pub content_json: String,
    pub created_at: i64,
}

/// Settings rows are stored as JSON strings keyed by a dotted path.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingEntry {
    pub key: String,
    pub value_json: String,
    pub scope: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageStatistic {
    pub id: String,
    pub workspace_id: Option<String>,
    pub conversation_id: Option<String>,
    pub provider_id: Option<String>,
    pub model_id: Option<String>,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cached_tokens: i64,
    pub cost_usd: f64,
    pub created_at: i64,
}

/// Aggregate returned by `usage_summary`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSummary {
    pub conversations: i64,
    pub messages: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cost_usd: f64,
    pub database_path: String,
    pub database_size_bytes: u64,
    pub schema_version: i64,
}

/// Application metadata surfaced in the titlebar / about panel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub identifier: String,
    pub tauri_version: String,
    pub platform: String,
    pub arch: String,
    pub data_dir: String,
    pub database_path: String,
    pub schema_version: i64,
}

/// Payload for creating a conversation.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewConversation {
    pub workspace_id: Option<String>,
    pub title: Option<String>,
    pub model_id: Option<String>,
    pub provider_id: Option<String>,
    pub mode: Option<String>,
    pub permission_profile: Option<String>,
    pub kind: Option<String>,
}

/// Partial update for a conversation; `None` fields are left untouched.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationPatch {
    pub title: Option<String>,
    pub pinned: Option<bool>,
    pub archived: Option<bool>,
    pub model_id: Option<String>,
    pub provider_id: Option<String>,
    pub mode: Option<String>,
    pub permission_profile: Option<String>,
    pub workspace_id: Option<String>,
    pub environment_id: Option<String>,
}

/// Export envelope written by `export_conversation`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationExport {
    pub format: String,
    pub version: i64,
    pub exported_at: i64,
    pub conversation: Conversation,
    pub messages: Vec<Message>,
    pub message_parts: Vec<MessagePart>,
}

/// Payload for registering a workspace from a native folder picker result.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewWorkspace {
    pub root_path: String,
    pub name: Option<String>,
}

/// Persisted window geometry (Phase 1: main window only).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub maximized: bool,
}
