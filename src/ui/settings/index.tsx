import { Mark } from "~/ui/Mark";
/**
 * Settings window (§24).
 *
 * Left navigation with a searchable section list; each section is a real set of
 * controls. **Appearance is fully functional** (theme, accent, density, font
 * size, motion, sidebar grouping). The remaining sections persist honest
 * toggles and selects whose labels say exactly what the setting will do once
 * its subsystem exists — none of them claim to be active.
 */

import type { Component, JSX } from "solid-js";
import {
    For,
    Match,
    Show,
    Switch,
    createMemo,
    createResource,
    createSignal,
} from "solid-js";
import {
    ArrowLeft,
    Bell,
    Boxes,
    Brain,
    Braces,
    Bug,
    Check,
    Cpu,
    Eye,
    Globe,
    Info,
    Keyboard,
    Layers,
    Palette,
    RotateCcw,
    Shield,
    ShieldCheck,
    Sliders,
    SquareTerminal,
    Wrench,
} from "lucide-solid";

import {
    Button,
    Chip,
    IconButton,
    KeyValueRow,
    Notice,
    SearchInput,
    Segmented,
    Spinner,
    Toggle,
} from "~/ui/primitives";
import { BRANDING, accentDefinition } from "~/lib/branding";
import { getAppInfo, getDiagnostics } from "~/lib/backend";
import { shortcutsByGroup } from "~/lib/shortcuts";
import { formatBytes, shortenPath } from "~/lib/util";
import {
    PERMISSION_PROFILE_META,
    MODE_META,
    settings,
    updateSettings,
    resetToDefaults,
    type SettingsDocument,
} from "~/stores/settings";
import { setSurface, setAboutOpen } from "~/stores/ui";
import type { AccentName, Density, FontSize, ThemeMode } from "~/shared/settings";
import { ModelsSection, ProvidersSection } from "~/ui/settings/providers";

type SectionId =
    | "appearance"
    | "behavior"
    | "layout"
    | "providers"
    | "models"
    | "permissions"
    | "memory"
    | "context"
    | "tools"
    | "editor"
    | "terminal"
    | "browser"
    | "shortcuts"
    | "diagnostics"
    | "advanced"
    | "about";

interface SectionMeta {
    id: SectionId;
    label: string;
    group: string;
    icon: () => JSX.Element;
    keywords: string;
}

const SECTIONS: SectionMeta[] = [
    { id: "appearance", label: "Appearance", group: "Interface", icon: () => <Palette size={14} stroke-width={1.75} />, keywords: "theme dark light accent colour color density font motion sidebar" },
    { id: "behavior", label: "Behaviour", group: "Interface", icon: () => <Sliders size={14} stroke-width={1.75} />, keywords: "send enter title confirm restore stream" },
    { id: "layout", label: "Layout", group: "Interface", icon: () => <Layers size={14} stroke-width={1.75} />, keywords: "sidebar panel status bar width" },
    { id: "providers", label: "Providers", group: "Models", icon: () => <Cpu size={14} stroke-width={1.75} />, keywords: "anthropic openai ollama api endpoint key" },
    { id: "models", label: "Models", group: "Models", icon: () => <Boxes size={14} stroke-width={1.75} />, keywords: "model select context window" },
    { id: "permissions", label: "Permissions", group: "Safety", icon: () => <ShieldCheck size={14} stroke-width={1.75} />, keywords: "approve read write command network trust profile" },
    { id: "memory", label: "Memory", group: "Intelligence", icon: () => <Brain size={14} stroke-width={1.75} />, keywords: "index embeddings recall scope" },
    { id: "context", label: "Context", group: "Intelligence", icon: () => <Boxes size={14} stroke-width={1.75} />, keywords: "tokens budget compact agents.md" },
    { id: "tools", label: "Tools", group: "Intelligence", icon: () => <Wrench size={14} stroke-width={1.75} />, keywords: "tool registry filesystem shell network" },
    { id: "editor", label: "Editor", group: "Workbench", icon: () => <Braces size={14} stroke-width={1.75} />, keywords: "tab size wrap autosave format" },
    { id: "terminal", label: "Terminal", group: "Workbench", icon: () => <SquareTerminal size={14} stroke-width={1.75} />, keywords: "shell scrollback font" },
    { id: "browser", label: "Browser", group: "Workbench", icon: () => <Globe size={14} stroke-width={1.75} />, keywords: "preview url home" },
    { id: "shortcuts", label: "Shortcuts", group: "Reference", icon: () => <Keyboard size={14} stroke-width={1.75} />, keywords: "keyboard keys" },
    { id: "diagnostics", label: "Diagnostics", group: "Reference", icon: () => <Bug size={14} stroke-width={1.75} />, keywords: "database wal schema health logs" },
    { id: "advanced", label: "Advanced", group: "Reference", icon: () => <Shield size={14} stroke-width={1.75} />, keywords: "telemetry experimental log level update" },
    { id: "about", label: "About", group: "Reference", icon: () => <Info size={14} stroke-width={1.75} />, keywords: "version paths build" },
];

