/**
 * Typed bridge to the Rust backend.
 *
 * Every call goes through `invokeCommand`, which normalises failures into a
 * [`BackendError`](src/shared/types.ts:1) so the UI can branch on
 * `error.kind` (`not_implemented`, `not_found`, `invalid_input`, ...) instead of
 * parsing strings.
 *
 * When the app runs in a plain browser (`npm run dev` without Tauri), a
 * clearly-labelled degraded mode keeps the shell inspectable: settings are kept
 * in `localStorage` and anything that needs the real backend throws a
 * `BackendError` with `kind: "unavailable"`. No part of this simulates agent
 * output.
 */

import type {
    AddModelArgs,
    CredentialProfile,
    AgentEvent,
    AgentRun,
    AgentStatus,
    AppInfo,
    CheckpointEntry,
    Conversation,
    ConversationExport,
    ConversationPatch,
    CreatedMessage,
    Diagnostics,
    EnvironmentInfo,
    MemoryStatus,
    Message,
    MessagePart,
    ModelDescriptor,
    PersistedSetting,
    ProviderDescriptor,
    ProviderWithModels,
    ResolveApprovalArgs,
    SaveCredentialProfileArgs,
    SaveProviderArgs,
    StartAgentRunArgs,
    TaskPlan,
    TerminalProfile,
    ToolDescriptor,
    UpdateModelArgs,
    UsageSummary,
    Workspace,
    WorkspaceEntry,
    WorkspaceSummary,
} from "~/shared/types";
import { BackendError } from "~/shared/types";

/** The Rust command names, mirrored from `src-tauri/src/commands/mod.rs`. */
export const COMMANDS = {
    getAppInfo: "get_app_info",
    getDiagnostics: "get_diagnostics",
    getUsageSummary: "get_usage_summary",
    writeTextFile: "write_text_file",

    getSettings: "get_settings",
    setSetting: "set_setting",
    setSettings: "set_settings",
    resetSettings: "reset_settings",
    getDefaultSettings: "get_default_settings",

    listWorkspaces: "list_workspaces",
    getActiveWorkspace: "get_active_workspace",
    addWorkspace: "add_workspace",
    setActiveWorkspace: "set_active_workspace",
    removeWorkspace: "remove_workspace",
    editorDocument: "editor_document",
    saveEditorDocument: "save_editor_document",
    memoryFiles: "memory_files",
    openHomePage: "open_home_page",
    listWorkspaceEntries: "list_workspace_entries",
    pickWorkspaceFolder: "pick_workspace_folder",

    listConversations: "list_conversations",
    getConversation: "get_conversation",
    createConversation: "create_conversation",
    updateConversation: "update_conversation",
    deleteConversation: "delete_conversation",
    duplicateConversation: "duplicate_conversation",
    exportConversation: "export_conversation",
    exportConversationToFile: "export_conversation_to_file",
    searchConversations: "search_conversations",
    listMessages: "list_messages",
    listMessageParts: "list_message_parts",
    createMessage: "create_message",

    listProviderKinds: "list_provider_kinds",
    listProviders: "list_providers",
    saveProvider: "save_provider",
    saveCredentialProfile: "save_credential_profile",
    selectCredentialProfile: "select_credential_profile",
    deleteCredentialProfile: "delete_credential_profile",
    deleteProvider: "delete_provider",
    testProvider: "test_provider",
    discoverModels: "discover_models",
    addModel: "add_model",
    updateModel: "update_model",
    deleteModel: "delete_model",
    credentialStorageStatus: "credential_storage_status",

    getEnvironment: "get_environment",
    getTerminalProfiles: "get_terminal_profiles",
    getMemoryStatus: "get_memory_status",

    getAgentStatus: "get_agent_status",
    listTools: "list_tools",
    startAgentRun: "start_agent_run",
    cancelRun: "cancel_run",
    pauseRun: "pause_run",
    answerQuestion: "answer_question",
    resolveApproval: "resolve_approval",
    getRun: "get_run",
    listRunEvents: "list_run_events",
    latestConversationRun: "latest_conversation_run",
    getTaskPlan: "get_task_plan",
    setTaskPlanStatus: "set_task_plan_status",
    listCheckpoints: "list_checkpoints",
    restoreCheckpointFile: "restore_checkpoint_file",
    restoreRun: "restore_run",
} as const;

