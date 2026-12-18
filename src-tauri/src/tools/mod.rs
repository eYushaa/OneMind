//! Permission-aware built-in tool execution.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::agent::AgentMode;
use crate::error::{AppError, Result};
use crate::security::permissions::{self, PermissionDecision};
use crate::security::{resolve_within, PermissionProfile};
use crate::storage::models::{new_id, now_ms};
use crate::storage::Database;
use crate::workspace::checkpoints::CheckpointStore;
use crate::workspace;

pub mod builtins;
pub mod filesystem;
pub mod process;
pub mod search;

pub use builtins::registry;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ToolCategory {
    Filesystem,
    Shell,
    Search,
    Network,
    Memory,
    Tasks,
    Workspace,
    Diagnostics,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ToolRisk {
    Read,
    Write,
    Execute,
    Network,
    Dangerous,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolDescriptor {
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub category: ToolCategory,
    pub risk: ToolRisk,
    pub arguments_schema: Value,
    pub enabled: bool,
    pub implemented: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolInvocation {
    pub tool_name: String,
    pub arguments: Value,
    pub workspace_id: Option<String>,
    pub conversation_id: Option<String>,
    #[serde(default)]
    pub run_id: Option<String>,
    #[serde(default)]
    pub tool_call_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolOutcome {
    pub ok: bool,
    pub output: Value,
    pub duration_ms: i64,
    pub truncated: bool,
}

pub trait BuiltinTool: Send + Sync {
    fn descriptor(&self) -> ToolDescriptor;
    fn execute(&self, invocation: ToolInvocation) -> Result<ToolOutcome>;
}

pub fn descriptor_for(name: &str) -> Option<ToolDescriptor> {
    registry().into_iter().find(|tool| tool.name == name)
}

#[derive(Clone)]
pub struct ToolContext {
    pub db: Database,
    pub workspace_root: PathBuf,
    pub workspace_id: String,
    pub conversation_id: String,
    pub run_id: String,
    pub mode: AgentMode,
    pub profile: PermissionProfile,
    pub auto_reads: bool,
    pub auto_writes: bool,
    pub auto_commands: bool,
    pub checkpoints: CheckpointStore,
    pub processes: Arc<process::ProcessManager>,
    pub cancellation: CancellationToken,
    /// Set only after a user approval has been resolved by the agent engine.
    pub authorized: bool,
}

pub struct DispatchResult {
    pub outcome: ToolOutcome,
    pub approval: Option<permissions::ApprovalRequest>,
}

pub fn dispatch(context: &ToolContext, invocation: ToolInvocation) -> Result<DispatchResult> {
    let descriptor = descriptor_for(&invocation.tool_name)
        .ok_or_else(|| AppError::invalid(format!("unknown tool: {}", invocation.tool_name)))?;
    if !descriptor.enabled || !descriptor.implemented {
        return Err(AppError::Unavailable(format!("tool {} is disabled", descriptor.name)));
    }
    let decision = permissions::evaluate(
        context.profile,
        context.mode,
        &descriptor,
        context.auto_reads,
        context.auto_writes,
        context.auto_commands,
    );
    let persisted = permissions::persisted_decision(
        &context.db,
        &context.workspace_id,
        &context.conversation_id,
        &descriptor.name,
    )?;
    let decision = match persisted {
        _ if context.authorized && decision != PermissionDecision::Deny => PermissionDecision::Allow,
        Some(true) if decision != PermissionDecision::Deny => PermissionDecision::Allow,
        Some(false) => PermissionDecision::Deny,
        _ => decision,
    };
    if decision == PermissionDecision::Deny {
        return Err(AppError::permission(format!(
            "{} is denied by the {} mode/profile",
            descriptor.name,
            context.mode.as_str()
        )));
    }
    if decision == PermissionDecision::Ask {
        let approval = permissions::ApprovalRequest {
            id: new_id(),
            run_id: context.run_id.clone(),
            tool_call_id: invocation.tool_call_id.clone().unwrap_or_else(new_id),
            tool_name: descriptor.name.clone(),
            arguments: invocation.arguments.clone(),
            risk: descriptor.risk,
            created_at: now_ms(),
        };
        return Ok(DispatchResult {
            outcome: ToolOutcome {
                ok: false,
                output: json!({"status": "waiting-for-approval", "approvalId": approval.id}),
                duration_ms: 0,
                truncated: false,
            },
            approval: Some(approval),
        });
    }
    let started = Instant::now();
    let output = execute(context, &descriptor, &invocation.arguments)?;
    let truncated = output["truncated"].as_bool().unwrap_or(false);
    Ok(DispatchResult {
        outcome: ToolOutcome {
            ok: true,
            output,
            duration_ms: started.elapsed().as_millis() as i64,
            truncated,
        },
        approval: None,
    })
}

fn execute(context: &ToolContext, descriptor: &ToolDescriptor, arguments: &Value) -> Result<Value> {
    let root = &context.workspace_root;
    let name = descriptor.name.as_str();
    if descriptor.risk == ToolRisk::Write || descriptor.risk == ToolRisk::Dangerous {
        let paths = affected_paths(root, name, arguments)?;
        if !paths.is_empty() {
            let checkpoint = context.checkpoints.snapshot(
                &context.db,
                &context.workspace_id,
                Some(&context.run_id),
                Some(&context.conversation_id),
                root,
                &paths,
            )?;
            let result = execute_mutating(context, name, arguments, &paths);
            for path in paths {
                context.checkpoints.mark_after(&context.db, &checkpoint, &path, root)?;
            }
            return result;
        }
    }
    execute_read_or_process(context, name, arguments)
}

fn execute_mutating(context: &ToolContext, name: &str, arguments: &Value, paths: &[PathBuf]) -> Result<Value> {
    let root = &context.workspace_root;
    let path = paths.first().ok_or_else(|| AppError::invalid("a target path is required"))?;
    match name {
        "create_file" => filesystem::write_new_or_existing(path, arguments, true),
        "write_file" => filesystem::write_new_or_existing(path, arguments, false),
        "append_file" => filesystem::append(path, arguments),
        "insert_lines" => filesystem::edit_lines(path, arguments, "insert"),
        "replace_lines" => filesystem::edit_lines(path, arguments, "replace"),
        "delete_lines" => filesystem::edit_lines(path, arguments, "delete"),
        "replace_text" => filesystem::replace_text(path, arguments),
        "apply_patch" => filesystem::apply_unified_patch(root, arguments),
        "rename" => {
            check_existing_hash(path, arguments)?;
            let new_name = arguments["newName"].as_str().ok_or_else(|| AppError::invalid("newName is required"))?;
            if new_name.contains('/') || new_name.contains('\\') || new_name == ".." {
                return Err(AppError::invalid("newName must be a file name"));
            }
            let destination = path.parent().ok_or_else(|| AppError::invalid("invalid parent"))?.join(new_name);
            std::fs::rename(path, &destination)?;
            Ok(json!({"path": destination, "renamed": true}))
        }
        "move_file" => {
            check_existing_hash(path, arguments)?;
            let destination = paths.get(1).ok_or_else(|| AppError::invalid("destination is required"))?;
            if let Some(parent) = destination.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::rename(path, destination)?;
            Ok(json!({"path": destination, "moved": true}))
        }
        "delete_file" => {
            check_existing_hash(path, arguments)?;
            std::fs::remove_file(path)?;
            Ok(json!({"path": path, "deleted": true}))
        }
        "create_directory" => {
            std::fs::create_dir_all(path)?;
            Ok(json!({"path": path, "created": true}))
        }
        _ => Err(AppError::invalid("unsupported mutating tool")),
    }
}

fn check_existing_hash(path: &Path, arguments: &Value) -> Result<()> {
    if path.is_file() {
        let document = filesystem::TextDocument::read(path)?;
        filesystem::assert_hash(&document, arguments)?;
    }
    Ok(())
}

fn affected_paths(root: &Path, name: &str, arguments: &Value) -> Result<Vec<PathBuf>> {
    if name == "apply_patch" {
        let patch = arguments["patch"].as_str().unwrap_or_default();
        let mut paths: Vec<PathBuf> = Vec::new();
        for line in patch.lines().filter(|line| line.starts_with("+++ ") || line.starts_with("--- ")) {
            let raw = line[4..].split('\t').next().unwrap_or_default();
            let clean = raw.strip_prefix("b/").or_else(|| raw.strip_prefix("a/")).unwrap_or(raw);
            if clean != "/dev/null" {
                let resolved = resolve_within(root, clean)?;
                if !paths.contains(&resolved) {
                    paths.push(resolved);
                }
            }
        }
        return Ok(paths);
    }
    let mut paths = vec![filesystem::resolve(root, arguments)?];
    if name == "move_file" {
        paths.push(resolve_within(root, arguments["destination"].as_str().unwrap_or_default())?);
    }
    Ok(paths)
}

fn execute_read_or_process(context: &ToolContext, name: &str, arguments: &Value) -> Result<Value> {
    let root = &context.workspace_root;
    match name {
        "read_file" | "read_lines" => {
            let path = filesystem::resolve(root, arguments)?;
            let start = arguments["startLine"].as_u64().unwrap_or(1) as usize;
            let end = arguments["endLine"].as_u64().map(|value| value as usize);
            filesystem::read_lines(&path, start, end, arguments["maxLines"].as_u64().unwrap_or(2000).clamp(1, 5000) as usize)
        }
        "read_multiple_files" => {
            let paths = arguments["paths"].as_array().ok_or_else(|| AppError::invalid("paths must be an array"))?;
            if paths.len() > 50 {
                return Err(AppError::invalid("at most 50 files can be read at once"));
            }
            let mut files = Vec::new();
            for value in paths {
                let path = resolve_within(root, value.as_str().unwrap_or_default())?;
                files.push(json!({"path": filesystem::relative_path(root, &path), "result": filesystem::read_lines(&path, 1, None, 1000)?}));
            }
            Ok(json!({"files": files, "count": files.len()}))
        }
        "head" => {
            let path = filesystem::resolve(root, arguments)?;
            let lines = arguments["lines"].as_u64().unwrap_or(100).clamp(1, 5000) as usize;
            filesystem::read_lines(&path, 1, Some(lines), lines)
        }
        "tail" => {
            let path = filesystem::resolve(root, arguments)?;
            let document = filesystem::TextDocument::read(&path)?;
            let total = document.text.lines().count();
            let count = arguments["lines"].as_u64().unwrap_or(100).clamp(1, 5000) as usize;
            filesystem::read_lines(&path, total.saturating_sub(count).saturating_add(1), Some(total), count)
        }
        "metadata" => filesystem::metadata(&filesystem::resolve(root, arguments)?),
        "line_count" => {
            let path = filesystem::resolve(root, arguments)?;
            let document = filesystem::TextDocument::read(&path)?;
            Ok(json!({"path": filesystem::relative_path(root, &path), "lines": document.text.lines().count(), "sha256": document.hash}))
        }
        "list_directory" => {
            let path = filesystem::resolve(root, arguments)?;
            let entries = workspace::list_directory(&path, arguments["includeHidden"].as_bool().unwrap_or(false))?;
            Ok(json!({"path": filesystem::relative_path(root, &path), "entries": entries, "count": entries.len()}))
        }
        "tree" => search::project_structure(root, arguments),
        "encoding" => {
            let path = filesystem::resolve(root, arguments)?;
            let document = filesystem::TextDocument::read(&path)?;
            Ok(json!({"encoding": document.encoding, "bomBytes": document.bom.len(), "newline": document.newline, "sha256": document.hash}))
        }
        "search_text" => search::search(root, arguments, false),
        "search_regex" => search::search(root, arguments, true),
        "find_files" => search::find_files(root, arguments),
        "find_symbol" | "definition" => search::symbols(root, arguments, name),
        "references" => search::references(root, arguments),
        "list_functions" => {
            let mut args = arguments.clone();
            args["kind"] = json!("function");
            search::symbols(root, &args, name)
        }
        "list_classes" => {
            let mut args = arguments.clone();
            args["kind"] = json!("class");
            search::symbols(root, &args, name)
        }
        "get_function_body" => search::symbols(root, arguments, name),
        "get_imports" => search::imports(root, arguments),
        "get_dependencies" => search::dependencies(root),
        "get_project_structure" => search::project_structure(root, arguments),
        "execute_command" | "start_process" => {
            let mut args = arguments.clone();
            if args["shell"].as_str().unwrap_or_default().is_empty() {
                let shell = context.db.get_setting("terminal.shell")?.and_then(|s|serde_json::from_str::<String>(&s).ok()).unwrap_or_default();
                if !shell.is_empty() {
                    if !crate::terminal::detect_profiles().iter().any(|p|p.available && p.program == shell) {return Err(AppError::invalid("Configured shell is unavailable"));}
                    args["shell"]=json!(shell);
                }
            }
            if name=="execute_command" {context.processes.execute(root, &args, &context.cancellation)}
            else {context.processes.start(root, &args)}
        },
        "read_process_output" | "get_exit_status" => context.processes.output(required_string(arguments, "processId")?),
        "send_input" => {
            context.processes.send_input(required_string(arguments, "processId")?, required_string(arguments, "input")?)?;
            Ok(json!({"sent": true}))
        }
        "stop_process" => {
            context.processes.stop(required_string(arguments, "processId")?)?;
            Ok(json!({"stopped": true}))
        }
        "list_processes" => context.processes.list(),
        "update_plan" => update_plan(context, arguments),
        "workspace_info" => {
            let structure = search::project_structure(root, &json!({"maxDepth": 2, "maxEntries": 1000}))?;
            Ok(json!({"workspaceId": context.workspace_id, "root": root, "structure": structure}))
        }
        _ => Err(AppError::NotImplemented(format!("tool {name} has no executor"))),
    }
}

fn required_string<'a>(arguments: &'a Value, key: &str) -> Result<&'a str> {
    arguments[key].as_str().ok_or_else(|| AppError::invalid(format!("{key} is required")))
}

fn update_plan(context: &ToolContext, arguments: &Value) -> Result<Value> {
    let items = arguments["items"].as_array().ok_or_else(|| AppError::invalid("items must be an array"))?;
    if items.len() > 100 {
        return Err(AppError::invalid("a plan cannot contain more than 100 items"));
    }
    let plan_id = new_id();
    let timestamp = now_ms();
    let mut conn = context.db.raw_lock();
    let transaction = conn.transaction()?;
    transaction.execute(
        "INSERT INTO task_plans (id, conversation_id, run_id, title, status, source_text, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'active', NULL, ?5, ?5)",
        params![plan_id, context.conversation_id, context.run_id, arguments["title"].as_str().unwrap_or("Task plan"), timestamp],
    )?;
    for (ordinal, item) in items.iter().enumerate() {
        let title = item["title"].as_str().ok_or_else(|| AppError::invalid("every plan item needs a title"))?;
        let status = item["status"].as_str().unwrap_or("pending");
        if !matches!(status, "pending" | "in_progress" | "done" | "blocked") {
            return Err(AppError::invalid("invalid plan item status"));
        }
        transaction.execute(
            "INSERT INTO task_items (id, plan_id, parent_item_id, ordinal, title, detail, status, assignee, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, NULL, ?7, ?7)",
            params![new_id(), plan_id, ordinal as i64, title, item["detail"].as_str(), status, timestamp],
        )?;
    }
    transaction.commit()?;
    Ok(json!({"planId": plan_id, "itemCount": items.len(), "status": "active"}))
}