export const SettingsWindow: Component = () => {
    const [active, setActive] = createSignal<SectionId>("appearance");
    const [query, setQuery] = createSignal("");

    const filtered = createMemo(() => {
        const needle = query().trim().toLowerCase();
        if (!needle) return SECTIONS;
        return SECTIONS.filter((section) =>
            `${section.label} ${section.group} ${section.keywords}`
                .toLowerCase()
                .includes(needle),
        );
    });

    const grouped = createMemo(() => {
        const order = [
            "Interface",
            "Models",
            "Safety",
            "Intelligence",
            "Workbench",
            "Reference",
        ];
        return order
            .map((group) => ({
                group,
                items: filtered().filter((section) => section.group === group),
            }))
            .filter((entry) => entry.items.length > 0);
    });

    const activeMeta = createMemo(
        () => SECTIONS.find((section) => section.id === active()) ?? SECTIONS[0],
    );

    return (
        <div class="om-settings">
            <nav class="om-settings__nav" aria-label="Settings sections">
                <div class="om-settings__nav-head">
                    <div class="om-settings__nav-title">
                        <IconButton
                            label="Back to conversation"
                            size="sm"
                            onClick={() => setSurface("conversation")}
                        >
                            <ArrowLeft size={14} stroke-width={2} />
                        </IconButton>
                        Settings
                    </div>
                    <SearchInput
                        value={query()}
                        onInput={setQuery}
                        placeholder="Search settings"
                        icon={<Wrench size={13} stroke-width={1.75} />}
                    />
                </div>

                <div class="om-settings__nav-list">
                    <For each={grouped()}>
                        {(entry) => (
                            <>
                                <div class="om-settings__nav-group type-overline">
                                    {entry.group}
                                </div>
                                <For each={entry.items}>
                                    {(section) => (
                                        <button
                                            type="button"
                                            class="om-settings__nav-item"
                                            data-active={active() === section.id ? "true" : undefined}
                                            onClick={() => setActive(section.id)}
                                        >
                                            <span class="om-settings__nav-item-icon">
                                                {section.icon()}
                                            </span>
                                            <span class="om-settings__nav-item-label">
                                                {section.label}
                                            </span>
                                        </button>
                                    )}
                                </For>
                            </>
                        )}
                    </For>

                    <Show when={filtered().length === 0}>
                        <div class="om-sidebar__empty">
                            No settings section matches “{query()}”.
                        </div>
                    </Show>
                </div>
            </nav>

            <section class="om-settings__main">
                <div class="om-settings__main-head">
                    <span style={{ flex: 1, "font-weight": 600, "font-size": "0.875rem" }}>
                        {activeMeta().label}
                    </span>
                    <Chip>{activeMeta().group}</Chip>
                </div>
                <div class="om-settings__content">
                    <Switch>
                        <Match when={active() === "appearance"}>
                            <AppearanceSection />
                        </Match>
                        <Match when={active() === "behavior"}>
                            <BehaviorSection />
                        </Match>
                        <Match when={active() === "layout"}>
                            <LayoutSection />
                        </Match>
                        <Match when={active() === "providers"}>
                            <ProvidersSection />
                        </Match>
                        <Match when={active() === "models"}>
                            <ModelsSection />
                        </Match>
                        <Match when={active() === "permissions"}>
                            <PermissionsSection />
                        </Match>
                        <Match when={active() === "memory"}>
                            <MemorySection />
                        </Match>
                        <Match when={active() === "context"}>
                            <ContextSection />
                        </Match>
                        <Match when={active() === "tools"}>
                            <ToolsSection />
                        </Match>
                        <Match when={active() === "editor"}>
                            <EditorSection />
                        </Match>
                        <Match when={active() === "terminal"}>
                            <TerminalSection />
                        </Match>
                        <Match when={active() === "browser"}>
                            <BrowserSection />
                        </Match>
                        <Match when={active() === "shortcuts"}>
                            <ShortcutsSection />
                        </Match>
                        <Match when={active() === "diagnostics"}>
                            <DiagnosticsSection />
                        </Match>
                        <Match when={active() === "advanced"}>
                            <AdvancedSection />
                        </Match>
                        <Match when={active() === "about"}>
                            <AboutSection />
                        </Match>
                    </Switch>
                </div>
            </section>
        </div>
    );
};

