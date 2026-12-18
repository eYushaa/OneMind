//! Memory subsystem commands.

use tauri::State;

use crate::error::Result;
use crate::memory::MemoryStatus;
use crate::AppState;

/// Reports real counts and stored flags. Never reports progress for work that
/// has not been performed.
#[tauri::command]
pub fn get_memory_status(
    state: State<'_, AppState>,
    workspace_id: Option<String>,
) -> Result<MemoryStatus> {
    let workspace = match workspace_id {
        Some(id) => Some(id),
        None => state
            .db
            .list_workspaces()?
            .into_iter()
            .find(|w| w.is_active)
            .map(|w| w.id),
    };
    MemoryStatus::load(&state.db, workspace.as_deref())
}
