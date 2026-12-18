//! Workspace commands, including the native folder picker.

use serde::Deserialize;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::error::{AppError, Result};
use crate::storage::models::{NewWorkspace, Workspace};
use crate::workspace::{self, WorkspaceEntry, WorkspaceSummary};
use crate::AppState;

#[tauri::command]
pub fn list_workspaces(state: State<'_, AppState>) -> Result<Vec<WorkspaceSummary>> {
    let workspaces = state.db.list_workspaces()?;
    let mut out = Vec::with_capacity(workspaces.len());
    for ws in workspaces {
        let conversation_count = state.db.count_conversations_for_workspace(&ws.id)?;
        let path_exists = std::path::Path::new(&ws.root_path).is_dir();
        out.push(WorkspaceSummary {
            workspace: ws,
            conversation_count,
            path_exists,
        });
    }
    Ok(out)
}

#[tauri::command]
pub fn get_active_workspace(state: State<'_, AppState>) -> Result<Option<Workspace>> {
    Ok(state
        .db
        .list_workspaces()?
        .into_iter()
        .find(|w| w.is_active))
}

#[tauri::command]
pub fn add_workspace(state: State<'_, AppState>, args: NewWorkspace) -> Result<Workspace> {
    let root = workspace::validate_root(&args.root_path)?;
    let canonical = root.to_string_lossy().to_string();

    // Registering an existing path returns the existing row instead of failing.
    if let Some(existing) = state.db.find_workspace_by_path(&canonical)? {
        return Ok(existing);
    }

    let name = args
        .name
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| workspace::display_name_from_path(&canonical));
    state.db.insert_workspace(&canonical, &name, "folder", true)
}

#[tauri::command]
pub fn set_active_workspace(state: State<'_, AppState>, id: String) -> Result<Workspace> {
    state.db.set_active_workspace(&id)
}

#[tauri::command]
pub fn remove_workspace(state: State<'_, AppState>, id: String) -> Result<()> {
    state.db.remove_workspace(&id)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListEntriesArgs {
    pub workspace_id: Option<String>,
    pub path: Option<String>,
    pub include_hidden: Option<bool>,
}

#[tauri::command]
pub fn list_workspace_entries(
    state: State<'_, AppState>,
    args: ListEntriesArgs,
) -> Result<Vec<WorkspaceEntry>> {
    let root = match &args.workspace_id {
        Some(id) => state.db.get_workspace(id)?.root_path,
        None => state
            .db
            .list_workspaces()?
            .into_iter()
            .find(|w| w.is_active)
            .map(|w| w.root_path)
            .ok_or_else(|| AppError::invalid("no active workspace is selected"))?,
    };

    let dir = match &args.path {
        Some(relative) if !relative.is_empty() => workspace::list_directory(
            &crate::security::resolve_within(std::path::Path::new(&root), relative)?,
            args.include_hidden.unwrap_or(false),
        )?,
        _ => workspace::list_directory(
            std::path::Path::new(&root),
            args.include_hidden.unwrap_or(false),
        )?,
    };
    let mut entries = dir;
    for entry in &mut entries {
        entry.path = std::path::Path::new(&entry.path)
            .strip_prefix(&root)
            .map_err(|_| AppError::invalid("invalid workspace entry"))?
            .to_string_lossy()
            .replace('\\', "/");
    }
    Ok(entries)
}

/// Opens the native folder picker and returns the chosen path.
///
/// Returns `ok(null)` when the user cancels, so the UI can distinguish cancel
/// (no change) from failure.
#[tauri::command]
pub async fn pick_workspace_folder(app: AppHandle) -> Result<Option<String>> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("Select a workspace folder")
        .pick_folder(move |path| {
            let _ = tx.send(path);
        });
    let picked = rx
        .recv_timeout(std::time::Duration::from_secs(300))
        .map_err(|_| AppError::internal("the folder dialog did not return a result"))?;
    Ok(picked.map(|p| p.to_string()))
}

use crate::tools::filesystem::{self, TextDocument};

fn document_path(
    state: &AppState,
    id: &str,
    path: &str,
) -> Result<(std::path::PathBuf, std::path::PathBuf)> {
    let ws = state.db.get_workspace(id)?;
    if !ws.is_active {
        return Err(AppError::invalid("Workspace has changed"));
    }
    let root = std::path::PathBuf::from(ws.root_path);
    let file = crate::security::resolve_within(&root, path)?;
    if !file.is_file() {
        return Err(AppError::invalid("Choose an existing text file"));
    }
    Ok((root, file))
}

#[tauri::command]
pub fn editor_document(
    state: State<'_, AppState>,
    workspace_id: String,
    path: String,
) -> Result<serde_json::Value> {
    let (_, file) = document_path(&state, &workspace_id, &path)?;
    let doc = TextDocument::read(&file)?;
    if doc.text.contains('\0') {
        return Err(AppError::invalid("Binary file"));
    }
    Ok(serde_json::json!({"text":doc.text,"hash":doc.hash}))
}

#[tauri::command]
pub fn save_editor_document(
    state: State<'_, AppState>,
    workspace_id: String,
    path: String,
    text: String,
    hash: String,
) -> Result<String> {
    let (root, file) = document_path(&state, &workspace_id, &path)?;
    let doc = TextDocument::read(&file)?;
    if doc.hash != hash {
        return Err(AppError::conflict(
            "File changed on disk. Reopen before editing.",
        ));
    }
    let content = text.replace("\r\n", "\n").replace('\n', &doc.newline);
    let bytes = doc.encode(&content)?;
    if bytes.len() > filesystem::MAX_READ_BYTES {
        return Err(AppError::invalid("File exceeds editor limit"));
    }
    let checkpoint = state.checkpoints.snapshot(
        &state.db,
        &workspace_id,
        None,
        None,
        &root,
        std::slice::from_ref(&file),
    )?;
    filesystem::write_new_or_existing(
        &file,
        &serde_json::json!({"expectedHash":hash,"content":content}),
        false,
    )?;
    state
        .checkpoints
        .mark_after(&state.db, &checkpoint, &file, &root)?;
    Ok(filesystem::hash_bytes(&bytes))
}

#[tauri::command]
pub async fn open_home_page(
    app: AppHandle,
    state: State<'_, AppState>,
    confirmed: bool,
    address: Option<String>,
) -> Result<()> {
    let get = |key: &str| -> Result<String> {
        Ok(state
            .db
            .get_setting(key)?
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default())
    };
    match get("permissions.networkAccess")?.as_str() {
        "deny" => return Err(AppError::invalid("Browser network access is disabled")),
        "allow" => {}
        _ if !confirmed => return Err(AppError::invalid("Confirmation required")),
        _ => {}
    }
    let address = address.unwrap_or(get("browser.homeUrl")?);
    let url = tauri::Url::parse(&address)
        .map_err(|_| AppError::invalid("Enter an HTTP or HTTPS home URL"))?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(AppError::invalid("Use HTTP(S) without credentials"));
    }
    tauri::WebviewWindowBuilder::new(
        &app,
        crate::storage::models::new_id(),
        tauri::WebviewUrl::External(url),
    )
    .title("OneMind · Preview")
    .on_navigation(|url| matches!(url.scheme(), "http" | "https"))
    .build()
    .map_err(|e| AppError::internal(e.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn memory_files(
    state: State<'_, AppState>,
    workspace_id: String,
    refresh: bool,
    query: String,
) -> Result<Vec<String>> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::memory::index::files(&db, &workspace_id, refresh, &query)
    })
    .await
    .map_err(|e| AppError::internal(e.to_string()))?
}
