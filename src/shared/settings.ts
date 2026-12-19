/**
 * The settings contract.
 *
 * `SETTING_KEYS` is the single source of truth for dotted paths and MUST stay in
 * sync with `src-tauri/src/config/defaults.rs`. `SettingsDocument` is the
 * flattened, typed view the UI consumes; `coerceSettings` turns the raw JSON
 * bag from the backend into it, falling back to defaults per field so a missing
 * or corrupt row can never break the shell.
 */

import type { AgentMode, PermissionProfile } from "~/shared/types";

export const SETTING_KEYS = {
    theme: "appearance.theme",
    accent: "appearance.accent",
    customAccent: "appearance.customAccent",
    density: "appearance.density",
    fontSize: "appearance.fontSize",
    reducedMotion: "appearance.reducedMotion",
    sidebarGrouping: "appearance.sidebarGrouping",
    showLineNumbers: "appearance.showLineNumbers",
    codeFontLigatures: "appearance.codeFontLigatures",

    sidebarCollapsed: "layout.sidebarCollapsed",
    inspectionPanelOpen: "layout.inspectionPanelOpen",
    inspectionPanelTab: "layout.inspectionPanelTab",
    inspectionPanelWidth: "layout.inspectionPanelWidth",
    statusBarVisible: "layout.statusBarVisible",

    sendOnEnter: "behavior.sendOnEnter",
    autoTitleConversations: "behavior.autoTitleConversations",
    confirmDestructiveActions: "behavior.confirmDestructiveActions",
    restoreLastConversation: "behavior.restoreLastConversation",
    streamResponses: "behavior.streamResponses",

    memoryEnabled: "memory.enabled",
    memoryInitialized: "memory.initialized",
    memoryScope: "memory.scope",
    memoryAutoIndex: "memory.autoIndex",
    memoryMaxDocuments: "memory.maxDocuments",

    selectedProviderId: "providers.selectedProviderId",
    selectedModelId: "providers.selectedModelId",
    providerConfigurations: "providers.configurations",
    defaultProviderId: "providers.defaultProviderId",

    permissionProfile: "permissions.profile",
    autoApproveReads: "permissions.autoApproveReads",
    autoApproveWritesInWorkspace: "permissions.autoApproveWritesInWorkspace",
    autoApproveCommands: "permissions.autoApproveCommands",
    networkAccess: "permissions.networkAccess",
    workspaceTrust: "permissions.workspaceTrust",

    defaultMode: "agent.defaultMode",
    maxIterations: "agent.maxIterations",
    maxTokens: "agent.maxTokens",
    maxSeconds: "agent.maxSeconds",
    roleAssignments: "models.roleAssignments",
    team: "agent.team",
    maxParallelAgents: "agent.maxParallelAgents",
    includeAgentsMd: "agent.includeAgentsMd",
    autoCompactContext: "agent.autoCompactContext",

    editorTabSize: "editor.tabSize",
    editorWordWrap: "editor.wordWrap",
    editorAutoSave: "editor.autoSave",
    editorFormatOnSave: "editor.formatOnSave",

    terminalShell: "terminal.shell",
    terminalFontSize: "terminal.fontSize",
    terminalScrollback: "terminal.scrollback",

    browserHomeUrl: "browser.homeUrl",

    telemetry: "advanced.telemetry",
    experimentalFeatures: "advanced.experimentalFeatures",
    logLevel: "advanced.logLevel",
    autoUpdate: "advanced.autoUpdate",

    onboardingCompleted: "onboarding.completed",
    onboardingCompletedAt: "onboarding.completedAt",
    onboardingAppearance: "onboarding.appearance",
    onboardingProvider: "onboarding.provider",
    onboardingWorkspace: "onboarding.workspace",
    onboardingPermissions: "onboarding.permissions",
    onboardingMemory: "onboarding.memory",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

export type ThemeMode = "light" | "dark" | "system" | "true-black";
export type AccentName = "terracotta" | "clay" | "amber" | "moss" | "slate" | "custom";
export type Density = "compact" | "comfortable" | "spacious";
export type FontSize = "small" | "medium" | "large";
export type ReducedMotionPreference = "system" | "reduce" | "allow";
export type NetworkAccess = "allow" | "ask" | "deny";

export type ModelRole = "main" | "planning" | "summarization" | "memory" | "review";
export type ModelRoleAssignments = Record<ModelRole, string | null>;

/** Legacy onboarding metadata. Live provider configuration comes from SQLite. */
export interface ProviderConfiguration {
    id: string;
    kind: string;
    displayName: string;
    baseUrl: string | null;
    enabled: boolean;
    isDefault: boolean;
    /** Registered model keys; discovery lands with the provider phase. */
    models: string[];
}

/** Fields owned by onboarding, persisted as their own objects. */
export interface OnboardingAppearanceChoice {
    theme: ThemeMode;
    accent: AccentName;
    density: Density;
}

export interface OnboardingProviderChoice {
    kind: string;
    displayName: string;
    baseUrl: string | null;
    /** Model keys only. Never contains credentials. */
    models: string[];
    isDefault: boolean;
}

export interface OnboardingWorkspaceChoice {
    rootPath: string;
    name: string;
}

export interface OnboardingPermissionChoice {
    profile: SettingsDocument["permissionProfile"];
    networkAccess: NetworkAccess;
}

export interface OnboardingMemoryChoice {
    enabled: boolean;
    scope: SettingsDocument["memoryScope"];
}

/** Opaque record of an onboarding decision; the writer owns its shape. */
export type OnboardingDecision = Record<string, unknown> | null;

export interface SettingsDocument {
    theme: ThemeMode;
    accent: AccentName;
    customAccent: string | null;
    density: Density;
    fontSize: FontSize;
    reducedMotion: ReducedMotionPreference;
    sidebarGrouping: "date" | "workspace";
    showLineNumbers: boolean;
    codeFontLigatures: boolean;

    sidebarCollapsed: boolean;
    inspectionPanelOpen: boolean;
    inspectionPanelTab: string;
    inspectionPanelWidth: number;
    statusBarVisible: boolean;

    sendOnEnter: boolean;
    autoTitleConversations: boolean;
    confirmDestructiveActions: boolean;
    restoreLastConversation: boolean;
    streamResponses: boolean;

    memoryEnabled: boolean;
    memoryInitialized: boolean;
    memoryScope: "workspace" | "global" | "off";
    memoryAutoIndex: boolean;
    memoryMaxDocuments: number;

    selectedProviderId: string | null;
    selectedModelId: string | null;
    providerConfigurations: ProviderConfiguration[];
    defaultProviderId: string | null;

    permissionProfile: PermissionProfile;
    autoApproveReads: boolean;
    autoApproveWritesInWorkspace: boolean;
    autoApproveCommands: boolean;
    networkAccess: NetworkAccess;
    workspaceTrust: string[];

    defaultMode: AgentMode;
    maxIterations: number;
    maxTokens: number;
    maxSeconds: number;
    roleAssignments: ModelRoleAssignments;
    team: { id: string; orchestratorModelId?: string; providerId: string; modelId: string; name: string; enabled: boolean }[];
    maxParallelAgents: number;
    includeAgentsMd: boolean;
    autoCompactContext: boolean;

    editorTabSize: number;
    editorWordWrap: boolean;
    editorAutoSave: boolean;
    editorFormatOnSave: boolean;

    terminalShell: string;
    terminalFontSize: number;
    terminalScrollback: number;

    browserHomeUrl: string;

    telemetry: boolean;
    experimentalFeatures: boolean;
    logLevel: "error" | "warn" | "info" | "debug";
    autoUpdate: boolean;

    onboardingCompleted: boolean;
    onboardingCompletedAt: number | null;
    onboardingAppearance: OnboardingDecision;
    onboardingProvider: OnboardingDecision;
    onboardingWorkspace: OnboardingDecision;
    onboardingPermissions: OnboardingDecision;
    onboardingMemory: OnboardingDecision;
}

export const DEFAULT_SETTINGS: SettingsDocument = {
    theme: "system",
    accent: "terracotta",
    customAccent: null,
    density: "comfortable",
    fontSize: "medium",
    reducedMotion: "system",
    sidebarGrouping: "date",
    showLineNumbers: true,
    codeFontLigatures: false,

    sidebarCollapsed: false,
    inspectionPanelOpen: false,
    inspectionPanelTab: "files",
    inspectionPanelWidth: 420,
    statusBarVisible: true,

    sendOnEnter: true,
    autoTitleConversations: true,
    confirmDestructiveActions: true,
    restoreLastConversation: true,
    streamResponses: true,

    memoryEnabled: false,
    memoryInitialized: false,
    memoryScope: "workspace",
    memoryAutoIndex: true,
    memoryMaxDocuments: 2000,

    selectedProviderId: null,
    selectedModelId: null,
    providerConfigurations: [],
    defaultProviderId: null,

    permissionProfile: "ask-before-changes",
    autoApproveReads: true,
    autoApproveWritesInWorkspace: false,
    autoApproveCommands: false,
    networkAccess: "ask",
    workspaceTrust: [],

    defaultMode: "agent",
    maxIterations: 25,
    maxTokens: 200_000,
    maxSeconds: 1800,
    roleAssignments: {
        main: null,
        planning: null,
        summarization: null,
        memory: null,
        review: null,
    },
    team: [],
    maxParallelAgents: 2,
    includeAgentsMd: true,
    autoCompactContext: true,

    editorTabSize: 2,
    editorWordWrap: true,
    editorAutoSave: false,
    editorFormatOnSave: false,

    terminalShell: "",
    terminalFontSize: 13,
    terminalScrollback: 5000,

    browserHomeUrl: "about:blank",

    telemetry: false,
    experimentalFeatures: false,
    logLevel: "info",
    autoUpdate: false,

    onboardingCompleted: false,
    onboardingCompletedAt: null,
    onboardingAppearance: null,
    onboardingProvider: null,
    onboardingWorkspace: null,
    onboardingPermissions: null,
    onboardingMemory: null,
};

const THEMES: ThemeMode[] = ["light", "dark", "system", "true-black"];
const ACCENTS: AccentName[] = [
    "terracotta",
    "clay",
    "amber",
    "moss",
    "slate",
    "custom",
];
const DENSITIES: Density[] = ["compact", "comfortable", "spacious"];
const FONT_SIZES: FontSize[] = ["small", "medium", "large"];
const MOTION: ReducedMotionPreference[] = ["system", "reduce", "allow"];
const NETWORK: NetworkAccess[] = ["allow", "ask", "deny"];
const PROFILES: PermissionProfile[] = [
    "ask-before-changes",
    "auto-approve-workspace-edits",
    "trusted-workspace",
    "read-only",
    "custom",
];
const MODES: AgentMode[] = ["plan", "ask", "agent", "review"];
const MODEL_ROLES: ModelRole[] = ["main", "planning", "summarization", "memory", "review"];
const LOG_LEVELS: SettingsDocument["logLevel"][] = [
    "error",
    "warn",
    "info",
    "debug",
];

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
    return (allowed as readonly unknown[]).includes(value)
        ? (value as T)
        : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, Math.round(value)));
}