export const AGENT_EVENT_CHANNEL = "agent://event";

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

declare global {
    interface Window {
        __TAURI_INTERNALS__?: {
            invoke?: InvokeFn;
        };
        __TAURI__?: {
            core?: { invoke?: InvokeFn };
        };
    }
}

let invokeImpl: InvokeFn | null | undefined;

/** Detects the Tauri runtime. Cached because the global never disappears. */
export function isTauriRuntime(): boolean {
    if (typeof window === "undefined") return false;
    return Boolean(
        window.__TAURI_INTERNALS__?.invoke ?? window.__TAURI__?.core?.invoke,
    );
}

async function resolveInvoke(): Promise<InvokeFn | null> {
    if (invokeImpl !== undefined) return invokeImpl;
    if (!isTauriRuntime()) {
        invokeImpl = null;
        return null;
    }
    const mod = await import("@tauri-apps/api/core");
    invokeImpl = mod.invoke as InvokeFn;
    return invokeImpl;
}

function toBackendError(error: unknown): BackendError {
    if (error instanceof BackendError) return error;
    if (error && typeof error === "object") {
        const candidate = error as { kind?: unknown; message?: unknown };
        if (typeof candidate.kind === "string") {
            return new BackendError(
                candidate.kind,
                typeof candidate.message === "string"
                    ? candidate.message
                    : "The backend reported an error.",
            );
        }
        if (typeof candidate.message === "string") {
            return new BackendError("internal", candidate.message);
        }
    }
    return new BackendError(
        "internal",
        typeof error === "string" ? error : "Unexpected backend failure.",
    );
}

/** Invokes a Rust command, converting every failure into a `BackendError`. */
export async function invokeCommand<T>(
    command: string,
    args?: Record<string, unknown>,
): Promise<T> {
    const invoke = await resolveInvoke();
    if (!invoke) {
        throw new BackendError(
            "unavailable",
            `${command} requires the desktop app (Tauri). Run "npm run tauri:dev".`,
        );
    }
    try {
        return await invoke<T>(command, args);
    } catch (error) {
        throw toBackendError(error);
    }
}

// --------------------------------------------------------------------- app

export const getAppInfo = () => invokeCommand<AppInfo>(COMMANDS.getAppInfo);
export const getDiagnostics = () =>
    invokeCommand<Diagnostics>(COMMANDS.getDiagnostics);
export const getUsageSummary = () =>
    invokeCommand<UsageSummary>(COMMANDS.getUsageSummary);
export const writeTextFile = (path: string, contents: string) =>
    invokeCommand<string>(COMMANDS.writeTextFile, { args: { path, contents } });

// ---------------------------------------------------------------- settings

export const getSettings = () =>
    invokeCommand<PersistedSetting[]>(COMMANDS.getSettings);

export const setSetting = (key: string, value: unknown, scope?: string) =>
    invokeCommand<PersistedSetting>(COMMANDS.setSetting, {
        args: { key, value, scope },
    });

export const setSettings = (
    values: Record<string, unknown>,
    scope?: string,
) =>
    invokeCommand<number>(COMMANDS.setSettings, { args: { values, scope } });

export const resetSettings = () =>
    invokeCommand<void>(COMMANDS.resetSettings);

// -------------------------------------------------------------- workspaces

export const listWorkspaces = () =>
    invokeCommand<WorkspaceSummary[]>(COMMANDS.listWorkspaces);
export const getActiveWorkspace = () =>
    invokeCommand<Workspace | null>(COMMANDS.getActiveWorkspace);
export const addWorkspace = (rootPath: string, name?: string) =>
    invokeCommand<Workspace>(COMMANDS.addWorkspace, { args: { rootPath, name } });
export const setActiveWorkspace = (id: string) =>
    invokeCommand<Workspace>(COMMANDS.setActiveWorkspace, { id });
export const removeWorkspace = (id: string) =>
    invokeCommand<void>(COMMANDS.removeWorkspace, { id });
export const listWorkspaceEntries = (options: {
    workspaceId?: string;
    path?: string;
    includeHidden?: boolean;
}) =>
    invokeCommand<WorkspaceEntry[]>(COMMANDS.listWorkspaceEntries, {
        args: {
            workspaceId: options.workspaceId,
            path: options.path,
            includeHidden: options.includeHidden ?? false,
        },
    });