/* -------------------------------------------------- shared field scaffolding */

const Section: Component<{
    title: string;
    description?: string;
    children: JSX.Element;
}> = (props) => (
    <div class="om-settings__section">
        <div class="om-settings__section-head">
            <span class="om-settings__section-title">{props.title}</span>
            <Show when={props.description}>
                <span class="om-settings__section-desc">{props.description}</span>
            </Show>
        </div>
        {props.children}
    </div>
);

const Field: Component<{
    label: string;
    hint?: string;
    wide?: boolean;
    children: JSX.Element;
}> = (props) => (
    <div class="om-settings__field">
        <div class="om-settings__field-body">
            <span class="om-settings__field-label">{props.label}</span>
            <Show when={props.hint}>
                <span class="om-settings__field-hint">{props.hint}</span>
            </Show>
        </div>
        <div
            class={`om-settings__field-control ${props.wide ? "om-settings__field-control--wide" : ""}`}
        >
            {props.children}
        </div>
    </div>
);

/* ------------------------------------------------------------- Appearance */

const THEME_OPTIONS: {
    value: ThemeMode;
    label: string;
    hint: string;
}[] = [
        { value: "light", label: "Light", hint: "Warm paper canvas" },
        { value: "dark", label: "Dark", hint: "Warm ink room" },
        { value: "true-black", label: "True black", hint: "OLED, no warmth" },
        { value: "system", label: "System", hint: "Follows your OS" },
    ];

const AppearanceSection: Component = () => {
    const activeAccents = createMemo(
        () => Object.entries(BRANDING.accents) as [AccentName, ReturnType<typeof accentDefinition>][],
    );

    return (
        <Section
            title="Appearance"
            description="These controls are fully live and persist immediately."
        >
            <div class="om-theme-grid">
                <For each={THEME_OPTIONS}>
                    {(option) => (
                        <button
                            type="button"
                            class="om-theme-card"
                            data-active={settings().theme === option.value ? "true" : undefined}
                            onClick={() => void updateSettings({ theme: option.value })}
                        >
                            <div
                                class="om-theme-card__swatch"
                                style={{
                                    background:
                                        option.value === "light"
                                            ? "#FAF9F6"
                                            : option.value === "true-black"
                                                ? "#000000"
                                                : "#1C1C1B",
                                }}
                            >
                                <span
                                    class="om-theme-card__bar"
                                    style={{ width: "40%", background: "#C66A46" }}
                                />
                                <span
                                    class="om-theme-card__bar"
                                    style={{
                                        width: "65%",
                                        background:
                                            option.value === "light" ? "#E4E2DC" : "#2E2E2C",
                                    }}
                                />
                                <span
                                    class="om-theme-card__bar"
                                    style={{
                                        width: "52%",
                                        background:
                                            option.value === "light" ? "#EDEBE6" : "#3A3A37",
                                    }}
                                />
                            </div>
                            <span style={{ "font-size": "0.8125rem", "font-weight": 500 }}>
                                {option.label}
                            </span>
                            <span class="type-caption">{option.hint}</span>
                            <Show when={settings().theme === option.value}>
                                <Chip tone="accent" icon={<Check size={10} stroke-width={2.5} />}>
                                    selected
                                </Chip>
                            </Show>
                        </button>
                    )}
                </For>
            </div>

            <Field label="Accent" hint="Used for focus rings, selection and active states.">
                <div class="om-accent-row">
                    <For each={activeAccents()}>
                        {([key, definition]) => (
                            <button
                                type="button"
                                class="om-accent-swatch"
                                aria-label={definition.label}
                                title={definition.label}
                                data-active={settings().accent === key ? "true" : undefined}
                                style={{ background: definition.light }}
                                onClick={() =>
                                    void updateSettings({ accent: key, customAccent: null })
                                }
                            />
                        )}
                    </For>

                    <label class="om-settings__field-control" style={{ gap: "var(--space-3)" }}>
                        <input
                            type="color"
                            aria-label="Custom accent colour"
                            value={settings().customAccent ?? "#C66A46"}
                            style={{
                                width: "26px",
                                height: "26px",
                                border: "none",
                                background: "none",
                                padding: 0,
                                cursor: "pointer",
                            }}
                            onChange={(event) =>
                                void updateSettings({
                                    accent: "custom",
                                    customAccent: event.currentTarget.value,
                                })
                            }
                        />
                        <span class="type-caption">Custom</span>
                    </label>
                </div>
            </Field>

            <Field label="Density" hint="Controls row and control heights across the app.">
                <Segmented
                    ariaLabel="Density"
                    value={settings().density}
                    onChange={(value: Density) => void updateSettings({ density: value })}
                    options={[
                        { value: "compact", label: "Compact" },
                        { value: "comfortable", label: "Comfortable" },
                        { value: "spacious", label: "Spacious" },
                    ]}
                />
            </Field>

            <Field label="Font size" hint="Scales the whole interface. Mono text follows.">
                <Segmented
                    ariaLabel="Font size"
                    value={settings().fontSize}
                    onChange={(value: FontSize) => void updateSettings({ fontSize: value })}
                    options={[
                        { value: "small", label: "Small" },
                        { value: "medium", label: "Medium" },
                        { value: "large", label: "Large" },
                    ]}
                />
            </Field>

            <Field
                label="Reduced motion"
                hint="System follows your OS preference. Reduce disables transitions and animations."
            >
                <Segmented
                    ariaLabel="Reduced motion"
                    value={settings().reducedMotion}
                    onChange={(value: SettingsDocument["reducedMotion"]) =>
                        void updateSettings({ reducedMotion: value })
                    }
                    options={[
                        { value: "system", label: "System" },
                        { value: "reduce", label: "Reduce" },
                        { value: "allow", label: "Allow" },
                    ]}
                />
            </Field>

            <Field label="Sidebar grouping" hint="How conversations are grouped in the sidebar.">
                <Segmented
                    ariaLabel="Sidebar grouping"
                    value={settings().sidebarGrouping}
                    onChange={(value: "date" | "workspace") =>
                        void updateSettings({ sidebarGrouping: value })
                    }
                    options={[
                        { value: "date", label: "By date" },
                        { value: "workspace", label: "By workspace" },
                    ]}
                />
            </Field>

            <Field label="Code ligatures" hint="Render ligatures in code and terminal text.">
                <Toggle
                    checked={settings().codeFontLigatures}
                    onChange={(value) => void updateSettings({ codeFontLigatures: value })}
                    label={settings().codeFontLigatures ? "On" : "Off"}
                />
            </Field>

            <Field label="Show line numbers" hint="Show line numbers in the file editor.">
                <Toggle
                    checked={settings().showLineNumbers}
                    onChange={(value) => void updateSettings({ showLineNumbers: value })}
                    label={settings().showLineNumbers ? "On" : "Off"}
                />
            </Field>
        </Section>
    );
};

