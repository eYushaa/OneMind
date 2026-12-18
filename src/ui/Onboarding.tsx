import { Mark } from "~/ui/Mark";
/**
 * Onboarding (§25) — five steps, fully navigable, persisted on completion.
 *
 * Choices are stored **as their own objects** (`onboarding.appearance`,
 * `onboarding.provider`, `onboarding.workspace`, `onboarding.permissions`,
 * `onboarding.memory`) so the decisions are auditable later, and the relevant
 * live settings are applied at the same time (theme, permission profile,
 * memory flags, default provider selection).
 *
 * The provider step stores configuration only: kind, base URL and model names.
 * It does not ask for, accept or store any credential.
 */

import type { Component } from "solid-js";
import { For, Show, createMemo, createSignal } from "solid-js";
import {
    ArrowLeft,
    ArrowRight,
    Bot,
    Check,
    FolderOpen,
    Palette,
    ShieldCheck,
    Brain,
    Info,
} from "lucide-solid";
import { open } from "@tauri-apps/plugin-dialog";

import { Button, Chip, Notice, Toggle } from "~/ui/primitives";
import { BRANDING, accentDefinition } from "~/lib/branding";
import { isTauriRuntime } from "~/lib/backend";
import { shortenPath } from "~/lib/util";
import { SETTING_KEYS } from "~/shared/settings";
import {
    addWorkspace,
    activateWorkspace,
    loadWorkspaces,
} from "~/stores/workspaces";
import {
    PERMISSION_PROFILE_META,
    settings,
    updateSettings,
    type SettingsDocument,
} from "~/stores/settings";
import { setSurface } from "~/stores/ui";
import type {
    AccentName,
    Density,
    OnboardingAppearanceChoice,
    OnboardingMemoryChoice,
    OnboardingPermissionChoice,
    OnboardingProviderChoice,
    OnboardingWorkspaceChoice,
    ProviderConfiguration,
    ThemeMode,
} from "~/shared/settings";

const STEP_COUNT = 5;

const PROVIDER_PRESETS: {
    kind: string;
    displayName: string;
    baseUrl: string | null;
    models: string[];
    isLocal: boolean;
}[] = [
        {
            kind: "anthropic",
            displayName: "Anthropic",
            baseUrl: "https://api.anthropic.com",
            models: ["claude-sonnet-4-5", "claude-opus-4-1"],
            isLocal: false,
        },
        {
            kind: "openai",
            displayName: "OpenAI",
            baseUrl: "https://api.openai.com/v1",
            models: ["gpt-5", "gpt-5-mini"],
            isLocal: false,
        },
        {
            kind: "nvidia",
            displayName: "NVIDIA NIM",
            baseUrl: "https://integrate.api.nvidia.com/v1",
            models: [],
            isLocal: false,
        },
        {
            kind: "openrouter",
            displayName: "OpenRouter",
            baseUrl: "https://openrouter.ai/api/v1",
            models: [],
            isLocal: false,
        },
        {
            kind: "groq",
            displayName: "Groq",
            baseUrl: "https://api.groq.com/openai/v1",
            models: [],
            isLocal: false,
        },
        {
            kind: "ollama",
            displayName: "Ollama (local)",
            baseUrl: "http://127.0.0.1:11434",
            models: ["llama3.3", "qwen2.5-coder"],
            isLocal: true,
        },
        {
            kind: "openai-compatible",
            displayName: "OpenAI-compatible endpoint",
            baseUrl: null,
            models: [],
            isLocal: false,
        },
    ];

const THEMES: { value: ThemeMode; label: string }[] = [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
    { value: "true-black", label: "True black" },
    { value: "system", label: "System" },
];

const DENSITIES: { value: Density; label: string }[] = [
    { value: "compact", label: "Compact" },
    { value: "comfortable", label: "Comfortable" },
    { value: "spacious", label: "Spacious" },
];

export interface OnboardingProps {
    onComplete: () => void;
}