function strOrNull(value: unknown): string | null {
    return typeof value === "string" && value.length > 0 ? value : null;
}

function text(value: unknown, fallback: string): string {
    return typeof value === "string" ? value : fallback;
}

function stringArray(value: unknown, fallback: string[] = []): string[] {
    if (!Array.isArray(value)) return fallback;
    return value.filter((entry): entry is string => typeof entry === "string");
}

function permissionProfile(value: unknown, fallback: PermissionProfile): PermissionProfile {
    const migrated = value === "ask"
        ? "ask-before-changes"
        : value === "balanced"
            ? "auto-approve-workspace-edits"
            : value === "autonomous"
                ? "trusted-workspace"
                : value;
    return pick(migrated, PROFILES, fallback);
}

function agentMode(value: unknown, fallback: AgentMode): AgentMode {
    return pick(value === "manual" ? "agent" : value, MODES, fallback);
}

function roleAssignments(value: unknown, fallback: ModelRoleAssignments): ModelRoleAssignments {
    const source = value && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {};
    return Object.fromEntries(MODEL_ROLES.map((role) => [
        role,
        strOrNull(source[role]) ?? fallback[role],
    ])) as ModelRoleAssignments;
}

/** Onboarding decisions are opaque: only their object-ness is validated. */
function decisionOrNull(value: unknown): OnboardingDecision {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
}