export const pickWorkspaceFolder = () =>
    invokeCommand<string | null>(COMMANDS.pickWorkspaceFolder);

// ----------------------------------------------------------- conversations

export const listConversations = (includeArchived = false) =>
    invokeCommand<Conversation[]>(COMMANDS.listConversations, { includeArchived });
export const getConversation = (id: string) =>
    invokeCommand<Conversation>(COMMANDS.getConversation, { id });
export const createConversation = (args: {
    workspaceId?: string | null;
    title?: string;
    modelId?: string | null;
    providerId?: string | null;
    mode?: string;
    permissionProfile?: string;
    kind?: string;
}) => invokeCommand<Conversation>(COMMANDS.createConversation, { args });
export const updateConversation = (id: string, patch: ConversationPatch) =>
    invokeCommand<Conversation>(COMMANDS.updateConversation, { id, patch });
export const deleteConversation = (id: string) =>
    invokeCommand<void>(COMMANDS.deleteConversation, { id });
export const duplicateConversation = (id: string) =>
    invokeCommand<Conversation>(COMMANDS.duplicateConversation, { id });
export const exportConversation = (id: string) =>
    invokeCommand<ConversationExport>(COMMANDS.exportConversation, { id });
export const exportConversationToFile = (id: string) =>
    invokeCommand<string | null>(COMMANDS.exportConversationToFile, { id });
export const searchConversations = (query: string, limit = 50) =>
    invokeCommand<Conversation[]>(COMMANDS.searchConversations, { query, limit });
export const listMessages = (conversationId: string) =>
    invokeCommand<Message[]>(COMMANDS.listMessages, { conversationId });
export const listMessageParts = (conversationId: string) =>
    invokeCommand<MessagePart[]>(COMMANDS.listMessageParts, { conversationId });
export const createMessage = (
    conversationId: string,
    role: string,
    text: string,
) =>
    invokeCommand<CreatedMessage>(COMMANDS.createMessage, {
        args: { conversationId, role, text },
    });

// ---------------------------------------------------------------- providers

export const listProviderKinds = () =>
    invokeCommand<ProviderDescriptor[]>(COMMANDS.listProviderKinds);
export const listProviders = () =>
    invokeCommand<ProviderWithModels[]>(COMMANDS.listProviders);
export const saveProvider = (args: SaveProviderArgs) =>
    invokeCommand<ProviderWithModels>(COMMANDS.saveProvider, { args });
export const saveCredentialProfile = (args: SaveCredentialProfileArgs) =>
    invokeCommand<CredentialProfile[]>(COMMANDS.saveCredentialProfile, { args });
export const selectCredentialProfile = (providerId: string, profileId: string) =>
    invokeCommand<CredentialProfile[]>(COMMANDS.selectCredentialProfile, { providerId, profileId });
export const deleteCredentialProfile = (providerId: string, profileId: string) =>
    invokeCommand<CredentialProfile[]>(COMMANDS.deleteCredentialProfile, { providerId, profileId });
export const deleteProvider = (id: string) =>
    invokeCommand<void>(COMMANDS.deleteProvider, { id });
export const testProvider = (id: string) =>
    invokeCommand<number>(COMMANDS.testProvider, { id });
export const discoverModels = (id: string) =>
    invokeCommand<ModelDescriptor[]>(COMMANDS.discoverModels, { id });
export const addModel = (args: AddModelArgs) =>
    invokeCommand<ModelDescriptor>(COMMANDS.addModel, { args });
export const updateModel = (args: UpdateModelArgs) =>
    invokeCommand<ModelDescriptor>(COMMANDS.updateModel, { args });
export const deleteModel = (id: string) =>
    invokeCommand<void>(COMMANDS.deleteModel, { id });
export const credentialStorageStatus = () =>
    invokeCommand<boolean>(COMMANDS.credentialStorageStatus);

// ------------------------------------------------- environment and memory

export const getEnvironment = () =>
    invokeCommand<EnvironmentInfo>(COMMANDS.getEnvironment);
export const getTerminalProfiles = () =>
    invokeCommand<TerminalProfile[]>(COMMANDS.getTerminalProfiles);