/* --------------------------------------------------------------- Behaviour */

const BehaviorSection: Component = () => (
    <Section title="Behaviour" description="These settings take effect immediately.">
        <Field label="Enter sends the message" hint="When off, Ctrl+Enter sends.">
            <Toggle
                checked={settings().sendOnEnter}
                onChange={(value) => void updateSettings({ sendOnEnter: value })}
                label={settings().sendOnEnter ? "Enter" : "Ctrl+Enter"}
            />
        </Field>
        <Field
            label="Auto-title conversations"
            hint="The first user message becomes the title when it is still “New chat”."
        >
            <Toggle
                checked={settings().autoTitleConversations}
                onChange={(value) => void updateSettings({ autoTitleConversations: value })}
                label={settings().autoTitleConversations ? "On" : "Off"}
            />
        </Field>
        <Field
            label="Confirm destructive actions"
            hint="Deleting and archiving require a second click. Applies immediately."
        >
            <Toggle
                checked={settings().confirmDestructiveActions}
                onChange={(value) => void updateSettings({ confirmDestructiveActions: value })}
                label={settings().confirmDestructiveActions ? "On" : "Off"}
            />
        </Field>
        <Field
            label="Restore the last conversation"
            hint="Reopen the most recent conversation on launch. Applied by the shell."
        >
            <Toggle
                checked={settings().restoreLastConversation}
                onChange={(value) => void updateSettings({ restoreLastConversation: value })}
                label={settings().restoreLastConversation ? "On" : "Off"}
            />
        </Field>
        <Field
            label="Stream responses"
            hint="Stream assistant text as it arrives. Takes effect once providers are connected."
        >
            <Toggle
                checked={settings().streamResponses}
                onChange={(value) => void updateSettings({ streamResponses: value })}
                label={settings().streamResponses ? "On" : "Off"}
            />
        </Field>
    </Section>
);

/* ------------------------------------------------------------------ Layout */

