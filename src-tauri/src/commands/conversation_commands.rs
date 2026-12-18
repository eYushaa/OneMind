//! Conversation and message commands.

use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::error::{AppError, Result};
use crate::storage::models::{
    Conversation, ConversationExport, ConversationPatch, Message, MessagePart, NewConversation,
};
use crate::AppState;

#[tauri::command]
pub fn list_conversations(
    state: State<'_, AppState>,
    include_archived: Option<bool>,
) -> Result<Vec<Conversation>> {
    state.db.list_conversations(include_archived.unwrap_or(false))
}

#[tauri::command]
pub fn get_conversation(state: State<'_, AppState>, id: String) -> Result<Conversation> {
    state.db.get_conversation(&id)
}

#[tauri::command]
pub fn create_conversation(
    state: State<'_, AppState>,
    args: NewConversation,
) -> Result<Conversation> {
    // Default to the active workspace so new chats land somewhere real.
    let workspace_id = match args.workspace_id.clone() {
        Some(id) => Some(id),
        None => state
            .db
            .list_workspaces()?
            .into_iter()
            .find(|w| w.is_active)
            .map(|w| w.id),
    };
    state.db.create_conversation(&NewConversation {
        workspace_id,
        ..args
    })
}

#[tauri::command]
pub fn update_conversation(
    state: State<'_, AppState>,
    id: String,
    patch: ConversationPatch,
) -> Result<Conversation> {
    state.db.update_conversation(&id, &patch)
}

#[tauri::command]
pub fn delete_conversation(state: State<'_, AppState>, id: String) -> Result<()> {
    state.db.delete_conversation(&id)
}

#[tauri::command]
pub fn duplicate_conversation(state: State<'_, AppState>, id: String) -> Result<Conversation> {
    state.db.duplicate_conversation(&id)
}

#[tauri::command]
pub fn export_conversation(state: State<'_, AppState>, id: String) -> Result<ConversationExport> {
    state.db.export_conversation(&id)
}

#[tauri::command]
pub async fn export_conversation_to_file(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Option<String>> {
    let export = state.db.export_conversation(&id)?;
    let safe_title: String = export
        .conversation
        .title
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let suggested = format!("{}-{}.onemind.json", safe_title, &id[..8.min(id.len())]);

    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("Export conversation")
        .set_file_name(&suggested)
        .add_filter("OneMind conversation", &["json"])
        .save_file(move |path| {
            let _ = tx.send(path);
        });

    let picked = rx
        .recv_timeout(std::time::Duration::from_secs(300))
        .map_err(|_| AppError::Internal("the save dialog did not return a result".into()))?;

    let Some(path) = picked else {
        return Ok(None);
    };
    let contents = serde_json::to_string_pretty(&export)?;
    std::fs::write(path.to_string(), contents)?;
    Ok(Some(path.to_string()))
}

#[tauri::command]
pub fn search_conversations(
    state: State<'_, AppState>,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<Conversation>> {
    if query.trim().is_empty() {
        return Ok(Vec::new());
    }
    state.db.search_conversations(query.trim(), limit.unwrap_or(50))
}

#[tauri::command]
pub fn list_messages(state: State<'_, AppState>, conversation_id: String) -> Result<Vec<Message>> {
    state.db.list_messages(&conversation_id)
}

#[tauri::command]
pub fn list_message_parts(state: State<'_, AppState>, conversation_id: String) -> Result<Vec<MessagePart>> {
    let messages = state.db.list_messages(&conversation_id)?;
    let ids = messages.into_iter().map(|message| message.id).collect::<Vec<_>>();
    state.db.list_message_parts(&ids)
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedMessage {
    pub message: Message,
    pub parts: Vec<MessagePart>,
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateMessageArgs {
    pub conversation_id: String,
    pub role: String,
    pub text: String,
}

/// Persists a user-authored message.
///
/// This stores what the user typed and nothing more — assistant output only
/// appears once a provider can produce it.
#[tauri::command]
pub fn create_message(
    state: State<'_, AppState>,
    args: CreateMessageArgs,
) -> Result<CreatedMessage> {
    if args.text.trim().is_empty() {
        return Err(AppError::invalid("a message cannot be empty"));
    }
    let role = match args.role.as_str() {
        "user" | "assistant" | "system" | "tool" => args.role.clone(),
        other => return Err(AppError::invalid(format!("unknown message role: {other}"))),
    };
    let message = state
        .db
        .create_message(&args.conversation_id, &role, &args.text)?;
    let parts = state.db.list_message_parts(std::slice::from_ref(&message.id))?;
    Ok(CreatedMessage { message, parts })
}
