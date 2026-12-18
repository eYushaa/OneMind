/**
 * Workspace picker dialog.
 *
 * Wraps the native folder dialog (the primary path) and also accepts a typed
 * path, because a Windows path with spaces is often easier to paste than to
 * click to. Errors from the backend are surfaced verbatim — the Rust layer
 * already produces specific messages for "does not exist" / "not a directory".
 */

import type { Component } from "solid-js";
import { For, Show, createSignal } from "solid-js";
import { AlertTriangle, Check, FolderOpen, FolderPlus, Trash2, X } from "lucide-solid";
import { open } from "@tauri-apps/plugin-dialog";

import { Button, Chip, IconButton } from "~/ui/primitives";
import { isTauriRuntime } from "~/lib/backend";
import { shortenPath } from "~/lib/util";
import {
    activateWorkspace,
    addWorkspace,
    loadWorkspaces,
    removeWorkspace,
    setPickerOpen,
    workspacesState,
} from "~/stores/workspaces";
import { pushToast } from "~/stores/ui";

export const WorkspacePicker: Component = () => {
    const [manualPath, setManualPath] = createSignal("");
    const [busy, setBusy] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);

    const close = () => {
        setPickerOpen(false);
        setManualPath("");
        setError(null);
    };

    const onBrowse = async () => {
        setError(null);
        if (!isTauriRuntime()) {
            setError(
                "The native folder dialog is only available in the desktop app. Paste a path instead.",
            );
            return;
        }
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                title: "Select a workspace folder",
            });
            if (selected === null) return;
            const path = Array.isArray(selected) ? selected[0] : selected;
            setBusy(true);
            const workspace = await addWorkspace(path);
            if (workspace) {
                pushToast("success", "Workspace added", shortenPath(workspace.rootPath, 60));
                close();
            }
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
        } finally {
            setBusy(false);
        }
    };

    const onAddManual = async () => {
        const path = manualPath().trim();
        if (!path) return;
        setError(null);
        setBusy(true);
        try {
            const workspace = await addWorkspace(path);
            if (workspace) {
                pushToast("success", "Workspace added", shortenPath(workspace.rootPath, 60));
                close();
            }
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            class="om-palette-backdrop"
            onClick={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <div class="om-palette" role="dialog" aria-modal="true" aria-label="Workspaces">
                <div class="om-palette__search">
                    <FolderOpen size={16} stroke-width={1.75} style={{ color: "var(--text-muted)" }} />
                    <span style={{ flex: 1, "font-size": "0.875rem" }}>Workspaces</span>
                    <IconButton label="Close" size="sm" onClick={close}>
                        <X size={14} stroke-width={2} />
                    </IconButton>
                </div>

                <div class="om-palette__list">
                    <div class="om-palette__section type-overline">Registered</div>
                    <For each={workspacesState().items}>
                        {(workspace) => (
                            <div
                                class="om-palette__item"
                                style={{ cursor: "default" }}
                                title={workspace.rootPath}
                            >
                                <span class="om-palette__item-icon">
                                    <FolderOpen size={14} stroke-width={1.75} />
                                </span>
                                <span class="om-palette__item-body">
                                    <span>{workspace.name}</span>
                                    <span class="om-palette__item-detail">
                                        {shortenPath(workspace.rootPath, 52)}
                                        {workspace.pathExists ? "" : " — path missing"}
                                    </span>
                                </span>
                                <Show when={workspace.isActive}>
                                    <Chip tone="accent" icon={<Check size={10} stroke-width={2.5} />}>
                                        active
                                    </Chip>
                                </Show>
                                <Show when={!workspace.isActive}>
                                    <Button
                                        variant="ghost"
                                        onClick={() => void activateWorkspace(workspace.id)}
                                    >
                                        Use
                                    </Button>
                                </Show>
                                <Show when={workspace.kind !== "system"}>
                                    <IconButton
                                        label={`Remove ${workspace.name}`}
                                        size="sm"
                                        onClick={() => void removeWorkspace(workspace.id)}
                                    >
                                        <Trash2 size={13} stroke-width={1.75} />
                                    </IconButton>
                                </Show>
                            </div>
                        )}
                    </For>

                    <Show when={workspacesState().items.length === 0}>
                        <div class="om-menu__empty">No workspaces registered yet.</div>
                    </Show>
                </div>

                <div
                    style={{
                        padding: "var(--space-5) var(--space-6)",
                        "border-top": "1px solid var(--border-subtle)",
                        display: "flex",
                        "flex-direction": "column",
                        gap: "var(--space-4)",
                    }}
                >
                    <div style={{ display: "flex", gap: "var(--space-4)" }}>
                        <input
                            class="om-input"
                            placeholder="Paste a folder path, e.g. C:\Users\me\Projects\My App"
                            aria-label="Workspace path"
                            value={manualPath()}
                            onInput={(event) => setManualPath(event.currentTarget.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") void onAddManual();
                            }}
                        />
                        <Button
                            variant="secondary"
                            icon={<FolderPlus size={14} stroke-width={2} />}
                            disabled={manualPath().trim().length === 0 || busy()}
                            onClick={() => void onAddManual()}
                        >
                            Add
                        </Button>
                    </div>

                    <div style={{ display: "flex", gap: "var(--space-4)", "align-items": "center" }}>
                        <Button
                            variant="primary"
                            icon={<FolderOpen size={14} stroke-width={2} />}
                            disabled={busy()}
                            onClick={() => void onBrowse()}
                        >
                            Browse for folder…
                        </Button>
                        <Button
                            variant="ghost"
                            onClick={() => void loadWorkspaces()}
                            disabled={busy()}
                        >
                            Refresh
                        </Button>
                        <span class="om-composer__spacer" />
                        <Show when={busy()}>
                            <span class="type-caption">Working…</span>
                        </Show>
                    </div>

                    <Show when={error()}>
                        {(message) => (
                            <div class="om-notice om-notice--error">
                                <span class="om-notice__icon">
                                    <AlertTriangle size={13} stroke-width={1.75} />
                                </span>
                                <span>{message()}</span>
                            </div>
                        )}
                    </Show>
                </div>
            </div>
        </div>
    );
};