const LayoutSection: Component = () => (
    <Section title="Layout" description="Window and panel geometry. Applied immediately.">
        <Field label="Sidebar collapsed" hint="Show the sidebar as an icon rail.">
            <Toggle
                checked={settings().sidebarCollapsed}
                onChange={(value) => void updateSettings({ sidebarCollapsed: value })}
                label={settings().sidebarCollapsed ? "Rail" : "Full"}
            />
        </Field>
        <Field label="Inspection panel open" hint="Show the right-hand panel.">
            <Toggle
                checked={settings().inspectionPanelOpen}
                onChange={(value) => void updateSettings({ inspectionPanelOpen: value })}
                label={settings().inspectionPanelOpen ? "Open" : "Closed"}
            />
        </Field>
        <Field
            label="Panel width"
            hint="Drag the panel edge, or set it here. Range 340–720 px."
            wide
        >
            <input
                class="om-input"
                type="range"
                min="340"
                max="720"
                step="10"
                value={settings().inspectionPanelWidth}
                aria-label="Panel width"
                style={{ padding: 0 }}
                onInput={(event) =>
                    void updateSettings({
                        inspectionPanelWidth: Number(event.currentTarget.value),
                    })
                }
            />
            <span class="type-mono">{settings().inspectionPanelWidth}px</span>
        </Field>
        <Field label="Status bar visible" hint="Hide the bottom status bar.">
            <Toggle
                checked={settings().statusBarVisible}
                onChange={(value) => void updateSettings({ statusBarVisible: value })}
                label={settings().statusBarVisible ? "Shown" : "Hidden"}
            />
        </Field>
        <Field
            label="Reset window and panel state"
            hint="Restores sidebar, panel and status bar defaults."
        >
            <Button
                variant="secondary"
                icon={<RotateCcw size={13} stroke-width={2} />}
                onClick={() =>
                    void updateSettings({
                        sidebarCollapsed: false,
                        inspectionPanelOpen: false,
                        inspectionPanelWidth: 420,
                        statusBarVisible: true,
                    })
                }
            >
                Reset layout
            </Button>
        </Field>
    </Section>
);

/* ------------------------------------------------------------- Permissions */

const PermissionsSection: Component = () => (
    <Section
        title="Permissions"
        description="These profiles govern live tool approvals. Conversation-level choices override this default."
    >
        <For each={Object.entries(PERMISSION_PROFILE_META)}>
            {([value, meta]) => (
                <button
                    type="button"
                    class="om-choice"
                    data-active={
                        settings().permissionProfile === value ? "true" : undefined
                    }
                    style={{ width: "100%" }}
                    onClick={() =>
                        void updateSettings({
                            permissionProfile:
                                value as SettingsDocument["permissionProfile"],
                        })
                    }
                >
                    <span class="om-choice__head">
                        <ShieldCheck size={14} stroke-width={1.75} />
                        {meta.label}
                        <Show when={settings().permissionProfile === value}>
                            <Chip tone="accent">active</Chip>
                        </Show>
                    </span>
                    <span class="om-choice__detail">{meta.description}</span>
                </button>
            )}
        </For>

        <div class="om-settings__subgroup">
            <span class="type-overline">Custom overrides</span>
            <Field label="Auto-approve reads" hint="Skip the prompt for read-only tools.">
                <Toggle
                    checked={settings().autoApproveReads}
                    onChange={(value) => void updateSettings({ autoApproveReads: value })}
                />
            </Field>
            <Field
                label="Auto-approve in-workspace writes"
                hint="Allow file edits inside the workspace without prompting."
            >
                <Toggle
                    checked={settings().autoApproveWritesInWorkspace}
                    onChange={(value) =>
                        void updateSettings({ autoApproveWritesInWorkspace: value })
                    }
                />
            </Field>
            <Field label="Auto-approve commands" hint="Run shell commands without prompting.">
                <Toggle
                    checked={settings().autoApproveCommands}
                    onChange={(value) => void updateSettings({ autoApproveCommands: value })}
                />
            </Field>
            <Field label="Web access" hint="Control model-generated searches, reading public web pages and opening previews. Ask shows the exact query or URL before sending. Provider requests and shell commands are separate.">
                <Segmented
                    ariaLabel="Network access"
                    value={settings().networkAccess}
                    onChange={(value: SettingsDocument["networkAccess"]) =>
                        void updateSettings({ networkAccess: value })
                    }
                    options={[
                        { value: "allow", label: "Allow" },
                        { value: "ask", label: "Ask" },
                        { value: "deny", label: "Deny" },
                    ]}
                />
            </Field>
        </div>
    </Section>
);

/* ------------------------------------------------------------------ Memory */

