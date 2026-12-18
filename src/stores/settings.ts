/**
 * Settings store — the single writable source of truth for preferences.
 *
 * Reads are reactive via `settings()` (a store proxy); writes are optimistic and
 * then persisted through `set_setting`/`set_settings`, so the UI never waits on
 * a round trip but a failure rolls the optimistic value back and surfaces the
 * error.
 *
 * In the browser-only dev mode (`npm run dev` without Tauri) the same document
 * is persisted to `localStorage` instead, clearly marked as degraded — nothing
 * about the *data model* changes, only the transport.
 */

import { createStore, produce } from "solid-js/store";
import { createSignal } from "solid-js";

import {
    getSettings as fetchSettings,
    isTauriRuntime,
    resetSettings as backendReset,
    setSettings as backendSetSettings,
} from "~/lib/backend";
import { applyTheme, watchSystemPreferences } from "~/lib/theme";
import { BRANDING } from "~/lib/branding";
import {
    coerceSettings,
    DEFAULT_SETTINGS,
    SETTING_KEYS,
    type SettingsDocument,
    type SettingsPatch,
} from "~/shared/settings";
import type { ResolvedTheme } from "~/lib/theme";

// Re-exported so components import every settings concern from one module.
export {
    DEFAULT_SETTINGS,
    PERMISSION_PROFILE_META,
    MODE_META,
    type SettingsDocument,
    type SettingsPatch,
} from "~/shared/settings";

const STORAGE_KEY = `${BRANDING.storageNamespace}.settings`;

/** Maps a `SettingsDocument` key to its persisted dotted path. */
const KEY_TO_PATH: Record<keyof SettingsDocument, string> = {
    theme: SETTING_KEYS.theme,
    accent: SETTING_KEYS.accent,
    customAccent: SETTING_KEYS.customAccent,
    density: SETTING_KEYS.density,
    fontSize: SETTING_KEYS.fontSize,
    reducedMotion: SETTING_KEYS.reducedMotion,
    sidebarGrouping: SETTING_KEYS.sidebarGrouping,
    showLineNumbers: SETTING_KEYS.showLineNumbers,
    codeFontLigatures: SETTING_KEYS.codeFontLigatures,
    sidebarCollapsed: SETTING_KEYS.sidebarCollapsed,
    inspectionPanelOpen: SETTING_KEYS.inspectionPanelOpen,
    inspectionPanelTab: SETTING_KEYS.inspectionPanelTab,
    inspectionPanelWidth: SETTING_KEYS.inspectionPanelWidth,
    statusBarVisible: SETTING_KEYS.statusBarVisible,
    sendOnEnter: SETTING_KEYS.sendOnEnter,
    autoTitleConversations: SETTING_KEYS.autoTitleConversations,
    confirmDestructiveActions: SETTING_KEYS.confirmDestructiveActions,
    restoreLastConversation: SETTING_KEYS.restoreLastConversation,
    streamResponses: SETTING_KEYS.streamResponses,
    memoryEnabled: SETTING_KEYS.memoryEnabled,
    memoryInitialized: SETTING_KEYS.memoryInitialized,
    memoryScope: SETTING_KEYS.memoryScope,
    memoryAutoIndex: SETTING_KEYS.memoryAutoIndex,
    memoryMaxDocuments: SETTING_KEYS.memoryMaxDocuments,
    selectedProviderId: SETTING_KEYS.selectedProviderId,
    selectedModelId: SETTING_KEYS.selectedModelId,
    providerConfigurations: SETTING_KEYS.providerConfigurations,
    defaultProviderId: SETTING_KEYS.defaultProviderId,
    permissionProfile: SETTING_KEYS.permissionProfile,
    autoApproveReads: SETTING_KEYS.autoApproveReads,
    autoApproveWritesInWorkspace: SETTING_KEYS.autoApproveWritesInWorkspace,
    autoApproveCommands: SETTING_KEYS.autoApproveCommands,
    networkAccess: SETTING_KEYS.networkAccess,
    workspaceTrust: SETTING_KEYS.workspaceTrust,
    defaultMode: SETTING_KEYS.defaultMode,
    maxIterations: SETTING_KEYS.maxIterations,
    maxTokens: SETTING_KEYS.maxTokens,
    maxSeconds: SETTING_KEYS.maxSeconds,
    roleAssignments: SETTING_KEYS.roleAssignments,
    team: SETTING_KEYS.team,
    maxParallelAgents: SETTING_KEYS.maxParallelAgents,
    includeAgentsMd: SETTING_KEYS.includeAgentsMd,
    autoCompactContext: SETTING_KEYS.autoCompactContext,
    editorTabSize: SETTING_KEYS.editorTabSize,
    editorWordWrap: SETTING_KEYS.editorWordWrap,
    editorAutoSave: SETTING_KEYS.editorAutoSave,
    editorFormatOnSave: SETTING_KEYS.editorFormatOnSave,
    terminalShell: SETTING_KEYS.terminalShell,
    terminalFontSize: SETTING_KEYS.terminalFontSize,
    terminalScrollback: SETTING_KEYS.terminalScrollback,
    browserHomeUrl: SETTING_KEYS.browserHomeUrl,
    telemetry: SETTING_KEYS.telemetry,
    experimentalFeatures: SETTING_KEYS.experimentalFeatures,
    logLevel: SETTING_KEYS.logLevel,
    autoUpdate: SETTING_KEYS.autoUpdate,
    onboardingCompleted: SETTING_KEYS.onboardingCompleted,
    onboardingCompletedAt: SETTING_KEYS.onboardingCompletedAt,
    onboardingAppearance: SETTING_KEYS.onboardingAppearance,
    onboardingProvider: SETTING_KEYS.onboardingProvider,
    onboardingWorkspace: SETTING_KEYS.onboardingWorkspace,
    onboardingPermissions: SETTING_KEYS.onboardingPermissions,
    onboardingMemory: SETTING_KEYS.onboardingMemory,
};

