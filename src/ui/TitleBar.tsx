import { Mark } from "~/ui/Mark";
/**
 * Custom titlebar for the frameless Tauri window.
 *
 * The drag region is a dedicated element rather than the whole bar, so every
 * button inside is naturally clickable without per-control `no-drag` overrides
 * (the `om-titlebar__controls` class covers the right-hand group).
 *
 * Window actions go through the Tauri window API only when running inside
 * Tauri; in the browser dev mode the buttons are disabled with an explanatory
 * tooltip rather than silently doing nothing.
 */

import type { Component, JSX } from "solid-js";
import { Show, createMemo } from "solid-js";
import { Minus, PanelLeft, PanelRight, Square, X } from "lucide-solid";

import { IconButton } from "~/ui/primitives";
import { BRANDING, windowTitle } from "~/lib/branding";
import { isTauriRuntime } from "~/lib/backend";
import { activeConversation } from "~/stores/conversations";
import { activeWorkspace } from "~/stores/workspaces";
import { maximized, setMaximized } from "~/stores/ui";
import { settings, updateSettings } from "~/stores/settings";

const inTauri = isTauriRuntime();

async function withWindow(
    action: (win: import("@tauri-apps/api/window").Window) => Promise<void>,
): Promise<void> {
    if (!inTauri) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await action(getCurrentWindow());
}

export const TitleBar: Component = () => {
    const conversationTitle = createMemo(() => activeConversation()?.title ?? null);
    const workspaceName = createMemo(() => activeWorkspace()?.name ?? null);

    /** Keeps the native title in step with the active conversation. */
    const syncNativeTitle = () =>
        withWindow(async (win) => {
            await win.setTitle(windowTitle(conversationTitle()));
        });

    const onMinimize = async () => {
        await withWindow(async (win) => {
            await win.minimize();
        });
    };

    const onToggleMaximize = async () => {
        await withWindow(async (win) => {
            await win.toggleMaximize();
            setMaximized(await win.isMaximized());
            await syncNativeTitle();
        });
    };

    const onClose = async () => {
        await withWindow(async (win) => {
            await win.close();
        });
    };

    const context: JSX.Element = (
        <div class="om-titlebar__context">
            <Show when={workspaceName()}>
                {(name) => <span class="om-titlebar__context-item truncate">{name()}</span>}
            </Show>
            <Show when={conversationTitle()}>
                {(title) => (
                    <>
                        <span class="om-titlebar__context-sep" aria-hidden="true">
                            ·
                        </span>
                        <span class="om-titlebar__context-item truncate" style={{ "max-width": "22rem" }}>
                            {title()}
                        </span>
                    </>
                )}
            </Show>
        </div>
    );

    return (
        <header class="om-titlebar">
            <IconButton
                label={settings().sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
                size="sm"
                onClick={() =>
                    void updateSettings({ sidebarCollapsed: !settings().sidebarCollapsed })
                }
            >
                <PanelLeft size={15} stroke-width={1.75} />
            </IconButton>

            {/* Drag region: the only area that moves the window. */}
            <div class="om-titlebar__drag" data-tauri-drag-region onDblClick={() => void onToggleMaximize()}>
                <div class="om-titlebar__brand">
                    <span class="om-titlebar__mark" aria-hidden="true">
                        <Mark />
                    </span>
                    <span class="om-titlebar__title">{BRANDING.name}</span>
                </div>
                {context}
            </div>

            <div class="om-titlebar__controls">
                <IconButton
                    label={settings().inspectionPanelOpen ? "Hide panel" : "Show panel"}
                    size="sm"
                    active={settings().inspectionPanelOpen}
                    onClick={() =>
                        void updateSettings({
                            inspectionPanelOpen: !settings().inspectionPanelOpen,
                        })
                    }
                >
                    <PanelRight size={15} stroke-width={1.75} />
                </IconButton>

                <span class="om-sep--vertical" aria-hidden="true" />

                <button
                    type="button"
                    class="om-titlebar__button"
                    aria-label="Minimize"
                    title={inTauri ? "Minimize" : "Available in the desktop app"}
                    disabled={!inTauri}
                    onClick={() => void onMinimize()}
                >
                    <Minus size={14} stroke-width={1.75} />
                </button>
                <button
                    type="button"
                    class="om-titlebar__button"
                    aria-label={maximized() ? "Restore" : "Maximize"}
                    title={inTauri ? (maximized() ? "Restore" : "Maximize") : "Available in the desktop app"}
                    disabled={!inTauri}
                    onClick={() => void onToggleMaximize()}
                >
                    <Square size={maximized() ? 10 : 11} stroke-width={1.75} />
                </button>
                <button
                    type="button"
                    class="om-titlebar__button om-titlebar__button--close"
                    aria-label="Close"
                    title={inTauri ? "Close" : "Available in the desktop app"}
                    disabled={!inTauri}
                    onClick={() => void onClose()}
                >
                    <X size={15} stroke-width={1.75} />
                </button>
            </div>
        </header>
    );
};