const MemorySection: Component = () => (
    <Section
        title="Memory"
        description="Search workspace file names locally in the Memory panel. File contents are excluded."
    >
        <Field label="Enable memory" hint="Build a searchable list of file paths on this device.">
            <Toggle
                checked={settings().memoryEnabled}
                onChange={(value) => void updateSettings({ memoryEnabled: value })}
                label={settings().memoryEnabled ? "Enabled" : "Disabled"}
            />
        </Field>
        <Field label="Scope" hint="Search the active workspace or all indexed workspaces.">
            <Segmented
                ariaLabel="Memory scope"
                value={settings().memoryScope}
                onChange={(value: SettingsDocument["memoryScope"]) =>
                    void updateSettings({ memoryScope: value })
                }
                options={[
                    { value: "workspace", label: "Workspace" },
                    { value: "global", label: "Global" },
                    { value: "off", label: "Off" },
                ]}
            />
        </Field>
        <Field label="Auto-index on open" hint="Refresh the list when the active workspace changes.">
            <Toggle
                checked={settings().memoryAutoIndex}
                onChange={(value) => void updateSettings({ memoryAutoIndex: value })}
            />
        </Field>
        <Field
            label="Document limit"
            hint="Cap on indexed documents. Prevents an unbounded index."
            wide
        >
            <input
                class="om-input"
                type="number"
                min="100"
                max="100000"
                step="100"
                value={settings().memoryMaxDocuments}
                aria-label="Document limit"
                onChange={(event) =>
                    void updateSettings({
                        memoryMaxDocuments: Number(event.currentTarget.value) || 2000,
                    })
                }
            />
        </Field>
        <KeyValueRow label="Status">
            {settings().memoryEnabled && settings().memoryScope !== "off" ? "Enabled" : "Off"}
        </KeyValueRow>
    </Section>
);

/* ----------------------------------------------------------------- Context */

const ContextSection: Component = () => (
    <Section
        title="Context"
        description="How much of the model window OneMind may fill."
    >
        <Field
            label="Include AGENTS.md"
            hint="Read project conventions from the workspace root and inject them."
        >
            <Toggle
                checked={settings().includeAgentsMd}
                onChange={(value) => void updateSettings({ includeAgentsMd: value })}
            />
        </Field>
        <Field
            label="Auto-compact context"
            hint="Send only the latest 30 messages. The full conversation stays on disk."
        >
            <Toggle
                checked={settings().autoCompactContext}
                onChange={(value) => void updateSettings({ autoCompactContext: value })}
            />
        </Field>
        <Field
            label="Max iterations"
            hint="Upper bound on agent loop iterations per request."
            wide
        >
            <input
                class="om-input"
                type="number"
                min="1"
                max="500"
                value={settings().maxIterations}
                aria-label="Max iterations"
                onChange={(event) =>
                    void updateSettings({
                        maxIterations: Number(event.currentTarget.value) || 25,
                    })
                }
            />
        </Field>
        <Field
            label="Max parallel agents"
            hint="Concurrent agent instances during orchestration."
            wide
        >
            <input
                class="om-input"
                type="number"
                min="1"
                max="16"
                value={settings().maxParallelAgents}
                aria-label="Max parallel agents"
                onChange={(event) =>
                    void updateSettings({
                        maxParallelAgents: Number(event.currentTarget.value) || 2,
                    })
                }
            />
        </Field>
        <Field label="Run token budget" hint="Maximum input plus output tokens per run." wide>
            <input class="om-input" type="number" min="1000" max="10000000" value={settings().maxTokens} aria-label="Run token budget" onChange={(event) => void updateSettings({ maxTokens: Number(event.currentTarget.value) || 200000 })} />
        </Field>
        <Field label="Run time budget" hint="Maximum run duration in seconds." wide>
            <input class="om-input" type="number" min="10" max="86400" value={settings().maxSeconds} aria-label="Run time budget" onChange={(event) => void updateSettings({ maxSeconds: Number(event.currentTarget.value) || 1800 })} />
        </Field>
    </Section>
);

/* ------------------------------------------------------------------- Tools */

const ToolsSection: Component = () => (
    <Section
        title="Tools"
        description="The local agent executes implemented tools with workspace containment and permission gates. The Context tab reads the live registry."
    >
        <Notice tone="info" icon={<Wrench size={13} stroke-width={1.75} />}>
            Read, edit, search, agent and terminal activity appears in the conversation
            from real tool events. Approval decisions can apply once, for this session, or for the workspace.
        </Notice>
        <KeyValueRow label="Execution">enabled for implemented registry tools</KeyValueRow>
        <Field label="Default mode" hint="Mode new conversations start in.">
            <Segmented
                ariaLabel="Default mode"
                value={settings().defaultMode}
                onChange={(value: SettingsDocument["defaultMode"]) =>
                    void updateSettings({ defaultMode: value })
                }
                options={Object.entries(MODE_META).map(([value, meta]) => ({
                    value: value as SettingsDocument["defaultMode"],
                    label: meta.label,
                    title: meta.description,
                }))}
            />
        </Field>
    </Section>
);