function providerConfigurations(value: unknown): ProviderConfiguration[] {
    if (!Array.isArray(value)) return [];
    const out: ProviderConfiguration[] = [];
    for (const raw of value) {
        if (!raw || typeof raw !== "object") continue;
        const entry = raw as Record<string, unknown>;
        if (typeof entry.id !== "string" || typeof entry.kind !== "string") continue;
        out.push({
            id: entry.id,
            kind: entry.kind,
            displayName: text(entry.displayName, entry.kind),
            baseUrl: strOrNull(entry.baseUrl),
            enabled: bool(entry.enabled, true),
            isDefault: bool(entry.isDefault, false),
            models: stringArray(entry.models),
        });
    }
    return out;
}

/**
 * Normalises the raw setting bag into a complete, valid document.
 * Unknown keys are dropped; missing keys fall back to defaults.
 */
export function coerceSettings(
    raw: Record<string, unknown>,
    defaults: SettingsDocument = DEFAULT_SETTINGS,
): SettingsDocument {
    const get = (key: string): unknown => raw[key];

    return {
        theme: pick(get(SETTING_KEYS.theme), THEMES, defaults.theme),
        accent: pick(get(SETTING_KEYS.accent), ACCENTS, defaults.accent),
        customAccent: strOrNull(get(SETTING_KEYS.customAccent)),
        density: pick(get(SETTING_KEYS.density), DENSITIES, defaults.density),
        fontSize: pick(get(SETTING_KEYS.fontSize), FONT_SIZES, defaults.fontSize),
        reducedMotion: pick(
            get(SETTING_KEYS.reducedMotion),
            MOTION,
            defaults.reducedMotion,
        ),
        sidebarGrouping: pick(
            get(SETTING_KEYS.sidebarGrouping),
            ["date", "workspace"] as const,
            defaults.sidebarGrouping,
        ),
        showLineNumbers: bool(
            get(SETTING_KEYS.showLineNumbers),
            defaults.showLineNumbers,
        ),
        codeFontLigatures: bool(
            get(SETTING_KEYS.codeFontLigatures),
            defaults.codeFontLigatures,
        ),

        sidebarCollapsed: bool(
            get(SETTING_KEYS.sidebarCollapsed),
            defaults.sidebarCollapsed,
        ),
        inspectionPanelOpen: bool(
            get(SETTING_KEYS.inspectionPanelOpen),
            defaults.inspectionPanelOpen,
        ),
        inspectionPanelTab: text(
            get(SETTING_KEYS.inspectionPanelTab),
            defaults.inspectionPanelTab,
        ),
        inspectionPanelWidth: num(
            get(SETTING_KEYS.inspectionPanelWidth),
            defaults.inspectionPanelWidth,
            340,
            720,
        ),
        statusBarVisible: bool(
            get(SETTING_KEYS.statusBarVisible),
            defaults.statusBarVisible,
        ),

        sendOnEnter: bool(get(SETTING_KEYS.sendOnEnter), defaults.sendOnEnter),
        autoTitleConversations: bool(
            get(SETTING_KEYS.autoTitleConversations),
            defaults.autoTitleConversations,
        ),
        confirmDestructiveActions: bool(
            get(SETTING_KEYS.confirmDestructiveActions),
            defaults.confirmDestructiveActions,
        ),
        restoreLastConversation: bool(
            get(SETTING_KEYS.restoreLastConversation),
            defaults.restoreLastConversation,
        ),
        streamResponses: bool(
            get(SETTING_KEYS.streamResponses),
            defaults.streamResponses,
        ),

        memoryEnabled: bool(get(SETTING_KEYS.memoryEnabled), defaults.memoryEnabled),
        memoryInitialized: bool(
            get(SETTING_KEYS.memoryInitialized),
            defaults.memoryInitialized,
        ),
        memoryScope: pick(
            get(SETTING_KEYS.memoryScope),
            ["workspace", "global", "off"] as const,
            defaults.memoryScope,
        ),
        memoryAutoIndex: bool(
            get(SETTING_KEYS.memoryAutoIndex),
            defaults.memoryAutoIndex,
        ),
        memoryMaxDocuments: num(
            get(SETTING_KEYS.memoryMaxDocuments),
            defaults.memoryMaxDocuments,
            100,
            100_000,
        ),

        selectedProviderId: strOrNull(get(SETTING_KEYS.selectedProviderId)),
        selectedModelId: strOrNull(get(SETTING_KEYS.selectedModelId)),
        providerConfigurations: providerConfigurations(
            get(SETTING_KEYS.providerConfigurations),
        ),
        defaultProviderId: strOrNull(get(SETTING_KEYS.defaultProviderId)),

        permissionProfile: permissionProfile(
            get(SETTING_KEYS.permissionProfile),
            defaults.permissionProfile,
        ),
        autoApproveReads: bool(
            get(SETTING_KEYS.autoApproveReads),
            defaults.autoApproveReads,
        ),
        autoApproveWritesInWorkspace: bool(
            get(SETTING_KEYS.autoApproveWritesInWorkspace),
            defaults.autoApproveWritesInWorkspace,
        ),
        autoApproveCommands: bool(
            get(SETTING_KEYS.autoApproveCommands),
            defaults.autoApproveCommands,
        ),
        networkAccess: pick(
            get(SETTING_KEYS.networkAccess),
            NETWORK,
            defaults.networkAccess,
        ),
        workspaceTrust: stringArray(get(SETTING_KEYS.workspaceTrust)),

        defaultMode: agentMode(get(SETTING_KEYS.defaultMode), defaults.defaultMode),
        maxIterations: num(
            get(SETTING_KEYS.maxIterations),
            defaults.maxIterations,
            1,
            500,
        ),
        maxTokens: num(get(SETTING_KEYS.maxTokens), defaults.maxTokens, 1000, 10_000_000),
        maxSeconds: num(get(SETTING_KEYS.maxSeconds), defaults.maxSeconds, 10, 86_400),
        roleAssignments: roleAssignments(
            get(SETTING_KEYS.roleAssignments),
            defaults.roleAssignments,
        ),
        team: (() => {
            const rows = get(SETTING_KEYS.team);
            return Array.isArray(rows) ? rows.filter(row => row && typeof row.id === "string" &&
                (row.orchestratorModelId === undefined || typeof row.orchestratorModelId === "string") &&
                typeof row.providerId === "string" && typeof row.modelId === "string" &&
                typeof row.name === "string" && typeof row.enabled === "boolean") : [];
        })(),
        maxParallelAgents: num(
            get(SETTING_KEYS.maxParallelAgents),
            defaults.maxParallelAgents,
            1,
            16,
        ),
        includeAgentsMd: bool(
            get(SETTING_KEYS.includeAgentsMd),
            defaults.includeAgentsMd,
        ),
        autoCompactContext: bool(
            get(SETTING_KEYS.autoCompactContext),
            defaults.autoCompactContext,
        ),

        editorTabSize: num(
            get(SETTING_KEYS.editorTabSize),
            defaults.editorTabSize,
            1,
            8,
        ),
        editorWordWrap: bool(
            get(SETTING_KEYS.editorWordWrap),
            defaults.editorWordWrap,
        ),
        editorAutoSave: bool(
            get(SETTING_KEYS.editorAutoSave),
            defaults.editorAutoSave,
        ),
        editorFormatOnSave: bool(
            get(SETTING_KEYS.editorFormatOnSave),
            defaults.editorFormatOnSave,
        ),

        terminalShell: text(
            get(SETTING_KEYS.terminalShell),
            defaults.terminalShell,
        ),
        terminalFontSize: num(
            get(SETTING_KEYS.terminalFontSize),
            defaults.terminalFontSize,
            9,
            24,
        ),
        terminalScrollback: num(
            get(SETTING_KEYS.terminalScrollback),
            defaults.terminalScrollback,
            500,
            100_000,
        ),

        browserHomeUrl: text(
            get(SETTING_KEYS.browserHomeUrl),
            defaults.browserHomeUrl,
        ),

        telemetry: bool(get(SETTING_KEYS.telemetry), defaults.telemetry),
        experimentalFeatures: bool(
            get(SETTING_KEYS.experimentalFeatures),
            defaults.experimentalFeatures,
        ),
        logLevel: pick(get(SETTING_KEYS.logLevel), LOG_LEVELS, defaults.logLevel),
        autoUpdate: bool(get(SETTING_KEYS.autoUpdate), defaults.autoUpdate),

        onboardingCompleted: bool(
            get(SETTING_KEYS.onboardingCompleted),
            defaults.onboardingCompleted,
        ),
        onboardingCompletedAt:
            typeof get(SETTING_KEYS.onboardingCompletedAt) === "number"
                ? (get(SETTING_KEYS.onboardingCompletedAt) as number)
                : null,
        onboardingAppearance: decisionOrNull(
            get(SETTING_KEYS.onboardingAppearance),
        ),
        onboardingProvider: decisionOrNull(get(SETTING_KEYS.onboardingProvider)),
        onboardingWorkspace: decisionOrNull(get(SETTING_KEYS.onboardingWorkspace)),
        onboardingPermissions: decisionOrNull(
            get(SETTING_KEYS.onboardingPermissions),
        ),
        onboardingMemory: decisionOrNull(get(SETTING_KEYS.onboardingMemory)),
    };
}

