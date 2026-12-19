/**
 * Wire types shared with the Rust backend.
 *
 * These mirror the `serde(rename_all = "camelCase")` structs in
 * `src-tauri/src/`. If a field changes on one side it must change here.
 */

export interface Workspace {
    id: string;
    name: string;
    rootPath: string;
    kind: "folder" | "system";
    isTrusted: boolean;
    isActive: boolean;
    settingsJson: string;
    createdAt: number;
    updatedAt: number;
    lastOpenedAt: number | null;
}

export interface WorkspaceSummary extends Workspace {
    conversationCount: number;
    pathExists: boolean;
}

export interface WorkspaceEntry {
    name: string;
    path: string;
    isDir: boolean;
    size: number;
    ignored: boolean;
}

export type ConversationKind = "chat" | "agent" | "orchestration";
export type AgentMode = "plan" | "ask" | "agent" | "review";
export type PermissionProfile =
    | "ask-before-changes"
    | "auto-approve-workspace-edits"
    | "trusted-workspace"
    | "read-only"
    | "custom";

export interface Conversation {
    id: string;
    workspaceId: string | null;
    title: string;
    kind: ConversationKind;
    modelId: string | null;
    providerId: string | null;
    mode: AgentMode;
    permissionProfile: PermissionProfile;
    environmentId: string | null;
    pinned: boolean;
    archived: boolean;
    metadataJson: string;
    createdAt: number;
    updatedAt: number;
    lastMessageAt: number | null;
}

export interface ConversationPatch {
    title?: string;
    pinned?: boolean;
    archived?: boolean;
    modelId?: string;
    providerId?: string;
    mode?: AgentMode;
    permissionProfile?: PermissionProfile;
    workspaceId?: string;
    environmentId?: string;
}

export type MessageRole = "user" | "assistant" | "system" | "tool";
export type MessageStatus = "pending" | "streaming" | "complete" | "error" | "cancelled";

export interface Message {
    id: string;
    conversationId: string;
    parentMessageId: string | null;
    role: MessageRole;
    status: MessageStatus;
    authorLabel: string | null;
    modelId: string | null;
    tokenInput: number | null;
    tokenOutput: number | null;
    errorMessage?: string | null;
    metadataJson: string;
    createdAt: number;
    updatedAt: number;
}

export type MessagePartType =
    | "text"
    | "reasoning"
    | "web_sources"
    | "tool_call"
    | "tool_result"
    | "plan"
    | "error"
    | "attachment";

export interface MessagePart {
    id: string;
    messageId: string;
    ordinal: number;
    partType: MessagePartType;
    contentJson: string;
    createdAt: number;
}

export interface CreatedMessage {
    message: Message;
    parts: MessagePart[];
}

export interface ConversationExport {
    format: string;
    version: number;
    exportedAt: number;
    conversation: Conversation;
    messages: Message[];
    messageParts: MessagePart[];
}

export interface AppInfo {
    name: string;
    version: string;
    identifier: string;
    tauriVersion: string;
    platform: string;
    arch: string;
    dataDir: string;
    databasePath: string;
    schemaVersion: number;
}

export interface TableCount {
    table: string;
    count: number;
}

export interface Diagnostics {
    schemaVersion: number;
    databasePath: string;
    databaseSizeBytes: number;
    tableCounts: TableCount[];
    toolchainOk: boolean;
    notes: string[];
}

export interface UsageSummary {
    conversations: number;
    messages: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    databasePath: string;
    databaseSizeBytes: number;
    schemaVersion: number;
}

export interface PersistedSetting {
    key: string;
    value: unknown;
    scope: string;
}

export type ToolCategory =
    | "filesystem"
    | "shell"
    | "search"
    | "network"
    | "memory"
    | "tasks"
    | "workspace"
    | "diagnostics";

export type ToolRisk = "read" | "write" | "execute" | "network" | "dangerous";

export interface ToolDescriptor {
    name: string;
    displayName: string;
    description: string;
    category: ToolCategory;
    risk: ToolRisk;
    argumentsSchema: Record<string, unknown>;
    enabled: boolean;
    /** Whether the Rust dispatcher has a real executor for this descriptor. */
    implemented: boolean;
}

export interface AgentStatus {
    available: boolean;
    reason: string;
    registeredTools: number;
    implementedTools: number;
    activeRuns: number;
}

export interface ToolchainProbe {
    name: string;
    command: string;
    detectedPath: string | null;
    detected: boolean;
}

export interface EnvironmentInfo {
    os: string;
    osVersion: string;
    arch: string;
    hostname: string;
    username: string | null;
    shell: string | null;
    homeDir: string | null;
    pathSeparator: string;
    isWindows: boolean;
    toolchains: ToolchainProbe[];
    cpuCount: number;
}

export interface TerminalProfile {
    id: string;
    label: string;
    program: string;
    available: boolean;
}

export interface MemoryStatus {
    enabled: boolean;
    initialized: boolean;
    scope: string;
    documentCount: number;
    symbolCount: number;
    backend: string;
}

export interface HealthCheck {
    id: string;
    label: string;
    level: "ok" | "warn" | "error";
    detail: string;
}

export interface ProviderDescriptor {
    kind: string;
    displayName: string;
    requiresCredentials: boolean;
    defaultBaseUrl: string | null;
    isLocal: boolean;
}