export const Onboarding: Component<OnboardingProps> = (props) => {
    const [step, setStep] = createSignal(0);

    // Step 1 — appearance
    const [theme, setTheme] = createSignal<ThemeMode>(settings().theme);
    const [accent, setAccent] = createSignal<AccentName>(settings().accent);
    const [density, setDensity] = createSignal<Density>(settings().density);

    // Step 2 — provider
    const [providerKind, setProviderKind] = createSignal<string | null>(null);
    const [customDisplayName, setCustomDisplayName] = createSignal("");
    const [customBaseUrl, setCustomBaseUrl] = createSignal("");
    const [modelsInput, setModelsInput] = createSignal("");

    // Step 3 — workspace
    const [workspacePath, setWorkspacePath] = createSignal("");
    const [workspaceName, setWorkspaceName] = createSignal("");
    const [workspaceError, setWorkspaceError] = createSignal<string | null>(null);

    // Step 4 — permissions
    const [profile, setProfile] =
        createSignal<SettingsDocument["permissionProfile"]>("ask-before-changes");
    const [network, setNetwork] =
        createSignal<SettingsDocument["networkAccess"]>("ask");

    // Step 5 — memory
    const [memoryEnabled, setMemoryEnabled] = createSignal(false);
    const [memoryScope, setMemoryScope] =
        createSignal<SettingsDocument["memoryScope"]>("workspace");

    const selectedPreset = createMemo(() =>
        PROVIDER_PRESETS.find((preset) => preset.kind === providerKind()),
    );

    const canAdvance = createMemo(() => {
        if (step() === 2) return true; // workspace is optional
        return true;
    });

    /* --------------------------------------------------------------- actions */

    const chooseFolder = async () => {
        setWorkspaceError(null);
        if (!isTauriRuntime()) {
            setWorkspaceError(
                "The folder dialog needs the desktop app — type a path instead.",
            );
            return;
        }
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                title: "Choose your first workspace",
            });
            if (selected === null) return;
            const path = Array.isArray(selected) ? selected[0] : selected;
            setWorkspacePath(path);
            if (!workspaceName()) {
                const segments = path.split(/[\\/]/).filter(Boolean);
                setWorkspaceName(segments[segments.length - 1] ?? "Workspace");
            }
        } catch (error) {
            setWorkspaceError(error instanceof Error ? error.message : String(error));
        }
    };

    const finish = async () => {
        // 1. Appearance — applied live and recorded as a decision.
        const appearanceChoice: OnboardingAppearanceChoice = {
            theme: theme(),
            accent: accent(),
            density: density(),
        };
        await updateSettings({
            theme: theme(),
            accent: accent(),
            density: density(),
            onboardingAppearance: appearanceChoice,
        });

        // 2. Provider — configuration shape only, never a credential.
        const preset = selectedPreset();
        const isCustom = providerKind() === "openai-compatible";
        if (providerKind()) {
            const models = isCustom
                ? modelsInput()
                    .split(/[\n,]/)
                    .map((entry) => entry.trim())
                    .filter(Boolean)
                : (preset?.models ?? []);
            const providerChoice: OnboardingProviderChoice = {
                kind: providerKind()!,
                displayName:
                    (isCustom ? customDisplayName().trim() : preset?.displayName) ||
                    providerKind()!,
                baseUrl:
                    (isCustom ? customBaseUrl().trim() : preset?.baseUrl) || null,
                models,
                isDefault: true,
            };
            const configuration: ProviderConfiguration = {
                id: `provider-${providerKind()}-${Date.now().toString(36)}`,
                kind: providerChoice.kind,
                displayName: providerChoice.displayName,
                baseUrl: providerChoice.baseUrl,
                enabled: true,
                isDefault: true,
                models: providerChoice.models,
            };
            await updateSettings({
                providerConfigurations: [configuration],
                defaultProviderId: configuration.id,
                selectedProviderId: configuration.id,
                selectedModelId: providerChoice.models[0] ?? null,
                onboardingProvider: providerChoice,
            });
        }

        // 3. Workspace — actually registered when a path was supplied.
        if (workspacePath().trim()) {
            try {
                const workspace = await addWorkspace(
                    workspacePath().trim(),
                    workspaceName().trim() || undefined,
                );
                if (workspace) {
                    await activateWorkspace(workspace.id);
                }
                const workspaceChoice: OnboardingWorkspaceChoice = {
                    rootPath: workspacePath().trim(),
                    name: workspaceName().trim() || "Workspace",
                };
                await updateSettings({ onboardingWorkspace: workspaceChoice });
                await loadWorkspaces();
            } catch (error) {
                setWorkspaceError(
                    error instanceof Error ? error.message : String(error),
                );
                return; // keep the user on the workspace step with the error visible
            }
        }

        // 4. Permissions.
        const permissionChoice: OnboardingPermissionChoice = {
            profile: profile(),
            networkAccess: network(),
        };
        await updateSettings({
            permissionProfile: profile(),
            networkAccess: network(),
            onboardingPermissions: permissionChoice,
        });

        // 5. Memory — initialisation state only.
        const memoryChoice: OnboardingMemoryChoice = {
            enabled: memoryEnabled(),
            scope: memoryScope(),
        };
        await updateSettings({
            memoryEnabled: memoryEnabled(),
            memoryScope: memoryScope(),
            memoryInitialized: memoryEnabled(),
            onboardingMemory: memoryChoice,
            onboardingCompleted: true,
            onboardingCompletedAt: Date.now(),
        });

        props.onComplete();
        setSurface("conversation");
    };

    const skip = async () => {
        await updateSettings({
            onboardingCompleted: true,
            onboardingCompletedAt: Date.now(),
        });
        props.onComplete();
    };

    /* ----------------------------------------------------------------- render */

    return (
        <div class="om-onboarding">
            <div class="om-onboarding__card">
                <div class="om-onboarding__head">
                    <span class="om-sidebar__mark" aria-hidden="true">
                        <Mark />
                    </span>
                    <span style={{ "font-weight": 600, "font-size": "0.875rem" }}>
                        {BRANDING.name} setup
                    </span>
                    <span class="om-onboarding__steps">
                        <For each={Array.from({ length: STEP_COUNT })}>
                            {(_, index) => (
                                <span
                                    class="om-onboarding__step-dot"
                                    data-state={
                                        index() === step()
                                            ? "active"
                                            : index() < step()
                                                ? "done"
                                                : "pending"
                                    }
                                />
                            )}
                        </For>
                    </span>
                    <span class="om-onboarding__step-count">
                        {step() + 1} / {STEP_COUNT}
                    </span>
                </div>

                <div class="om-onboarding__body">
                    <Show when={step() === 0}>
                        <StepHeading
                            title="Make it yours"
                            lead="Pick how OneMind looks. You can change any of this later in Settings."
                        />
                        <div class="om-onboarding__choices">
                            <For each={THEMES}>
                                {(option) => (
                                    <button
                                        type="button"
                                        class="om-choice"
                                        data-active={theme() === option.value ? "true" : undefined}
                                        onClick={() => setTheme(option.value)}
                                    >
                                        <span class="om-choice__head">
                                            <Palette size={14} stroke-width={1.75} />
                                            {option.label}
                                        </span>
                                    </button>
                                )}
                            </For>
                        </div>

                        <div>
                            <span class="type-overline">Accent</span>
                            <div class="om-accent-row" style={{ "margin-top": "var(--space-4)" }}>
                                <For each={Object.entries(BRANDING.accents)}>
                                    {([key, definition]) => (
                                        <button
                                            type="button"
                                            class="om-accent-swatch"
                                            aria-label={definition.label}
                                            title={definition.label}
                                            data-active={accent() === key ? "true" : undefined}
                                            style={{ background: definition.light }}
                                            onClick={() => setAccent(key as AccentName)}
                                        />
                                    )}
                                </For>
                            </div>
                        </div>

                        <div>
                            <span class="type-overline">Density</span>
                            <div class="om-onboarding__choices" style={{ "margin-top": "var(--space-4)" }}>
                                <For each={DENSITIES}>
                                    {(option) => (
                                        <button
                                            type="button"
                                            class="om-choice"
                                            data-active={density() === option.value ? "true" : undefined}
                                            onClick={() => setDensity(option.value)}
                                        >
                                            <span class="om-choice__head">{option.label}</span>
                                        </button>
                                    )}
                                </For>
                            </div>
                        </div>
                    </Show>

                    <Show when={step() === 1}>
                        <StepHeading
                            title="Choose a provider"
                            lead="Pick a provider to prefill the connection form. You can also skip this step."
                        />
                        <Notice tone="info" icon={<Info size={13} stroke-width={1.75} />}>
                            After setup, open Settings → Providers → Add provider to enter
                            your API key and save the connection. Models will load automatically.
                        </Notice>

                        <div class="om-onboarding__choices">
                            <For each={PROVIDER_PRESETS}>
                                {(preset) => (
                                    <button
                                        type="button"
                                        class="om-choice"
                                        data-active={providerKind() === preset.kind ? "true" : undefined}
                                        onClick={() => setProviderKind(preset.kind)}
                                    >
                                        <span class="om-choice__head">
                                            <Bot size={14} stroke-width={1.75} />
                                            {preset.displayName}
                                        </span>
                                        <span class="om-choice__detail">
                                            {preset.isLocal
                                                ? "Runs on this machine"
                                                : preset.baseUrl ?? "Provide a base URL"}
                                            {preset.models.length > 0
                                                ? ` · ${preset.models.length} starter models`
                                                : ""}
                                        </span>
                                    </button>
                                )}
                            </For>
                        </div>

                        <Show when={providerKind() === "openai-compatible"}>
                            <div style={{ display: "flex", "flex-direction": "column", gap: "var(--space-5)" }}>
                                <label>
                                    <span class="type-label">Display name</span>
                                    <input
                                        class="om-input"
                                        value={customDisplayName()}
                                        placeholder="My endpoint"
                                        onInput={(event) =>
                                            setCustomDisplayName(event.currentTarget.value)
                                        }
                                    />
                                </label>
                                <label>
                                    <span class="type-label">Base URL</span>
                                    <input
                                        class="om-input"
                                        value={customBaseUrl()}
                                        placeholder="https://example.internal/v1"
                                        onInput={(event) =>
                                            setCustomBaseUrl(event.currentTarget.value)
                                        }
                                    />
                                </label>
                                <label>
                                    <span class="type-label">Model names (comma or newline separated)</span>
                                    <input
                                        class="om-input"
                                        value={modelsInput()}
                                        placeholder="my-model-a, my-model-b"
                                        onInput={(event) => setModelsInput(event.currentTarget.value)}
                                    />
                                </label>
                            </div>
                        </Show>

                        <Show when={providerKind() === null}>
                            <span class="type-caption">
                                Selecting “Skip for now” leaves provider configuration empty.
                            </span>
                        </Show>
                    </Show>

                    <Show when={step() === 2}>
                        <StepHeading
                            title="Open a workspace"
                            lead="OneMind works inside a folder you choose. This is optional — you can add folders later from the sidebar."
                        />
                        <div style={{ display: "flex", gap: "var(--space-4)" }}>
                            <Button
                                variant="secondary"
                                icon={<FolderOpen size={14} stroke-width={2} />}
                                onClick={() => void chooseFolder()}
                            >
                                Browse for folder…
                            </Button>
                            <Show when={workspacePath()}>
                                <Chip tone="success" icon={<Check size={10} stroke-width={2.5} />}>
                                    selected
                                </Chip>
                            </Show>
                        </div>

                        <label>
                            <span class="type-label">Folder path</span>
                            <input
                                class="om-input"
                                value={workspacePath()}
                                placeholder="C:\Users\you\Projects\My App"
                                onInput={(event) => setWorkspacePath(event.currentTarget.value)}
                            />
                        </label>

                        <label>
                            <span class="type-label">Display name</span>
                            <input
                                class="om-input"
                                value={workspaceName()}
                                placeholder="My App"
                                onInput={(event) => setWorkspaceName(event.currentTarget.value)}
                            />
                        </label>

                        <Show when={workspacePath()}>
                            <span class="type-caption" title={workspacePath()}>
                                {shortenPath(workspacePath(), 64)}
                            </span>
                        </Show>

                        <Show when={workspaceError()}>
                            {(message) => (
                                <Notice tone="error" icon={<Info size={13} stroke-width={1.75} />}>
                                    {message()}
                                </Notice>
                            )}
                        </Show>
                    </Show>

                    <Show when={step() === 3}>
                        <StepHeading
                            title="Decide how much OneMind may do"
                            lead="This profile governs every tool approval. Start cautious — you can loosen it later."
                        />
                        <For each={Object.entries(PERMISSION_PROFILE_META)}>
                            {([value, meta]) => (
                                <button
                                    type="button"
                                    class="om-choice"
                                    style={{ width: "100%" }}
                                    data-active={
                                        profile() === value ? "true" : undefined
                                    }
                                    onClick={() =>
                                        setProfile(
                                            value as SettingsDocument["permissionProfile"],
                                        )
                                    }
                                >
                                    <span class="om-choice__head">
                                        <ShieldCheck size={14} stroke-width={1.75} />
                                        {meta.label}
                                    </span>
                                    <span class="om-choice__detail">{meta.description}</span>
                                </button>
                            )}
                        </For>

                        <div>
                            <span class="type-overline">Network access</span>
                            <div class="om-onboarding__choices" style={{ "margin-top": "var(--space-4)" }}>
                                <For
                                    each={[
                                        ["allow", "Allow"],
                                        ["ask", "Ask each time"],
                                        ["deny", "Deny"],
                                    ] as [SettingsDocument["networkAccess"], string][]}
                                >
                                    {([value, label]) => (
                                        <button
                                            type="button"
                                            class="om-choice"
                                            data-active={network() === value ? "true" : undefined}
                                            onClick={() => setNetwork(value)}
                                        >
                                            <span class="om-choice__head">{label}</span>
                                        </button>
                                    )}
                                </For>
                            </div>
                        </div>
                    </Show>

                    <Show when={step() === 4}>
                        <StepHeading
                            title="Memory is off unless you turn it on"
                            lead="Memory builds a local, searchable list of workspace file names. File contents are excluded."
                        />
                        <div class="om-settings__card">
                            <Toggle
                                checked={memoryEnabled()}
                                onChange={setMemoryEnabled}
                                label="Enable workspace memory"
                            />
                            <span class="om-settings__field-hint">
                                Nothing is indexed yet. Enabling this records your intent and
                                initialises the subsystem so indexing can start later.
                            </span>
                        </div>

                        <div>
                            <span class="type-overline">Scope</span>
                            <div class="om-onboarding__choices" style={{ "margin-top": "var(--space-4)" }}>
                                <For
                                    each={[
                                        ["workspace", "This workspace"],
                                        ["global", "All workspaces"],
                                        ["off", "Off"],
                                    ] as [SettingsDocument["memoryScope"], string][]}
                                >
                                    {([value, label]) => (
                                        <button
                                            type="button"
                                            class="om-choice"
                                            data-active={memoryScope() === value ? "true" : undefined}
                                            onClick={() => setMemoryScope(value)}
                                        >
                                            <span class="om-choice__head">
                                                <Brain size={14} stroke-width={1.75} />
                                                {label}
                                            </span>
                                        </button>
                                    )}
                                </For>
                            </div>
                        </div>
                    </Show>
                </div>

                <div class="om-onboarding__foot">
                    <Button
                        variant="ghost"
                        icon={<ArrowLeft size={14} stroke-width={2} />}
                        disabled={step() === 0}
                        onClick={() => setStep((value) => Math.max(0, value - 1))}
                    >
                        Back
                    </Button>

                    <span class="om-onboarding__foot-spacer" />

                    <button type="button" class="om-onboarding__skip" onClick={() => void skip()}>
                        Skip for now
                    </button>

                    <Show
                        when={step() < STEP_COUNT - 1}
                        fallback={
                            <Button
                                variant="primary"
                                icon={<Check size={14} stroke-width={2.5} />}
                                onClick={() => void finish()}
                            >
                                Finish setup
                            </Button>
                        }
                    >
                        <Button
                            variant="primary"
                            trailing={<ArrowRight size={14} stroke-width={2} />}
                            disabled={!canAdvance()}
                            onClick={() => setStep((value) => value + 1)}
                        >
                            Continue
                        </Button>
                    </Show>
                </div>
            </div>
        </div>
    );
};

const StepHeading: Component<{ title: string; lead: string }> = (props) => (
    <div class="om-onboarding__title">
        <h2>{props.title}</h2>
        <p class="om-onboarding__lead">{props.lead}</p>
    </div>
);

export { SETTING_KEYS, accentDefinition };