/** Sparse patch shape used by `settingsStore.updateSettings(...)`. */
export type SettingsPatch = Partial<Record<keyof SettingsDocument, unknown>>;

export const PERMISSION_PROFILE_META: Record<
    PermissionProfile,
    { label: string; description: string }
> = {
    "ask-before-changes": {
        label: "Ask before changes",
        description: "Reads may proceed; file changes and commands require approval.",
    },
    "auto-approve-workspace-edits": {
        label: "Auto-approve workspace edits",
        description: "Allow contained file edits; commands and risky actions still ask.",
    },
    "trusted-workspace": {
        label: "Trusted workspace",
        description: "Allow workspace tools without routine prompts; dangerous operations remain gated.",
    },
    "read-only": {
        label: "Read-only",
        description: "Inspect and answer only — no file changes or commands.",
    },
    custom: {
        label: "Custom",
        description: "Use the individual permission overrides below.",
    },
};

export const MODE_META: Record<AgentMode, { label: string; description: string }> = {
    plan: {
        label: "Plan",
        description: "Draft a plan and wait for approval before making changes.",
    },
    ask: {
        label: "Ask",
        description: "Read-only exploration and answers.",
    },
    agent: {
        label: "Agent",
        description: "Full tool loop with permission gates.",
    },
    review: {
        label: "Review",
        description: "Inspect changes and provide a read-only review.",
    },
};
