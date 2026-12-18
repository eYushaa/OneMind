/**
 * UI shell store: which surface is open, and the palette/overlay state.
 *
 * Only *shell* concerns live here. Anything that must survive a restart is a
 * setting (`src/stores/settings.ts`); anything that is user content is a
 * conversation (`src/stores/conversations.ts`).
 */

import { createSignal } from "solid-js";

export type ShellSurface = "conversation" | "settings" | "onboarding" | "about";

export type InspectionTab =
    | "team"
    | "files"
    | "changes"
    | "editor"
    | "terminal"
    | "memory"
    | "tasks"
    | "context"
    | "environment"
    | "browser";

export const INSPECTION_TABS: {
    id: InspectionTab;
    label: string;
    title: string;
}[] = [
        { id: "team", label: "Crew", title: "Agent chat" },
        { id: "files", label: "Files", title: "Workspace files" },
        { id: "changes", label: "Changes", title: "File changes and checkpoints" },
        { id: "editor", label: "Editor", title: "File editor" },
        { id: "terminal", label: "Terminal", title: "Terminal sessions" },
        { id: "memory", label: "Memory", title: "Indexed memory" },
        { id: "tasks", label: "Tasks", title: "Task plan" },
        { id: "context", label: "Context", title: "Model context budget" },
        { id: "environment", label: "Environment", title: "Environment and toolchains" },
        { id: "browser", label: "Browser", title: "Preview browser" },
    ];

const [surface, setSurface] = createSignal<ShellSurface>("conversation");
const [paletteOpen, setPaletteOpen] = createSignal(false);
const [aboutOpen, setAboutOpen] = createSignal(false);
const [toasts, setToasts] = createSignal<Toast[]>([]);

export interface Toast {
    id: string;
    level: "info" | "success" | "warning" | "error";
    message: string;
    detail?: string;
}

export {
    surface,
    setSurface,
    paletteOpen,
    setPaletteOpen,
    aboutOpen,
    setAboutOpen,
    toasts,
};

/** Shows a transient message in the bottom-right corner. */
export function pushToast(
    level: Toast["level"],
    message: string,
    detail?: string,
): void {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((current) => [...current, { id, level, message, detail }]);
    const ttl = level === "error" ? 9000 : 4500;
    window.setTimeout(() => dismissToast(id), ttl);
}

export function dismissToast(id: string): void {
    setToasts((current) => current.filter((t) => t.id !== id));
}

// --------------------------------------------------------------- titlebar

const [maximized, setMaximized] = createSignal(false);
export { maximized, setMaximized };

// ------------------------------------------------------------------ menus

/** Which floating composer menu is open, if any. */
export type ComposerMenu = "none" | "at" | "slash";

const [composerMenu, setComposerMenu] = createSignal<ComposerMenu>("none");
const [composerQuery, setComposerQuery] = createSignal("");
export { composerMenu, setComposerMenu, composerQuery, setComposerQuery };

/**
 * A one-shot request to insert text into the composer.
 *
 * The palette and suggestion buttons publish here; the composer subscribes.
 * Using a monotonically increasing token lets the composer distinguish repeat
 * insertions of identical text.
 */
export interface ComposerInsertion {
    token: number;
    text: string;
    /** Submit immediately after inserting (used by suggestion buttons). */
    submit: boolean;
}

const [pendingInsertion, setPendingInsertion] =
    createSignal<ComposerInsertion | null>(null);
let insertionToken = 0;

export { pendingInsertion };

export function requestComposerInsert(text: string, submit = false): void {
    insertionToken += 1;
    setPendingInsertion({ token: insertionToken, text, submit });
}

export function consumeComposerInsertion(): void {
    setPendingInsertion(null);
}

/**
 * Opens the inspection panel on a specific tab.
 *
 * `App.tsx` registers the settings writer at boot, which keeps this module free
 * of an import cycle (App → ui → settings → ui) while still letting `/files`
 * and friends genuinely reveal a surface.
 */
let settingsWriter:
    | ((patch: { inspectionPanelOpen: boolean; inspectionPanelTab: string }) => void)
    | null = null;

export function registerSettingsWriter(
    writer: (patch: {
        inspectionPanelOpen: boolean;
        inspectionPanelTab: string;
    }) => void,
): void {
    settingsWriter = writer;
}

export function updateInspectionTab(tab: InspectionTab): void {
    settingsWriter?.({ inspectionPanelOpen: true, inspectionPanelTab: tab });
}
