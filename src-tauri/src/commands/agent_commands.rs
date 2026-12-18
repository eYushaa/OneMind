//! Agent run, approval, plan, event and checkpoint commands.

use serde::Deserialize;
use tauri::{AppHandle, State};

use crate::agent::{AgentRequest, ApprovalResolution};
use crate::error::Result;
use crate::storage::runtime::{AgentRunRecord, TaskPlanRecord};
use crate::tools::{self, ToolDescriptor};
use crate::workspace::checkpoints::CheckpointEntry;
use crate::AppState;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStatus {
    pub available: bool,
    pub reason: String,
    pub registered_tools: usize,
    pub implemented_tools: usize,
    pub active_runs: usize,
}

#[tauri::command]
pub fn get_agent_status(state: State<'_, AppState>) -> Result<AgentStatus> {
    let registry = tools::registry();
    let providers = state.db.list_model_providers()?;
    let configured = providers.iter().any(|provider| {
        provider.provider.enabled && !provider.models.is_empty()
            && (provider.provider.has_credential || matches!(provider.provider.kind.as_str(), "ollama" | "lm-studio" | "custom"))
    });
    Ok(AgentStatus {
        available: configured,
        reason: if configured {
            "Provider transport and the local tool loop are ready.".into()
        } else {
            "Configure a provider and select a model in Settings → Providers.".into()
        },
        registered_tools: registry.len(),
        implemented_tools: registry.iter().filter(|tool| tool.implemented).count(),
        active_runs: state.agent.active_count(),
    })
}

#[tauri::command]
pub fn list_tools() -> Result<Vec<ToolDescriptor>> {
    Ok(tools::registry())
}

#[tauri::command]
pub fn start_agent_run(app: AppHandle, state: State<'_, AppState>, args: AgentRequest) -> Result<String> {
    state.agent.start(app, args)
}

#[tauri::command]
pub fn answer_question(state: State<'_, AppState>, question_id: String, answer: String) -> Result<()> {
    state.agent.answer_question(&question_id, answer)
}

#[tauri::command]
pub fn cancel_run(state: State<'_, AppState>, run_id: String) -> Result<()> {
    state.agent.cancel(&run_id)
}

#[tauri::command]
pub fn pause_run(app: AppHandle, state: State<'_, AppState>, run_id: String, paused: bool) -> Result<()> {
    state.agent.pause(&app, &run_id, paused)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveApprovalArgs {
    pub approval_id: String,
    pub allow: bool,
    pub scope: String,
    pub modified_arguments: Option<serde_json::Value>,
}

#[tauri::command]
pub fn resolve_approval(state: State<'_, AppState>, args: ResolveApprovalArgs) -> Result<()> {
    if !matches!(args.scope.as_str(), "once" | "session" | "workspace") {
        return Err(crate::error::AppError::invalid("approval scope must be once, session, or workspace"));
    }
    state.agent.resolve_approval(&args.approval_id, ApprovalResolution {
        allow: args.allow,
        scope: args.scope,
        modified_arguments: args.modified_arguments,
    })
}

#[tauri::command]
pub fn get_run(state: State<'_, AppState>, run_id: String) -> Result<AgentRunRecord> {
    state.db.get_run(&run_id)
}

#[tauri::command]
pub fn list_run_events(state: State<'_, AppState>, run_id: String) -> Result<Vec<crate::agent::AgentEvent>> {
    state.db.list_agent_events(&run_id)
}

#[tauri::command]
pub fn latest_conversation_run(state: State<'_, AppState>, conversation_id: String) -> Result<Option<String>> {
    state.db.latest_run_for_conversation(&conversation_id)
}

#[tauri::command]
pub fn get_task_plan(state: State<'_, AppState>, conversation_id: String) -> Result<Option<TaskPlanRecord>> {
    state.db.latest_plan(&conversation_id)
}

#[tauri::command]
pub fn set_task_plan_status(state: State<'_, AppState>, plan_id: String, status: String) -> Result<()> {
    state.db.set_plan_status(&plan_id, &status)
}

#[tauri::command]
pub fn list_checkpoints(state: State<'_, AppState>, run_id: Option<String>, checkpoint_id: Option<String>) -> Result<Vec<CheckpointEntry>> {
    state.checkpoints.list(&state.db, run_id.as_deref(), checkpoint_id.as_deref())
}

#[tauri::command]
pub fn restore_checkpoint_file(state: State<'_, AppState>, workspace_id: String, entry_id: String) -> Result<CheckpointEntry> {
    let workspace = state.db.get_workspace(&workspace_id)?;
    let entry = state.checkpoints.list(&state.db, None, None)?.into_iter()
        .find(|entry| entry.id == entry_id)
        .ok_or_else(|| crate::error::AppError::not_found("checkpoint entry"))?;
    let owner = state.db.raw_lock().query_row(
        "SELECT workspace_id FROM file_checkpoints WHERE id=?1",
        rusqlite::params![entry.checkpoint_id],
        |row| row.get::<_, Option<String>>(0),
    )?;
    if owner.as_deref() != Some(workspace_id.as_str()) {
        return Err(crate::error::AppError::permission("checkpoint belongs to another workspace"));
    }
    state.checkpoints.restore_file(&state.db, std::path::Path::new(&workspace.root_path), &entry_id)
}

#[tauri::command]
pub fn restore_run(state: State<'_, AppState>, workspace_id: String, run_id: String) -> Result<Vec<CheckpointEntry>> {
    let workspace = state.db.get_workspace(&workspace_id)?;
    let run = state.db.get_run(&run_id)?;
    if run.workspace_id.as_deref() != Some(workspace_id.as_str()) {
        return Err(crate::error::AppError::permission("run belongs to another workspace"));
    }
    state.checkpoints.restore_run(&state.db, std::path::Path::new(&workspace.root_path), &run_id)
}