export const getMemoryStatus = (workspaceId?: string) =>
    invokeCommand<MemoryStatus>(COMMANDS.getMemoryStatus, { workspaceId });

// -------------------------------------------------------- agent and tools

export const getAgentStatus = () =>
    invokeCommand<AgentStatus>(COMMANDS.getAgentStatus);
export const listTools = () => invokeCommand<ToolDescriptor[]>(COMMANDS.listTools);
export const startAgentRun = (args: StartAgentRunArgs) =>
    invokeCommand<string>(COMMANDS.startAgentRun, { args });
export const cancelRun = (runId: string) =>
    invokeCommand<void>(COMMANDS.cancelRun, { runId });
export const pauseRun = (runId: string, paused: boolean) =>
    invokeCommand<void>(COMMANDS.pauseRun, { runId, paused });
export const answerQuestion = (questionId: string, answer: string) =>
    invokeCommand<void>(COMMANDS.answerQuestion, { questionId, answer });
export const resolveApproval = (args: ResolveApprovalArgs) =>
    invokeCommand<void>(COMMANDS.resolveApproval, { args });
export const getRun = (runId: string) =>
    invokeCommand<AgentRun>(COMMANDS.getRun, { runId });
export const listRunEvents = (runId: string) =>
    invokeCommand<AgentEvent[]>(COMMANDS.listRunEvents, { runId });
export const latestConversationRun = (conversationId: string) =>
    invokeCommand<string | null>(COMMANDS.latestConversationRun, { conversationId });
export const getTaskPlan = (conversationId: string) =>
    invokeCommand<TaskPlan | null>(COMMANDS.getTaskPlan, { conversationId });
export const setTaskPlanStatus = (planId: string, status: string) =>
    invokeCommand<void>(COMMANDS.setTaskPlanStatus, { planId, status });
export const listCheckpoints = (runId?: string, checkpointId?: string) =>
    invokeCommand<CheckpointEntry[]>(COMMANDS.listCheckpoints, { runId, checkpointId });
export const restoreCheckpointFile = (workspaceId: string, entryId: string) =>
    invokeCommand<CheckpointEntry>(COMMANDS.restoreCheckpointFile, { workspaceId, entryId });
export const restoreRun = (workspaceId: string, runId: string) =>
    invokeCommand<CheckpointEntry[]>(COMMANDS.restoreRun, { workspaceId, runId });

/**
 * Subscribes to durable agent events. Browser dev mode is an explicit no-op:
 * there is no event transport and no synthetic event stream.
 */
export async function subscribeAgentEvents(
    listener: (event: AgentEvent) => void,
): Promise<() => void> {
    if (!isTauriRuntime()) return () => { };
    const { listen } = await import("@tauri-apps/api/event");
    return listen<AgentEvent>(AGENT_EVENT_CHANNEL, (event) => listener(event.payload));
}

// ----------------------------------------------------------- native dialog

/**
 * Opens the native open dialog. Imported lazily so the plugin is never touched
 * outside Tauri.
 */
export async function pickFiles(options?: {
    multiple?: boolean;
    directory?: boolean;
    title?: string;
    filters?: { name: string; extensions: string[] }[];
}): Promise<string[]> {
    if (!isTauriRuntime()) {
        throw new BackendError(
            "unavailable",
            "The native file dialog is only available in the desktop app.",
        );
    }
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selection = await open({
        multiple: options?.multiple ?? true,
        directory: options?.directory ?? false,
        title: options?.title,
        filters: options?.filters,
    });
    if (selection === null) return [];
    return Array.isArray(selection) ? selection : [selection];
}

export const editorDocument = (workspaceId:string,path:string) =>
    invokeCommand<{text:string;hash:string}>(COMMANDS.editorDocument,{workspaceId,path});
export const saveEditorDocument = (workspaceId:string,path:string,text:string,hash:string) =>
    invokeCommand<string>(COMMANDS.saveEditorDocument,{workspaceId,path,text,hash});
export const memoryFiles = (workspaceId:string,refresh:boolean,query:string) =>
    invokeCommand<string[]>(COMMANDS.memoryFiles,{workspaceId,refresh,query});
export const openHomePage = (confirmed:boolean, address?:string) => invokeCommand<void>(COMMANDS.openHomePage,{confirmed,address});