export interface ModelDescriptor {
    id: string;
    providerId: string;
    modelKey: string;
    displayName: string;
    contextWindow: number | null;
    maxOutputTokens: number | null;
    supportsTools: boolean;
    supportsVision: boolean;
    enabled: boolean;
    favorite: boolean;
    isLocal: boolean;
    inputPricePerMtok: number | null;
    outputPricePerMtok: number | null;
}

export interface ProviderConfig {
    id: string;
    kind: string;
    displayName: string;
    baseUrl: string | null;
    enabled: boolean;
    isDefault: boolean;
    status: string;
    credentialProfileId: string | null;
    hasCredential: boolean;
}

export interface CredentialProfile {
    id: string;
    providerId: string;
    label: string;
    storageKind: string;
    hasCredential: boolean;
    isActive: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface ProviderWithModels extends ProviderConfig {
    models: ModelDescriptor[];
    credentialProfiles: CredentialProfile[];
}

export interface ApprovalRequest {
    id: string;
    runId: string;
    toolCallId: string;
    toolName: string;
    arguments: Record<string, unknown>;
    risk: ToolRisk;
    createdAt: number;
}

export type AgentEventKind =
    | { type: "teamMessage"; sender: string; recipient: string; kind: "assignment" | "chat" | "file"; body: string }
    | { type: "stateChanged"; status: string; errorMessage?: string | null }
    | { type: "textDelta"; text: string; messageId: string }
    | { type: "reasoningDelta"; text: string; messageId: string }
    | { type: "toolCallRequested"; toolCallId: string; toolName: string; arguments: Record<string, unknown> }
    | { type: "toolCallCompleted"; toolCallId: string; toolName: string; ok: boolean; output: Record<string, unknown>; durationMs: number }
    | { type: "planUpdated"; planId: string }
    | { type: "usage"; inputTokens: number; outputTokens: number; cachedTokens: number; costUsd: number; estimated: boolean }
    | { type: "questionRequested"; questionId: string; question: string; options: string[] }
    | { type: "approvalRequested"; approval: ApprovalRequest }
    | { type: "approvalResolved"; approvalId: string; allow: boolean; scope: string }
    | { type: "messageUpdated"; messageId: string; status: MessageStatus; errorMessage?: string | null }
    | { type: "runNotice"; message: string; level: string };

export interface AgentEvent {
    runId: string;
    sequence: number;
    createdAt: number;
    payload: AgentEventKind;
}

export interface AgentRun {
    id: string;
    conversationId: string;
    workspaceId: string | null;
    status: string;
    state: string;
    goal: string | null;
    mode: AgentMode | null;
    modelId: string | null;
    providerId: string | null;
    recoveryNote: string | null;
    errorMessage?: string | null;
    createdAt: number;
    updatedAt: number;
}

export interface TaskItem {
    id: string;
    title: string;
    detail: string | null;
    status: "pending" | "in_progress" | "done" | "blocked" | string;
    ordinal: number;
}

export interface TaskPlan {
    id: string;
    title: string;
    status: string;
    runId: string | null;
    items: TaskItem[];
}

export interface CheckpointEntry {
    id: string;
    checkpointId: string;
    path: string;
    existsBefore: boolean;
    contentHashBefore: string | null;
    contentHashAfter: string | null;
    byteSize: number;
    createdAt: number;
}

export interface StartAgentRunArgs {
    conversationId: string;
    workspaceId?: string | null;
    prompt: string;
    mode: AgentMode;
    modelId?: string | null;
    providerId?: string | null;
    permissionProfile?: PermissionProfile | null;
}

export interface SaveProviderArgs {
    id?: string;
    kind: string;
    displayName: string;
    baseUrl?: string | null;
    enabled?: boolean;
    isDefault?: boolean;
    /** Transient input only. The backend moves it to the OS credential store. */
    apiKey?: string;
    credentialLabel?: string;
    credentialProfileId?: string | null;
}

export interface SaveCredentialProfileArgs {
    providerId: string;
    profileId?: string | null;
    label: string;
    apiKey?: string;
    activate?: boolean;
}

export interface AddModelArgs {
    providerId: string;
    modelKey: string;
    displayName?: string;
    contextWindow?: number | null;
    maxOutputTokens?: number | null;
    supportsTools?: boolean;
    supportsVision?: boolean;
    inputPricePerMtok?: number | null;
    outputPricePerMtok?: number | null;
}

export interface UpdateModelArgs {
    id: string;
    favorite?: boolean;
    enabled?: boolean;
    inputPricePerMtok?: number | null;
    outputPricePerMtok?: number | null;
}

export type ApprovalScope = "once" | "session" | "workspace";

export interface ResolveApprovalArgs {
    approvalId: string;
    allow: boolean;
    scope: ApprovalScope;
    modifiedArguments?: Record<string, unknown> | null;
}

/** Typed error surfaced by every failed `invoke`. */
export class BackendError extends Error {
    readonly kind: string;

    constructor(kind: string, message: string) {
        super(message);
        this.name = "BackendError";
        this.kind = kind;
    }

    /** `true` when the requested subsystem is deliberately unavailable. */
    get isNotImplemented(): boolean {
        return this.kind === "not_implemented";
    }
}