/* ------------------------------------------------------------------ Editor */

const EditorSection: Component = () => (
    <Section title="Editor" description="Select a workspace text file from Files to edit it. Saves create checkpoints.">
        <Field label="Tab size" hint="Spaces per indent level.">
            <Segmented
                ariaLabel="Tab size"
                value={String(settings().editorTabSize)}
                onChange={(value) =>
                    void updateSettings({ editorTabSize: Number(value) })
                }
                options={[
                    { value: "2", label: "2" },
                    { value: "4", label: "4" },
                    { value: "8", label: "8" },
                ]}
            />
        </Field>
        <Field label="Word wrap" hint="Wrap long lines instead of scrolling.">
            <Toggle
                checked={settings().editorWordWrap}
                onChange={(value) => void updateSettings({ editorWordWrap: value })}
            />
        </Field>
        <Field label="Auto save" hint="Write edits without an explicit save.">
            <Toggle
                checked={settings().editorAutoSave}
                onChange={(value) => void updateSettings({ editorAutoSave: value })}
            />
        </Field>
        <Field label="Format on save" hint="Format valid JSON files using the selected indentation.">
            <Toggle
                checked={settings().editorFormatOnSave}
                onChange={(value) => void updateSettings({ editorFormatOnSave: value })}
            />
        </Field>
    </Section>
);

/* ---------------------------------------------------------------- Terminal */

const TerminalSection: Component = () => {
    const [profiles] = createResource(
        () => import("~/lib/backend").then((m) => m.getTerminalProfiles()),
    );

    return (
        <Section
            title="Terminal"
            description="Select the shell for agent commands. Output appears in the Terminal panel."
        >
            <Field
                label="Shell"
                hint="Automatic uses Windows PowerShell on Windows. Commands may explicitly select a shell."
                wide
            >
                <Show when={!profiles.error && profiles()} fallback={profiles.error ? <span class="type-caption">{String(profiles.error)}</span> : <Spinner />}>
                    <select
                        class="om-input"
                        aria-label="Terminal shell"
                        value={settings().terminalShell}
                        onChange={(event) =>
                            void updateSettings({ terminalShell: event.currentTarget.value })
                        }
                    >
                        <option value="">Automatic</option>
                        <For each={profiles() ?? []}>
                            {(profile) => (
                                <option value={profile.program} disabled={!profile.available}>
                                    {profile.label}
                                    {profile.available ? "" : " (not found)"}
                                </option>
                            )}
                        </For>
                    </select>
                </Show>
            </Field>
            <Field label="Font size" hint="Terminal text size." wide>
                <input
                    class="om-input"
                    type="number"
                    min="9"
                    max="24"
                    value={settings().terminalFontSize}
                    aria-label="Terminal font size"
                    onChange={(event) =>
                        void updateSettings({
                            terminalFontSize: Number(event.currentTarget.value) || 13,
                        })
                    }
                />
            </Field>
            <Field label="Scrollback" hint="Lines kept in the session buffer." wide>
                <input
                    class="om-input"
                    type="number"
                    min="500"
                    max="100000"
                    step="500"
                    value={settings().terminalScrollback}
                    aria-label="Scrollback"
                    onChange={(event) =>
                        void updateSettings({
                            terminalScrollback: Number(event.currentTarget.value) || 5000,
                        })
                    }
                />
            </Field>
        </Section>
    );
};

/* ----------------------------------------------------------------- Browser */

const BrowserSection: Component = () => (
    <Section title="Browser" description="Use the Browser panel to launch a separate preview window.">
        <Field label="Home URL" hint="Enter an HTTP or HTTPS address." wide>
            <input
                class="om-input"
                type="text"
                value={settings().browserHomeUrl}
                aria-label="Browser home URL"
                onChange={(event) =>
                    void updateSettings({ browserHomeUrl: event.currentTarget.value })
                }
            />
        </Field>
    </Section>
);

/* --------------------------------------------------------------- Shortcuts */

