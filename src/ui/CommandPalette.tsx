/**
 * Ctrl+K command palette.
 *
 * Actions are grouped and keyboard-driven. Each entry does something real:
 * creating a conversation, opening a settings section, switching appearance,
 * opening an inspection tab, or showing the shortcut list. Nothing here starts
 * an agent run.
 */

import type { Component, JSX } from "solid-js";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
} from "solid-js";
import {
    Bot,
    FileText,
    FolderOpen,
    Keyboard,
    Palette,
    PanelLeft,
    PanelRight,
    Plus,
    Search,
    ShieldCheck,
    SquareTerminal,
    Sun,
    Trash2,
} from "lucide-solid";

import { Kbd } from "~/ui/primitives";
import { BRANDING } from "~/lib/branding";
import { matchesQuery } from "~/lib/composer-data";
import { SHORTCUTS } from "~/lib/shortcuts";
import {
    createConversation,
    duplicateConversation,
    conversationsState,
    exportConversation,
    openConversation,
    togglePinned,
} from "~/stores/conversations";
import { setPickerOpen } from "~/stores/workspaces";
import {
    paletteOpen,
    pushToast,
    setPaletteOpen,
    setSurface,
    updateInspectionTab,
    type InspectionTab,
} from "~/stores/ui";
import { resetToDefaults, settings, updateSettings } from "~/stores/settings";
import type { AccentName, ThemeMode } from "~/shared/settings";

interface PaletteAction {
    id: string;
    group: string;
    title: string;
    detail?: string;
    shortcut?: string[];
    icon: () => JSX.Element;
    run: () => void;
}

const INSPECTION_ENTRIES: [InspectionTab, string][] = [
    ["files", "Files"],
    ["changes", "Changes"],
    ["editor", "Editor"],
    ["terminal", "Terminal"],
    ["memory", "Memory"],
    ["tasks", "Tasks"],
    ["context", "Context"],
    ["environment", "Environment"],
    ["browser", "Browser"],
];

