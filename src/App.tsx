import { activeWorkspace } from "~/stores/workspaces";
import { refreshIndex } from "~/stores/workbench";
/**
 * Application shell.
 *
 * Owns the layout grid (titlebar / body / status bar), the global keyboard
 * shortcut handler and the boot sequence: settings first (so the theme is
 * correct on the first paint), then workspaces, conversations and capability
 * state. Nothing that depends on settings renders until they have loaded.
 */

import type { Component } from "solid-js";
import {
    Show,
    Suspense,
    createEffect,
    createMemo,
    createSignal,
    lazy,
    onCleanup,
    onMount,
} from "solid-js";

import { TitleBar } from "~/ui/TitleBar";
import { Sidebar } from "~/ui/Sidebar";
import { ConversationView } from "~/ui/ConversationView";
import { InspectionPanel } from "~/ui/InspectionPanel";
import { StatusBar } from "~/ui/StatusBar";
import { Toasts } from "~/ui/Toasts";
import { CommandPalette } from "~/ui/CommandPalette";
import { AboutDialog } from "~/ui/AboutDialog";
import { Notice, Spinner } from "~/ui/primitives";
import { windowTitle } from "~/lib/branding";
import { comboFrom } from "~/lib/shortcuts";
import { AlertTriangle } from "lucide-solid";
import { conversationsState, createConversation, loadConversations, openConversation } from "~/stores/conversations";
import { loadWorkspaces, pickerOpen } from "~/stores/workspaces";
import { loadAgentStatus } from "~/stores/agent";
import { loadProviders } from "~/stores/providers";
import {
    initSystemPreferenceTracking,
    loadSettings,
    settings,
    settingsLoaded,
    updateSettings,
} from "~/stores/settings";
import {
    aboutOpen,
    paletteOpen,
    registerSettingsWriter,
    setAboutOpen,
    setPaletteOpen,
    setSurface,
    surface,
} from "~/stores/ui";

const SettingsWindow = lazy(() =>
    import("~/ui/settings").then((module) => ({ default: module.SettingsWindow })),
);
const Onboarding = lazy(() =>
    import("~/ui/Onboarding").then((module) => ({ default: module.Onboarding })),
);
const WorkspacePicker = lazy(() =>
    import("~/ui/WorkspacePicker").then((module) => ({
        default: module.WorkspacePicker,
    })),
);