const ShortcutsSection: Component = () => (
    <Section
        title="Keyboard shortcuts"
        description="Read from the same registry the app binds, so this table cannot drift."
    >
        <For each={shortcutsByGroup()}>
            {(entry) => (
                <div class="om-settings__subgroup">
                    <span class="type-overline">{entry.group}</span>
                    <For each={entry.items}>
                        {(shortcut) => (
                            <div class="om-shortcut-row">
                                <span>{shortcut.label}</span>
                                <span class="om-shortcut-row__keys">
                                    <For each={shortcut.keys}>
                                        {(key, index) => (
                                            <>
                                                <Show when={index() > 0}>
                                                    <span class="type-caption">+</span>
                                                </Show>
                                                <kbd>{key}</kbd>
                                            </>
                                        )}
                                    </For>
                                </span>
                            </div>
                        )}
                    </For>
                </div>
            )}
        </For>
    </Section>
);

/* ------------------------------------------------------------- Diagnostics */

const DiagnosticsSection: Component = () => {
    const [info] = createResource(getAppInfo);
    const [diagnostics] = createResource(getDiagnostics);

    return (
        <Section
            title="Diagnostics"
            description="Live values read from the running application and its database."
        >
            <Show when={!diagnostics.error && diagnostics()} fallback={diagnostics.error ? <span class="type-caption">{String(diagnostics.error)}</span> : <Spinner />}>
                {(value) => (
                    <>
                        <div class="om-kv">
                            <KeyValueRow label="Schema version">v{value().schemaVersion}</KeyValueRow>
                            <KeyValueRow label="Database">
                                {shortenPath(value().databasePath, 48)}
                            </KeyValueRow>
                            <KeyValueRow label="Size">
                                {formatBytes(value().databaseSizeBytes)}
                            </KeyValueRow>
                        </div>

                        <div class="om-settings__subgroup">
                            <span class="type-overline">Row counts</span>
                            <For each={value().tableCounts}>
                                {(table) => (
                                    <div class="om-shortcut-row">
                                        <span class="type-mono">{table.table}</span>
                                        <span class="type-mono">{table.count}</span>
                                    </div>
                                )}
                            </For>
                        </div>

                        <Notice tone="warning" icon={<Info size={13} stroke-width={1.75} />}>
                            {value().notes.join(" ")}
                        </Notice>
                    </>
                )}
            </Show>

            <Show when={!info.error && info()} fallback={info.error && <span class="type-caption">{String(info.error)}</span>}>
                {(value) => (
                    <div class="om-kv">
                        <KeyValueRow label="Data directory">{value().dataDir}</KeyValueRow>
                        <KeyValueRow label="Tauri">{value().tauriVersion}</KeyValueRow>
                        <KeyValueRow label="Identifier">{value().identifier}</KeyValueRow>
                    </div>
                )}
            </Show>
        </Section>
    );
};

/* ---------------------------------------------------------------- Advanced */

const AdvancedSection: Component = () => (
    <Section
        title="Advanced"
        description="Settings are stored on this device. Automatic updates and telemetry are not available."
    >
        <Field
            label="Reset all settings"
            hint="Restores every setting in this window to its default and clears stored rows."
        >
            <Button
                variant="danger"
                icon={<RotateCcw size={13} stroke-width={2} />}
                onClick={() => { if (!settings().confirmDestructiveActions || window.confirm("Reset settings and remove agent assignments?")) void resetToDefaults(); }}
            >
                Reset everything
            </Button>
        </Field>
    </Section>
);

/* ------------------------------------------------------------------- About */

const AboutSection: Component = () => {
    const [info] = createResource(getAppInfo);

    return (
        <Section title={`About ${BRANDING.name}`}>
            <div class="om-about">
                <div class="om-about__head">
                    <span class="om-about__mark" aria-hidden="true">
                        <Mark />
                    </span>
                    <div style={{ display: "flex", "flex-direction": "column", gap: "2px" }}>
                        <span class="type-title">{BRANDING.name}</span>
                        <span class="type-caption">{BRANDING.tagline}</span>
                    </div>
                </div>
                <p class="type-caption" style={{ "line-height": "1.6" }}>
                    {BRANDING.description}
                </p>
            </div>

            <Show when={!info.error && info()} fallback={info.error ? <span class="type-caption">{String(info.error)}</span> : <Spinner />}>
                {(value) => (
                    <div class="om-kv">
                        <KeyValueRow label="Version">{value().version}</KeyValueRow>
                        <KeyValueRow label="Identifier">{value().identifier}</KeyValueRow>
                        <KeyValueRow label="Platform">
                            {value().platform} · {value().arch}
                        </KeyValueRow>
                        <KeyValueRow label="Database">{value().databasePath}</KeyValueRow>
                    </div>
                )}
            </Show>

            <Button
                variant="secondary"
                icon={<Info size={13} stroke-width={2} />}
                onClick={() => {
                    setSurface("conversation");
                    setAboutOpen(true);
                }}
            >
                Open the About panel
            </Button>
        </Section>
    );
};

export { Bell, Eye };