export const CommandPalette: Component = () => {
    const [query, setQuery] = createSignal("");
    const [index, setIndex] = createSignal(0);

    const activeId = () => conversationsState().activeId;
    const activeConversation = () =>
        conversationsState().items.find((c) => c.id === activeId());

    const actions = createMemo<PaletteAction[]>(() => {
        const list: PaletteAction[] = [
            {
                id: "new-conversation",
                group: "Conversations",
                title: "New conversation",
                detail: "Create a chat in the active workspace",
                shortcut: ["Ctrl", "N"],
                icon: () => <Plus size={14} stroke-width={2} />,
                run: () => {
                    void createConversation();
                },
            },
            {
                id: "add-workspace",
                group: "Workspaces",
                title: "Add workspace folder",
                detail: "Open the native folder picker",
                icon: () => <FolderOpen size={14} stroke-width={1.75} />,
                run: () => {
                    setPickerOpen(true);
                },
            },
            {
                id: "settings",
                group: "Navigation",
                title: "Open Settings",
                detail: "Appearance, behaviour, providers, permissions",
                shortcut: ["Ctrl", ","],
                icon: () => <ShieldCheck size={14} stroke-width={1.75} />,
                run: () => {
                    setSurface("settings");
                },
            },
            {
                id: "toggle-theme",
                group: "Appearance",
                title: "Toggle light / dark",
                detail: `Currently ${settings().theme}`,
                icon: () => <Sun size={14} stroke-width={1.75} />,
                run: () => {
                    const next: ThemeMode =
                        settings().theme === "light" ? "dark" : "light";
                    void updateSettings({ theme: next });
                },
            },
            {
                id: "cycle-accent",
                group: "Appearance",
                title: "Cycle accent colour",
                detail: `Currently ${BRANDING.accents[settings().accent]?.label ?? settings().accent}`,
                icon: () => <Palette size={14} stroke-width={1.75} />,
                run: () => {
                    const keys = Object.keys(BRANDING.accents) as AccentName[];
                    const current = keys.indexOf(settings().accent);
                    const next = keys[(current + 1) % keys.length];
                    void updateSettings({ accent: next, customAccent: null });
                },
            },
            {
                id: "toggle-sidebar",
                group: "Layout",
                title: "Toggle sidebar",
                shortcut: ["Ctrl", "B"],
                icon: () => <PanelLeft size={14} stroke-width={1.75} />,
                run: () => {
                    void updateSettings({
                        sidebarCollapsed: !settings().sidebarCollapsed,
                    });
                },
            },
            {
                id: "toggle-panel",
                group: "Layout",
                title: "Toggle inspection panel",
                shortcut: ["Ctrl", "L"],
                icon: () => <PanelRight size={14} stroke-width={1.75} />,
                run: () => {
                    void updateSettings({
                        inspectionPanelOpen: !settings().inspectionPanelOpen,
                    });
                },
            },
            {
                id: "shortcuts",
                group: "Help",
                title: "Show keyboard shortcuts",
                icon: () => <Keyboard size={14} stroke-width={1.75} />,
                run: () => {
                    pushToast(
                        "info",
                        "Keyboard shortcuts",
                        SHORTCUTS.map((s) => `${s.keys.join("+")}: ${s.label}`).join(
                            "  ·  ",
                        ),
                    );
                },
            },
            {
                id: "reset-settings",
                group: "Settings",
                title: "Reset all settings to defaults",
                detail: "Appearance, layout, behaviour, providers",
                icon: () => <Trash2 size={14} stroke-width={1.75} />,
                run: () => {
                    void resetToDefaults();
                },
            },
        ];

        // Panel tabs.
        for (const [tab, label] of INSPECTION_ENTRIES) {
            list.push({
                id: `panel-${tab}`,
                group: "Panel",
                title: `Open ${label} panel`,
                icon: () => <SquareTerminal size={14} stroke-width={1.75} />,
                run: () => {
                    updateInspectionTab(tab);
                },
            });
        }

        // Conversation actions only make sense with a selection.
        const current = activeConversation();
        if (current) {
            list.push(
                {
                    id: "pin-conversation",
                    group: "Conversations",
                    title: current.pinned ? "Unpin this conversation" : "Pin this conversation",
                    detail: current.title,
                    icon: () => <FileText size={14} stroke-width={1.75} />,
                    run: () => {
                        void togglePinned(current.id, !current.pinned);
                    },
                },
                {
                    id: "duplicate-conversation",
                    group: "Conversations",
                    title: "Duplicate this conversation",
                    detail: current.title,
                    icon: () => <Plus size={14} stroke-width={2} />,
                    run: () => {
                        void duplicateConversation(current.id);
                    },
                },
                {
                    id: "export-conversation",
                    group: "Conversations",
                    title: "Export this conversation",
                    detail: "Write a JSON file through the native save dialog",
                    icon: () => <FileText size={14} stroke-width={1.75} />,
                    run: () => {
                        void exportConversation(current.id);
                    },
                },
            );
        }

        // Most recent conversations for fast switching.
        for (const conversation of conversationsState().items.slice(0, 6)) {
            list.push({
                id: `open-${conversation.id}`,
                group: "Recent",
                title: conversation.title,
                detail: conversation.pinned ? "Pinned" : "Conversation",
                icon: () => <FileText size={14} stroke-width={1.75} />,
                run: () => {
                    void openConversation(conversation.id);
                },
            });
        }

        return list;
    });

    const filtered = createMemo(() =>
        actions().filter((action) =>
            matchesQuery(query(), [action.title, action.detail, action.group]),
        ),
    );

    createEffect(() => {
        if (!paletteOpen()) return;
        setQuery("");
        setIndex(0);
    });

    const close = () => setPaletteOpen(false);

    const run = (action: PaletteAction) => {
        close();
        action.run();
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
            event.preventDefault();
            close();
            return;
        }
        if (event.key === "ArrowDown") {
            event.preventDefault();
            const list = filtered();
            setIndex((value) => (list.length ? (value + 1) % list.length : 0));
            return;
        }
        if (event.key === "ArrowUp") {
            event.preventDefault();
            const list = filtered();
            setIndex((value) =>
                list.length ? (value - 1 + list.length) % list.length : 0,
            );
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            const action = filtered()[index()];
            if (action) run(action);
        }
    };

    return (
        <Show when={paletteOpen()}>
            <div
                class="om-palette-backdrop"
                onClick={(event) => {
                    if (event.target === event.currentTarget) close();
                }}
            >
                <div
                    class="om-palette"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Command palette"
                >
                    <div class="om-palette__search">
                        <Search
                            size={16}
                            stroke-width={1.75}
                            style={{ color: "var(--text-muted)" }}
                        />
                        <input
                            class="om-palette__input"
                            placeholder="Search commands, panels and settings…"
                            aria-label="Command palette search"
                            autofocus
                            value={query()}
                            onInput={(event) => {
                                setQuery(event.currentTarget.value);
                                setIndex(0);
                            }}
                            onKeyDown={onKeyDown}
                        />
                        <kbd>Esc</kbd>
                    </div>

                    <div class="om-palette__list" role="listbox">
                        <Show
                            when={filtered().length > 0}
                            fallback={<div class="om-menu__empty">No matching commands</div>}
                        >
                            <For each={filtered()}>
                                {(action, actionIndex) => (
                                    <>
                                        <Show
                                            when={
                                                actionIndex() === 0 ||
                                                filtered()[actionIndex() - 1]?.group !== action.group
                                            }
                                        >
                                            <div class="om-palette__section type-overline">
                                                {action.group}
                                            </div>
                                        </Show>
                                        <button
                                            type="button"
                                            role="option"
                                            class="om-palette__item"
                                            aria-selected={index() === actionIndex()}
                                            data-active={
                                                index() === actionIndex() ? "true" : undefined
                                            }
                                            onMouseEnter={() => setIndex(actionIndex())}
                                            onClick={() => run(action)}
                                        >
                                            <span class="om-palette__item-icon">{action.icon()}</span>
                                            <span class="om-palette__item-body">
                                                <span>{action.title}</span>
                                                <Show when={action.detail}>
                                                    <span class="om-palette__item-detail">
                                                        {action.detail}
                                                    </span>
                                                </Show>
                                            </span>
                                            <Show when={action.shortcut}>
                                                {(keys) => (
                                                    <span class="om-palette__shortcut">
                                                        <Kbd keys={keys()} />
                                                    </span>
                                                )}
                                            </Show>
                                        </button>
                                    </>
                                )}
                            </For>
                        </Show>
                    </div>

                    <div class="om-palette__footer">
                        <span>↑↓ navigate</span>
                        <span>Enter run</span>
                        <span>Esc close</span>
                        <span style={{ "margin-left": "auto" }}>
                            {filtered().length} of {actions().length}
                        </span>
                    </div>
                </div>
            </div>
        </Show>
    );
};

export { Bot };
