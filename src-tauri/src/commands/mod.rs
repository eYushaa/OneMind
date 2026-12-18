//! Tauri command surface.
//!
//! Every command is thin: validate, delegate to a domain module, return a typed
//! payload. All commands are registered in [`handlers()`] so `lib.rs` stays a
//! one-line setup.

pub mod agent_commands;
pub mod app_commands;
pub mod conversation_commands;
pub mod environment_commands;
pub mod memory_commands;
pub mod provider_commands;
pub mod settings_commands;
pub mod workspace_commands;

use crate::AppState;

/// The complete `invoke_handler` list.
pub fn handlers() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        // application
        app_commands::get_app_info,
        app_commands::get_diagnostics,
        app_commands::get_usage_summary,
        app_commands::write_text_file,
        // settings
        settings_commands::get_settings,
        settings_commands::set_setting,
        settings_commands::set_settings,
        settings_commands::reset_settings,
        settings_commands::get_default_settings,
        // workspaces
        workspace_commands::list_workspaces,
        workspace_commands::get_active_workspace,
        workspace_commands::add_workspace,
        workspace_commands::set_active_workspace,
        workspace_commands::remove_workspace,
        workspace_commands::list_workspace_entries,
        workspace_commands::editor_document,
        workspace_commands::save_editor_document,
        workspace_commands::open_home_page,
        workspace_commands::memory_files,
        workspace_commands::pick_workspace_folder,
        // conversations
        conversation_commands::list_conversations,
        conversation_commands::get_conversation,
        conversation_commands::create_conversation,
        conversation_commands::update_conversation,
        conversation_commands::delete_conversation,
        conversation_commands::duplicate_conversation,
        conversation_commands::export_conversation,
        conversation_commands::export_conversation_to_file,
        conversation_commands::search_conversations,
        conversation_commands::list_messages,
        conversation_commands::list_message_parts,
        conversation_commands::create_message,
        // environment / memory
        environment_commands::get_environment,
        environment_commands::get_terminal_profiles,
        memory_commands::get_memory_status,
        // agent / tools
        agent_commands::get_agent_status,
        agent_commands::list_tools,
        agent_commands::start_agent_run,
        agent_commands::answer_question,
        agent_commands::cancel_run,
        agent_commands::pause_run,
        agent_commands::resolve_approval,
        agent_commands::get_run,
        agent_commands::list_run_events,
        agent_commands::latest_conversation_run,
        agent_commands::get_task_plan,
        agent_commands::set_task_plan_status,
        agent_commands::list_checkpoints,
        agent_commands::restore_checkpoint_file,
        agent_commands::restore_run,
        // providers / models / credentials
        provider_commands::list_provider_kinds,
        provider_commands::list_providers,
        provider_commands::save_provider,
        provider_commands::save_credential_profile,
        provider_commands::select_credential_profile,
        provider_commands::delete_credential_profile,
        provider_commands::delete_provider,
        provider_commands::test_provider,
        provider_commands::discover_models,
        provider_commands::add_model,
        provider_commands::update_model,
        provider_commands::delete_model,
        provider_commands::credential_storage_status,
    ]
}

/// Type alias kept so command modules can reference the state uniformly.
pub type State<'a> = tauri::State<'a, AppState>;
