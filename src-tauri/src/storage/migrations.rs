//! Ordered schema migrations.
//!
//! Every entry is applied exactly once inside a transaction and recorded in
//! `schema_migrations`. Never edit an applied migration — append a new one.

/// `(version, name, sql)`
pub const MIGRATIONS: &[(i64, &str, &str)] = &[
    (1, "core_schema", CORE_SCHEMA),
    (2, "agent_orchestration_schema", AGENT_ORCHESTRATION_SCHEMA),
    (3, "provider_agent_runtime", PROVIDER_AGENT_RUNTIME),
];

const PROVIDER_AGENT_RUNTIME: &str = r#"
ALTER TABLE model_providers ADD COLUMN credential_profile_id TEXT;
ALTER TABLE models ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agent_runs ADD COLUMN state TEXT NOT NULL DEFAULT 'idle';
ALTER TABLE agent_runs ADD COLUMN recovery_note TEXT;
ALTER TABLE usage_statistics ADD COLUMN cost_estimated INTEGER NOT NULL DEFAULT 1;
ALTER TABLE file_checkpoint_entries ADD COLUMN content_blob_path TEXT;
ALTER TABLE file_checkpoint_entries ADD COLUMN content_hash_after TEXT;
CREATE TABLE IF NOT EXISTS queued_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_queued_messages_run ON queued_messages(run_id, created_at);
CREATE TABLE IF NOT EXISTS process_sessions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    command TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    exit_code INTEGER,
    created_at INTEGER NOT NULL,
    finished_at INTEGER
);
"#;

/// Tables holding the user's own data (§22 core schema).
const CORE_SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    root_path TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'folder',
    is_trusted INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 0,
    settings_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_opened_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_root_path ON workspaces(root_path);

CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT 'New chat',
    kind TEXT NOT NULL DEFAULT 'chat',
    model_id TEXT,
    provider_id TEXT,
    mode TEXT NOT NULL DEFAULT 'agent',
    permission_profile TEXT NOT NULL DEFAULT 'ask',
    environment_id TEXT,
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_message_at INTEGER,
    deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_workspace ON conversations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_conversations_archived ON conversations(archived, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    parent_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
    role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'complete',
    author_label TEXT,
    model_id TEXT,
    token_input INTEGER,
    token_output INTEGER,
    error_json TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS message_parts (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL DEFAULT 0,
    part_type TEXT NOT NULL,
    content_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_message_parts_message ON message_parts(message_id, ordinal);

CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
    parent_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    goal TEXT,
    mode TEXT,
    model_id TEXT,
    provider_id TEXT,
    started_at INTEGER,
    finished_at INTEGER,
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    error_json TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_runs_conversation ON agent_runs(conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_events (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL DEFAULT 0,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_events_run ON agent_events(run_id, sequence);

CREATE TABLE IF NOT EXISTS tool_calls (
    id TEXT PRIMARY KEY,
    run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
    message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
    tool_name TEXT NOT NULL,
    tool_kind TEXT NOT NULL DEFAULT 'builtin',
    arguments_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    approval_state TEXT NOT NULL DEFAULT 'not_required',
    started_at INTEGER,
    finished_at INTEGER,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_calls_run ON tool_calls(run_id, created_at);

CREATE TABLE IF NOT EXISTS tool_results (
    id TEXT PRIMARY KEY,
    tool_call_id TEXT NOT NULL REFERENCES tool_calls(id) ON DELETE CASCADE,
    ok INTEGER NOT NULL DEFAULT 1,
    output_json TEXT NOT NULL DEFAULT '{}',
    error_text TEXT,
    duration_ms INTEGER,
    truncated INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_results_call ON tool_results(tool_call_id);

CREATE TABLE IF NOT EXISTS task_plans (
    id TEXT PRIMARY KEY,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT 'Plan',
    status TEXT NOT NULL DEFAULT 'draft',
    source_text TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_items (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES task_plans(id) ON DELETE CASCADE,
    parent_item_id TEXT REFERENCES task_items(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    detail TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    assignee TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_task_items_plan ON task_items(plan_id, ordinal);

CREATE TABLE IF NOT EXISTS context_snapshots (
    id TEXT PRIMARY KEY,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    label TEXT,
    token_estimate INTEGER,
    budget_tokens INTEGER,
    items_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_context_snapshots_conversation ON context_snapshots(conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS context_summaries (
    id TEXT PRIMARY KEY,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    snapshot_id TEXT REFERENCES context_snapshots(id) ON DELETE SET NULL,
    covers_until_message_id TEXT,
    summary_text TEXT NOT NULL DEFAULT '',
    token_estimate INTEGER,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS file_checkpoints (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    label TEXT,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_file_checkpoints_workspace ON file_checkpoints(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS file_checkpoint_entries (
    id TEXT PRIMARY KEY,
    checkpoint_id TEXT NOT NULL REFERENCES file_checkpoints(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    exists_before INTEGER NOT NULL DEFAULT 1,
    content_before TEXT,
    content_hash_before TEXT,
    byte_size INTEGER,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_file_checkpoint_entries ON file_checkpoint_entries(checkpoint_id);

CREATE TABLE IF NOT EXISTS memory_documents (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    title TEXT,
    doc_type TEXT NOT NULL DEFAULT 'document',
    content_hash TEXT,
    summary TEXT,
    status TEXT NOT NULL DEFAULT 'indexed',
    updated_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_documents_workspace ON memory_documents(workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS memory_symbols (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES memory_documents(id) ON DELETE CASCADE,
    symbol_kind TEXT NOT NULL,
    name TEXT NOT NULL,
    qualified_name TEXT,
    line_start INTEGER,
    line_end INTEGER,
    signature TEXT,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_symbols_document ON memory_symbols(document_id);

CREATE TABLE IF NOT EXISTS memory_references (
    id TEXT PRIMARY KEY,
    from_symbol_id TEXT REFERENCES memory_symbols(id) ON DELETE CASCADE,
    to_symbol_id TEXT REFERENCES memory_symbols(id) ON DELETE CASCADE,
    to_document_id TEXT REFERENCES memory_documents(id) ON DELETE CASCADE,
    ref_kind TEXT NOT NULL DEFAULT 'call',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_references_from ON memory_references(from_symbol_id);

CREATE TABLE IF NOT EXISTS memory_edges (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    from_kind TEXT NOT NULL,
    from_id TEXT NOT NULL,
    edge_kind TEXT NOT NULL,
    to_kind TEXT NOT NULL,
    to_id TEXT NOT NULL,
    weight REAL NOT NULL DEFAULT 1.0,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_edges_from ON memory_edges(from_kind, from_id);

CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    display_name TEXT,
    description TEXT,
    source_path TEXT,
    source_kind TEXT NOT NULL DEFAULT 'user',
    enabled INTEGER NOT NULL DEFAULT 1,
    manifest_json TEXT NOT NULL DEFAULT '{}',
    last_loaded_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_skills_name ON skills(name);

CREATE TABLE IF NOT EXISTS mcp_servers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    transport TEXT NOT NULL DEFAULT 'stdio',
    command TEXT,
    args_json TEXT NOT NULL DEFAULT '[]',
    env_json TEXT NOT NULL DEFAULT '{}',
    url TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'unknown',
    last_error TEXT,
    tool_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mcp_servers_name ON mcp_servers(name);

CREATE TABLE IF NOT EXISTS model_providers (
    id TEXT PRIMARY KEY,
    provider_kind TEXT NOT NULL,
    display_name TEXT NOT NULL,
    base_url TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'unconfigured',
    config_json TEXT NOT NULL DEFAULT '{}',
    credential_ref TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS models (
    id TEXT PRIMARY KEY,
    provider_id TEXT NOT NULL REFERENCES model_providers(id) ON DELETE CASCADE,
    model_key TEXT NOT NULL,
    display_name TEXT NOT NULL,
    context_window INTEGER,
    max_output_tokens INTEGER,
    supports_tools INTEGER NOT NULL DEFAULT 0,
    supports_vision INTEGER NOT NULL DEFAULT 0,
    input_price_per_mtok REAL,
    output_price_per_mtok REAL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_models_provider_key ON models(provider_id, model_key);

CREATE TABLE IF NOT EXISTS permission_grants (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    subject_kind TEXT NOT NULL,
    subject TEXT NOT NULL,
    decision TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'once',
    expires_at INTEGER,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_permission_grants_lookup ON permission_grants(workspace_id, subject_kind, subject);

CREATE TABLE IF NOT EXISTS application_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'application',
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_statistics (
    id TEXT PRIMARY KEY,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    run_id TEXT,
    provider_id TEXT,
    model_id TEXT,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cached_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_statistics_created ON usage_statistics(created_at DESC);
"#;

/// Tables supporting multi-agent orchestration (§32.22). Created in Phase 1 so
/// later phases only add behaviour, never schema.
const AGENT_ORCHESTRATION_SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS agent_profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    display_name TEXT,
    description TEXT,
    role TEXT NOT NULL DEFAULT 'worker',
    system_prompt TEXT,
    default_model_id TEXT,
    default_provider_id TEXT,
    tool_allowlist_json TEXT NOT NULL DEFAULT '[]',
    capabilities_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_profiles_name ON agent_profiles(name);

CREATE TABLE IF NOT EXISTS credential_profile_references (
    id TEXT PRIMARY KEY,
    provider_id TEXT REFERENCES model_providers(id) ON DELETE CASCADE,
    agent_profile_id TEXT REFERENCES agent_profiles(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    storage_kind TEXT NOT NULL DEFAULT 'os_keychain',
    secret_ref TEXT,
    scopes_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_teams (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    strategy TEXT NOT NULL DEFAULT 'supervisor',
    max_parallelism INTEGER NOT NULL DEFAULT 2,
    budget_tokens INTEGER,
    budget_usd REAL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_team_members (
    id TEXT PRIMARY KEY,
    team_id TEXT NOT NULL REFERENCES agent_teams(id) ON DELETE CASCADE,
    agent_profile_id TEXT NOT NULL REFERENCES agent_profiles(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL DEFAULT 0,
    is_coordinator INTEGER NOT NULL DEFAULT 0,
    overrides_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_team_members_team ON agent_team_members(team_id, ordinal);

CREATE TABLE IF NOT EXISTS orchestration_runs (
    id TEXT PRIMARY KEY,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
    team_id TEXT REFERENCES agent_teams(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    goal TEXT,
    strategy TEXT NOT NULL DEFAULT 'supervisor',
    budget_tokens INTEGER,
    budget_usd REAL,
    spent_tokens INTEGER NOT NULL DEFAULT 0,
    spent_usd REAL NOT NULL DEFAULT 0,
    started_at INTEGER,
    finished_at INTEGER,
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    error_json TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orchestration_runs_conversation ON orchestration_runs(conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_instances (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    agent_profile_id TEXT REFERENCES agent_profiles(id) ON DELETE SET NULL,
    parent_instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'idle',
    model_id TEXT,
    provider_id TEXT,
    current_task_id TEXT,
    started_at INTEGER,
    finished_at INTEGER,
    error_json TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_instances_run ON agent_instances(orchestration_run_id, created_at);

CREATE TABLE IF NOT EXISTS agent_tasks (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    parent_task_id TEXT REFERENCES agent_tasks(id) ON DELETE CASCADE,
    assigned_instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    detail TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    priority INTEGER NOT NULL DEFAULT 0,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_run ON agent_tasks(orchestration_run_id, status);

CREATE TABLE IF NOT EXISTS task_dependencies (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    depends_on_task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    dependency_kind TEXT NOT NULL DEFAULT 'blocking',
    created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_task_dependencies_pair ON task_dependencies(task_id, depends_on_task_id);

CREATE TABLE IF NOT EXISTS agent_messages (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    from_instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    to_instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    kind TEXT NOT NULL DEFAULT 'note',
    subject TEXT,
    body_text TEXT NOT NULL DEFAULT '',
    body_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_messages_run ON agent_messages(orchestration_run_id, created_at);

CREATE TABLE IF NOT EXISTS agent_context_snapshots (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    instance_id TEXT REFERENCES agent_instances(id) ON DELETE CASCADE,
    task_id TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    token_estimate INTEGER,
    items_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_context_snapshots_instance ON agent_context_snapshots(instance_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_tool_calls (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    instance_id TEXT REFERENCES agent_instances(id) ON DELETE CASCADE,
    task_id TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    tool_call_id TEXT REFERENCES tool_calls(id) ON DELETE SET NULL,
    tool_name TEXT NOT NULL,
    arguments_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_tool_calls_instance ON agent_tool_calls(instance_id, created_at);

CREATE TABLE IF NOT EXISTS agent_results (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    task_id TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    ok INTEGER NOT NULL DEFAULT 1,
    summary TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    artifacts_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_results_run ON agent_results(orchestration_run_id, created_at);

CREATE TABLE IF NOT EXISTS agent_reviews (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    reviewer_instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    subject_instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    subject_task_id TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    verdict TEXT NOT NULL DEFAULT 'pending',
    findings_json TEXT NOT NULL DEFAULT '[]',
    comments TEXT,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_reviews_run ON agent_reviews(orchestration_run_id, created_at);

CREATE TABLE IF NOT EXISTS workspace_leases (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    holder_instance_id TEXT REFERENCES agent_instances(id) ON DELETE CASCADE,
    holder_kind TEXT NOT NULL DEFAULT 'agent',
    path_scope TEXT,
    mode TEXT NOT NULL DEFAULT 'exclusive',
    acquired_at INTEGER NOT NULL,
    expires_at INTEGER,
    released_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_workspace_leases_workspace ON workspace_leases(workspace_id, released_at);

CREATE TABLE IF NOT EXISTS agent_change_sets (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    task_id TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    summary TEXT,
    files_json TEXT NOT NULL DEFAULT '[]',
    checkpoint_id TEXT REFERENCES file_checkpoints(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_change_sets_run ON agent_change_sets(orchestration_run_id);

CREATE TABLE IF NOT EXISTS agent_usage (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    instance_id TEXT REFERENCES agent_instances(id) ON DELETE CASCADE,
    provider_id TEXT,
    model_id TEXT,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_usage_run ON agent_usage(orchestration_run_id);

CREATE TABLE IF NOT EXISTS budget_reservations (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    instance_id TEXT REFERENCES agent_instances(id) ON DELETE SET NULL,
    reserved_tokens INTEGER NOT NULL DEFAULT 0,
    reserved_usd REAL NOT NULL DEFAULT 0,
    consumed_tokens INTEGER NOT NULL DEFAULT 0,
    consumed_usd REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'reserved',
    created_at INTEGER NOT NULL,
    released_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_budget_reservations_run ON budget_reservations(orchestration_run_id, status);

CREATE TABLE IF NOT EXISTS orchestration_checkpoints (
    id TEXT PRIMARY KEY,
    orchestration_run_id TEXT NOT NULL REFERENCES orchestration_runs(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL DEFAULT 0,
    label TEXT,
    state_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orchestration_checkpoints_run ON orchestration_checkpoints(orchestration_run_id, sequence);
"#;
