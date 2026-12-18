//! Static tool catalogue. These descriptors are also converted directly into
//! provider tool schemas; execution is implemented by `tools::dispatch`.

use serde_json::{json, Value};

use super::{ToolCategory, ToolDescriptor, ToolRisk};

fn schema(properties: Value, required: &[&str]) -> Value {
    json!({"type": "object", "properties": properties, "required": required, "additionalProperties": true})
}

struct Spec {
    name: &'static str,
    display_name: &'static str,
    description: &'static str,
    category: ToolCategory,
    risk: ToolRisk,
    properties: fn() -> Value,
    required: &'static [&'static str],
}

fn path() -> (&'static str, Value) { ("path", json!({"type": "string", "description": "Workspace-relative path"})) }
fn content() -> (&'static str, Value) { ("content", json!({"type": "string"})) }
fn start_line() -> (&'static str, Value) { ("startLine", json!({"type": "integer", "minimum": 1})) }
fn end_line() -> (&'static str, Value) { ("endLine", json!({"type": "integer", "minimum": 1})) }
fn hash() -> (&'static str, Value) { ("expectedHash", json!({"type": "string", "description": "SHA-256 returned by the last read; prevents stale edits"})) }

fn props(entries: &[(&str, Value)]) -> Value {
    let mut map = serde_json::Map::new();
    for (key, value) in entries {
        map.insert((*key).to_string(), value.clone());
    }
    Value::Object(map)
}

const SPECS: &[Spec] = &[
    Spec { name: "read_file", display_name: "Read file", description: "Read a bounded UTF-8/UTF-16LE text file with hash and truncation metadata.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path(), start_line(), end_line(), ("maxLines", json!({"type":"integer","minimum":1,"maximum":5000}))]), required: &["path"] },
    Spec { name: "read_lines", display_name: "Read lines", description: "Read a 1-based inclusive line range.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path(), start_line(), end_line()]), required: &["path", "startLine"] },
    Spec { name: "read_multiple_files", display_name: "Read multiple files", description: "Read several bounded workspace files.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[("paths", json!({"type":"array","items":{"type":"string"}})), ("maxLines", json!({"type":"integer"}))]), required: &["paths"] },
    Spec { name: "head", display_name: "Read file head", description: "Read the first lines of a file.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path(), ("lines", json!({"type":"integer"}))]), required: &["path"] },
    Spec { name: "tail", display_name: "Read file tail", description: "Read the last lines of a file.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path(), ("lines", json!({"type":"integer"}))]), required: &["path"] },
    Spec { name: "metadata", display_name: "File metadata", description: "Read file size, timestamps and hash.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path()]), required: &["path"] },
    Spec { name: "line_count", display_name: "Count lines", description: "Count lines without returning file content.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path()]), required: &["path"] },
    Spec { name: "list_directory", display_name: "List directory", description: "List one directory level.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path(), ("includeHidden", json!({"type":"boolean"}))]), required: &[] },
    Spec { name: "tree", display_name: "Directory tree", description: "Return a bounded recursive directory tree.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path(), ("maxDepth", json!({"type":"integer"})), ("maxEntries", json!({"type":"integer"}))]), required: &[] },
    Spec { name: "encoding", display_name: "Detect encoding", description: "Report text encoding, BOM and newline style.", category: ToolCategory::Filesystem, risk: ToolRisk::Read, properties: || props(&[path()]), required: &["path"] },
    Spec { name: "create_file", display_name: "Create file", description: "Create a new text file atomically.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), content()]), required: &["path", "content"] },
    Spec { name: "write_file", display_name: "Write file", description: "Create or overwrite a text file atomically with optional stale-hash protection.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), content(), hash()]), required: &["path", "content"] },
    Spec { name: "append_file", display_name: "Append file", description: "Append text while preserving encoding and newlines.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), content(), hash()]), required: &["path", "content"] },
    Spec { name: "insert_lines", display_name: "Insert lines", description: "Insert before a 1-based line number.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), start_line(), content(), hash()]), required: &["path", "startLine", "content"] },
    Spec { name: "replace_lines", display_name: "Replace lines", description: "Replace a 1-based inclusive line range.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), start_line(), end_line(), content(), hash()]), required: &["path", "startLine", "endLine", "content"] },
    Spec { name: "delete_lines", display_name: "Delete lines", description: "Delete a 1-based inclusive line range.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), start_line(), end_line(), hash()]), required: &["path", "startLine", "endLine"] },
    Spec { name: "replace_text", display_name: "Replace text", description: "Replace one unique occurrence or all occurrences.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), ("search", json!({"type":"string"})), ("replacement", json!({"type":"string"})), ("replaceAll", json!({"type":"boolean"})), hash()]), required: &["path", "search", "replacement"] },
    Spec { name: "apply_patch", display_name: "Apply patch", description: "Apply unified diff hunks with context verification.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[("patch", json!({"type":"string"})), hash()]), required: &["patch"] },
    Spec { name: "rename", display_name: "Rename file", description: "Rename a file within the workspace.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), ("newName", json!({"type":"string"})), hash()]), required: &["path", "newName"] },
    Spec { name: "move_file", display_name: "Move file", description: "Move a file to another workspace path.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path(), ("destination", json!({"type":"string"})), hash()]), required: &["path", "destination"] },
    Spec { name: "delete_file", display_name: "Delete file", description: "Delete a workspace file after checkpointing.", category: ToolCategory::Filesystem, risk: ToolRisk::Dangerous, properties: || props(&[path(), hash()]), required: &["path"] },
    Spec { name: "create_directory", display_name: "Create directory", description: "Create a workspace directory recursively.", category: ToolCategory::Filesystem, risk: ToolRisk::Write, properties: || props(&[path()]), required: &["path"] },
    Spec { name: "search_text", display_name: "Search text", description: "Literal text search using ripgrep when available, otherwise an ignore-aware bounded walker.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || search_props(), required: &["pattern"] },
    Spec { name: "search_regex", display_name: "Search regex", description: "Regex search using ripgrep when available, otherwise an ignore-aware bounded walker.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || search_props(), required: &["pattern"] },
    Spec { name: "find_files", display_name: "Find files", description: "Find workspace files by glob while respecting ignore files.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || props(&[("pattern", json!({"type":"string"})), ("maxResults", json!({"type":"integer"}))]), required: &["pattern"] },
    Spec { name: "find_symbol", display_name: "Find symbol", description: "Approximate text-based source declaration search; results are labelled non-semantic.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || symbol_props(), required: &["name"] },
    Spec { name: "definition", display_name: "Find definition", description: "Approximate text-based definition lookup.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || symbol_props(), required: &["name"] },
    Spec { name: "references", display_name: "Find references", description: "Approximate textual identifier references; includes comments and strings.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || symbol_props(), required: &["name"] },
    Spec { name: "list_functions", display_name: "List functions", description: "Approximate text-based function declaration listing.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || props(&[path()]), required: &[] },
    Spec { name: "list_classes", display_name: "List classes", description: "Approximate text-based class/type declaration listing.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || props(&[path()]), required: &[] },
    Spec { name: "get_function_body", display_name: "Get function body", description: "Approximate brace-balanced function body extraction.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || symbol_props(), required: &["name"] },
    Spec { name: "get_imports", display_name: "Get imports", description: "Text-based import/include listing.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || props(&[path()]), required: &["path"] },
    Spec { name: "get_dependencies", display_name: "Get dependencies", description: "Read recognized dependency manifests.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || props(&[]), required: &[] },
    Spec { name: "get_project_structure", display_name: "Project structure", description: "Bounded ignore-aware project structure.", category: ToolCategory::Search, risk: ToolRisk::Read, properties: || props(&[("maxDepth", json!({"type":"integer"})), ("maxEntries", json!({"type":"integer"}))]), required: &[] },
    Spec { name: "execute_command", display_name: "Execute command", description: "Run a non-PTY shell command in the workspace with timeout and bounded output.", category: ToolCategory::Shell, risk: ToolRisk::Execute, properties: || process_props(), required: &["command"] },
    Spec { name: "start_process", display_name: "Start process", description: "Start a managed background non-PTY process.", category: ToolCategory::Shell, risk: ToolRisk::Execute, properties: || process_props(), required: &["command"] },
    Spec { name: "read_process_output", display_name: "Read process output", description: "Read bounded output from a managed process.", category: ToolCategory::Shell, risk: ToolRisk::Read, properties: || process_id_props(), required: &["processId"] },
    Spec { name: "send_input", display_name: "Send process input", description: "Write to a managed process stdin.", category: ToolCategory::Shell, risk: ToolRisk::Execute, properties: || props(&[("processId", json!({"type":"string"})), ("input", json!({"type":"string"}))]), required: &["processId", "input"] },
    Spec { name: "stop_process", display_name: "Stop process", description: "Stop a managed process.", category: ToolCategory::Shell, risk: ToolRisk::Execute, properties: || process_id_props(), required: &["processId"] },
    Spec { name: "list_processes", display_name: "List processes", description: "List managed process sessions.", category: ToolCategory::Shell, risk: ToolRisk::Read, properties: || props(&[]), required: &[] },
    Spec { name: "get_exit_status", display_name: "Get exit status", description: "Read managed process status and exit code.", category: ToolCategory::Shell, risk: ToolRisk::Read, properties: || process_id_props(), required: &["processId"] },
    Spec { name: "update_plan", display_name: "Update plan", description: "Create or update the persisted task plan.", category: ToolCategory::Tasks, risk: ToolRisk::Read, properties: || props(&[("title", json!({"type":"string"})), ("items", json!({"type":"array","items":{"type":"object","properties":{"title":{"type":"string"},"detail":{"type":"string"},"status":{"type":"string","enum":["pending","in_progress","done","blocked"]}},"required":["title"]}}))]), required: &["items"] },
    Spec { name: "workspace_info", display_name: "Workspace info", description: "Report workspace root and basic file counts.", category: ToolCategory::Workspace, risk: ToolRisk::Read, properties: || props(&[]), required: &[] },
];

fn search_props() -> Value {
    props(&[("pattern", json!({"type":"string"})), ("glob", json!({"type":"string"})), ("maxResults", json!({"type":"integer","minimum":1})), ("caseSensitive", json!({"type":"boolean"}))])
}

fn symbol_props() -> Value {
    props(&[path(), ("name", json!({"type":"string"})), ("symbol", json!({"type":"string"})), ("glob", json!({"type":"string"})), ("maxResults", json!({"type":"integer"}))])
}

fn process_props() -> Value {
    props(&[("command", json!({"type":"string"})), ("cwd", json!({"type":"string"})), ("timeoutSeconds", json!({"type":"integer","minimum":1,"maximum":3600})), ("shell", json!({"type":"string","description":"powershell, cmd, or a shell executable"}))])
}

fn process_id_props() -> Value {
    props(&[("processId", json!({"type":"string"}))])
}

pub fn registry() -> Vec<ToolDescriptor> {
    SPECS
        .iter()
        .map(|spec| ToolDescriptor {
            name: spec.name.to_string(),
            display_name: spec.display_name.to_string(),
            description: spec.description.to_string(),
            category: spec.category,
            risk: spec.risk,
            arguments_schema: schema((spec.properties)(), spec.required),
            enabled: true,
            implemented: true,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_has_unique_names_and_valid_schemas() {
        let tools = registry();
        assert!(tools.len() >= 40);
        let mut names: Vec<&str> = tools.iter().map(|tool| tool.name.as_str()).collect();
        names.sort_unstable();
        let before = names.len();
        names.dedup();
        assert_eq!(before, names.len());
        assert!(tools.iter().all(|tool| tool.implemented && tool.arguments_schema["type"] == "object"));
    }
}
