/**
 * Keyboard shortcut registry.
 *
 * One source of truth for what the shell binds and what the UI documents, so
 * the palette help and the Settings › Shortcuts table can never drift from the
 * actual handlers registered in [`src/App.tsx`](src/App.tsx:1).
 *
 * `combo` is the match string produced by `comboFrom(event)`; `keys` is the
 * display form used in `<kbd>` chips.
 */

export interface ShortcutDefinition {
    id: string;
    label: string;
    /** Display keys, in order. */
    keys: string[];
    /** Canonical match string: modifier letters then the key, e.g. `mod+k`. */
    combo: string;
    group: "Composer" | "Navigation" | "Layout" | "Conversation";
    /** `true` when the shortcut only applies while the composer has focus. */
    composerOnly?: boolean;
}

export const SHORTCUTS: ShortcutDefinition[] = [
    {
        id: "palette",
        label: "Command palette",
        keys: ["Ctrl", "K"],
        combo: "mod+k",
        group: "Navigation",
    },
    {
        id: "new-conversation",
        label: "New conversation",
        keys: ["Ctrl", "N"],
        combo: "mod+n",
        group: "Conversation",
    },
    {
        id: "search",
        label: "Search conversations",
        keys: ["Ctrl", "P"],
        combo: "mod+p",
        group: "Navigation",
    },
    {
        id: "toggle-sidebar",
        label: "Toggle sidebar",
        keys: ["Ctrl", "B"],
        combo: "mod+b",
        group: "Layout",
    },
    {
        id: "toggle-panel",
        label: "Toggle inspection panel",
        keys: ["Ctrl", "L"],
        combo: "mod+l",
        group: "Layout",
    },
    {
        id: "toggle-terminal-panel",
        label: "Open Terminal panel",
        keys: ["Ctrl", "`"],
        combo: "mod+`",
        group: "Layout",
    },
    {
        id: "settings",
        label: "Open Settings",
        keys: ["Ctrl", ","],
        combo: "mod+,",
        group: "Navigation",
    },
    {
        id: "send",
        label: "Send message",
        keys: ["Enter"],
        combo: "enter",
        group: "Composer",
        composerOnly: true,
    },
    {
        id: "newline",
        label: "Insert newline",
        keys: ["Shift", "Enter"],
        combo: "shift+enter",
        group: "Composer",
        composerOnly: true,
    },
    {
        id: "stop",
        label: "Stop / cancel",
        keys: ["Esc"],
        combo: "escape",
        group: "Composer",
        composerOnly: true,
    },
    {
        id: "mention",
        label: "Mention menu",
        keys: ["@"],
        combo: "@",
        group: "Composer",
        composerOnly: true,
    },
    {
        id: "commands",
        label: "Command menu",
        keys: ["/"],
        combo: "/",
        group: "Composer",
        composerOnly: true,
    },
    {
        id: "close",
        label: "Close overlay",
        keys: ["Esc"],
        combo: "escape",
        group: "Navigation",
    },
];

/** Builds the canonical match string for a keydown event. */
export function comboFrom(event: KeyboardEvent): string {
    const parts: string[] = [];
    // `mod` is Ctrl on Windows/Linux and Cmd on macOS.
    if (event.ctrlKey || event.metaKey) parts.push("mod");
    if (event.shiftKey) parts.push("shift");
    if (event.altKey) parts.push("alt");
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key.toLowerCase();
    parts.push(key);
    return parts.join("+");
}

/** Looks up a shortcut definition by its match string. */
export function shortcutFor(combo: string): ShortcutDefinition | undefined {
    return SHORTCUTS.find((shortcut) => shortcut.combo === combo);
}

/** Display keys for a match string, used by tooltips. */
export function displayKeys(combo: string): string[] {
    const shortcut = shortcutFor(combo);
    if (shortcut) return shortcut.keys;
    return combo.split("+").map((part) => (part === "mod" ? "Ctrl" : part));
}

/** Shortcuts grouped for the Settings table. */
export function shortcutsByGroup(): {
    group: ShortcutDefinition["group"];
    items: ShortcutDefinition[];
}[] {
    const order: ShortcutDefinition["group"][] = [
        "Composer",
        "Conversation",
        "Navigation",
        "Layout",
    ];
    return order
        .map((group) => ({
            group,
            items: SHORTCUTS.filter((shortcut) => shortcut.group === group),
        }))
        .filter((entry) => entry.items.length > 0);
}