const [settingsStore, setSettingsStore] = createStore<SettingsDocument>({
    ...DEFAULT_SETTINGS,
});
const [loaded, setLoaded] = createSignal(false);
const [persistError, setPersistError] = createSignal<string | null>(null);
const [resolvedTheme, setResolvedTheme] = createSignal<ResolvedTheme>("light");
const [reducedMotionActive, setReducedMotionActive] = createSignal(false);

export {
    persistError,
    resolvedTheme,
    reducedMotionActive,
    loaded as settingsLoaded,
};

/** Reactive read access to the settings document. */
export function settings(): SettingsDocument {
    return settingsStore;
}

function readBrowserSettings(): Record<string, unknown> {
    try {
        if (typeof localStorage === "undefined") return {};
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as Record<string, unknown> : {};
    } catch {
        return {};
    }
}

function writeBrowserSettings(document: SettingsDocument): void {
    if (typeof localStorage === "undefined") return;
    const payload: Record<string, unknown> = {};
    for (const [field, path] of Object.entries(KEY_TO_PATH)) {
        payload[path] = document[field as keyof SettingsDocument];
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

/** Re-applies appearance attributes to the DOM. Safe to call often. */
export function refreshAppearance(): void {
    const result = applyTheme(settingsStore);
    setResolvedTheme(result.resolvedTheme);
    setReducedMotionActive(result.reducedMotion);
}

/** Loads settings from the backend (or `localStorage` in degraded mode). */
export async function loadSettings(): Promise<void> {
    if (!isTauriRuntime()) {
        setSettingsStore(coerceSettings(readBrowserSettings()));
        refreshAppearance();
        setLoaded(true);
        return;
    }
    try {
        const rows = await fetchSettings();
        const raw: Record<string, unknown> = {};
        for (const row of rows) {
            raw[row.key] = row.value;
        }
        setSettingsStore(coerceSettings(raw));
        setPersistError(null);
    } catch (error) {
        setPersistError(error instanceof Error ? error.message : String(error));
        // Defaults keep the shell usable even if the database is unreachable.
        setSettingsStore(coerceSettings({}));
    }
    refreshAppearance();
    setLoaded(true);
}

/**
 * Applies a patch: updates the store immediately, then persists each changed
 * field. On failure the previous value is restored and `persistError` is set.
 */
export async function updateSettings(patch: SettingsPatch): Promise<void> {
    const previous: SettingsPatch = {};
    const normalized: SettingsPatch = {};
    for (const [field,value] of Object.entries(patch)) {
        const key = field as keyof SettingsDocument;
        normalized[key] = typeof value === "number" ? coerceSettings({[KEY_TO_PATH[key]]:value})[key] : value;
    }
    patch = normalized;
    const writes: Record<string, unknown> = {};

    for (const [field, value] of Object.entries(patch)) {
        const key = field as keyof SettingsDocument;
        const path = KEY_TO_PATH[key];
        if (!path) continue;
        previous[key] = settingsStore[key];
        writes[path] = value;
    }
    if (Object.keys(writes).length === 0) return;

    // Optimistic apply.
    setSettingsStore(
        produce((draft) => {
            const writable = draft as unknown as Record<string, unknown>;
            for (const [field, value] of Object.entries(patch)) {
                writable[field] = value;
            }
        }),
    );
    refreshAppearance();

    try {
        if (isTauriRuntime()) {
            await backendSetSettings(writes);
        } else {
            writeBrowserSettings(settingsStore);
        }
        setPersistError(null);
    } catch (error) {
        setSettingsStore(
            produce((draft) => {
                const writable = draft as unknown as Record<string, unknown>;
                for (const [field, value] of Object.entries(previous)) {
                    writable[field] = value;
                }
            }),
        );
        refreshAppearance();
        setPersistError(error instanceof Error ? error.message : String(error));
    }
}

/** Persists a single field; convenience wrapper over `updateSettings`. */
export function setSetting<K extends keyof SettingsDocument>(
    key: K,
    value: SettingsDocument[K],
): Promise<void> {
    return updateSettings({ [key]: value } as SettingsPatch);
}

/** Resets everything to defaults, persisting the reset. */
export async function resetToDefaults(): Promise<void> {
    const defaults = coerceSettings({});
    try {
        if (isTauriRuntime()) {
            await backendReset();
        } else {
            writeBrowserSettings(defaults);
        }
        setSettingsStore(defaults);
        refreshAppearance();
        setPersistError(null);
    } catch (error) {
        setPersistError(error instanceof Error ? error.message : String(error));
    }
}

let systemWatchStarted = false;

/** Starts tracking OS theme/motion changes. Idempotent. */
export function initSystemPreferenceTracking(): () => void {
    if (systemWatchStarted) return () => { };
    systemWatchStarted = true;
    return watchSystemPreferences(() => {
        if (
            settingsStore.theme === "system" ||
            settingsStore.reducedMotion === "system"
        ) {
            refreshAppearance();
        }
    });
}