export const App: Component = () => {
    const [showOnboarding, setShowOnboarding] = createSignal(false);
    const [bootError, setBootError] = createSignal<string | null>(null);

    /* ------------------------------------------------------------------ boot */

    onMount(async () => {
        try {
            await loadSettings();
        } catch (error) {
            setBootError(error instanceof Error ? error.message : String(error));
        }
        initSystemPreferenceTracking();

        // Let `ui` open inspection tabs without importing the settings store.
        registerSettingsWriter((patch) => void updateSettings(patch));

        // Each of these can fail independently (e.g. in browser dev mode) without
        // stopping the shell from rendering.
        await Promise.allSettled([
            loadWorkspaces(),
            loadConversations(true),
            loadProviders().then(loadAgentStatus),
        ]);

        if (!settings().onboardingCompleted) {
            setShowOnboarding(true);
            return;
        }

        if (settings().restoreLastConversation) {
            const mostRecent = conversationsState().items
                .filter((item) => !item.archived)
                .sort((a, b) => b.updatedAt - a.updatedAt)[0];
            if (mostRecent) await openConversation(mostRecent.id);
        }
    });

    /* ------------------------------------------------------- global shortcuts */

    createEffect(() => {
        if (!activeWorkspace()?.id || !settings().memoryEnabled || !settings().memoryAutoIndex || settings().memoryScope === "off") return;
        settings().memoryMaxDocuments;
        const timer = setTimeout(() => void refreshIndex(), 350);
        onCleanup(() => clearTimeout(timer));
    });
    onMount(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            // Escape closes overlays before it can reach the composer.
            if (event.key === "Escape") {
                if (paletteOpen()) {
                    event.preventDefault();
                    setPaletteOpen(false);
                    return;
                }
                if (aboutOpen()) {
                    event.preventDefault();
                    setAboutOpen(false);
                    return;
                }
            }

            const combo = comboFrom(event);
            const target = event.target as HTMLElement | null;
            const inEditable =
                target?.tagName === "INPUT" ||
                target?.tagName === "TEXTAREA" ||
                target?.isContentEditable === true;

            // Modifier shortcuts must not fire twice, so preventDefault is explicit
            // per branch and the handler returns immediately.
            switch (combo) {
                case "mod+k":
                    if (inEditable) return; // the composer owns Ctrl+K while focused
                    event.preventDefault();
                    setPaletteOpen(!paletteOpen());
                    return;
                case "mod+,":
                    event.preventDefault();
                    setSurface(surface() === "settings" ? "conversation" : "settings");
                    return;
                case "mod+n":
                    if (inEditable) return;
                    event.preventDefault();
                    void createConversation();
                    return;
                case "mod+b":
                    if (inEditable) return;
                    event.preventDefault();
                    void updateSettings({
                        sidebarCollapsed: !settings().sidebarCollapsed,
                    });
                    return;
                case "mod+l":
                    if (inEditable) return;
                    event.preventDefault();
                    void updateSettings({
                        inspectionPanelOpen: !settings().inspectionPanelOpen,
                    });
                    return;
                case "mod+`":
                    if (inEditable) return;
                    event.preventDefault();
                    void updateSettings({
                        inspectionPanelOpen: true,
                        inspectionPanelTab: "terminal",
                    });
                    return;
                case "mod+p":
                    if (inEditable) return;
                    event.preventDefault();
                    {
                        // The sidebar search field is the only search surface in Phase 1.
                        const search = document.querySelector<HTMLInputElement>(
                            '.om-sidebar input[type="search"]',
                        );
                        if (search) {
                            search.focus();
                            search.select();
                        } else {
                            setPaletteOpen(true);
                        }
                    }
                    return;
                default:
                    return;
            }
        };

        window.addEventListener("keydown", onKeyDown, { capture: true });
        onCleanup(() =>
            window.removeEventListener("keydown", onKeyDown, { capture: true }),
        );
    });

    /* --------------------------------------------------- native window title */

    createEffect(() => {
        const active = conversationsState().items.find(
            (candidate) => candidate.id === conversationsState().activeId,
        );
        document.title = windowTitle(active?.title ?? null);
    });

    /* ---------------------------------------------------------------- render */

    const sidebarState = createMemo(() =>
        settings().sidebarCollapsed ? "collapsed" : "expanded",
    );

    return (
        <div class="om-app">
            <TitleBar />

            <div class="om-body" data-sidebar={sidebarState()}>
                <Sidebar />

                <main class="om-main" style={{ position: "relative" }}>
                    <Show
                        when={settingsLoaded()}
                        fallback={
                            <div
                                style={{
                                    display: "grid",
                                    "place-items": "center",
                                    height: "100%",
                                    color: "var(--text-muted)",
                                }}
                            >
                                <Spinner />
                            </div>
                        }
                    >
                        <Show when={surface() === "conversation"}>
                            <ConversationView />
                        </Show>

                        <Show when={surface() === "settings"}>
                            <Suspense fallback={<Spinner />}>
                                <SettingsWindow />
                            </Suspense>
                        </Show>
                    </Show>

                    <Show when={bootError()}>
                        {(message) => (
                            <div
                                style={{
                                    position: "absolute",
                                    bottom: "var(--space-6)",
                                    left: "var(--space-6)",
                                    right: "var(--space-6)",
                                }}
                            >
                                <Notice
                                    tone="error"
                                    icon={<AlertTriangle size={13} stroke-width={1.75} />}
                                >
                                    Settings could not be loaded, so defaults are in use: {message()}
                                </Notice>
                            </div>
                        )}
                    </Show>
                </main>

                <Show when={settings().inspectionPanelOpen}>
                    <InspectionPanel />
                </Show>
            </div>

            <Show when={settings().statusBarVisible}>
                <StatusBar />
            </Show>

            {/* Overlays -------------------------------------------------------- */}
            <CommandPalette />
            <AboutDialog />
            <Toasts />

            <Show when={pickerOpen()}>
                <Suspense fallback={null}>
                    <WorkspacePicker />
                </Suspense>
            </Show>

            <Show when={showOnboarding()}>
                <Suspense fallback={null}>
                    <Onboarding onComplete={() => setShowOnboarding(false)} />
                </Suspense>
            </Show>
        </div>
    );
};
