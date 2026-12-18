/**
 * Composer menu data: the `/` command catalogue, the `@` mention sources and
 * the empty-state suggestion buttons.
 *
 * Everything here performs a **real, inspectable** action in Phase 1: commands
 * either change UI state, open a panel, or insert text. Nothing pretends to run
 * an agent — the two commands that would (`/agent`, `/plan`) are marked
 * `requiresAgent` and say so when selected.
 */

import type { InspectionTab } from "~/stores/ui";

export interface SlashCommand {
    /** The token typed after `/`, without the slash. */
    id: string;
    title: string;
    detail: string;
    /** Search terms in addition to the id/title. */
    keywords?: string[];
    /** Text inserted into the composer when the command is not an action. */
    insert?: string;
    /** Shell action performed when the command is selected. */
    action?:
    | { kind: "panel"; tab: InspectionTab }
    | { kind: "surface"; surface: "settings" | "about" }
    | { kind: "palette" }
    | { kind: "newConversation" }
    | { kind: "toggleSidebar" }
    | { kind: "togglePanel" };
    /** `true` when the command is listed but cannot run until a later phase. */
    requiresAgent?: boolean;
}

export const SLASH_COMMANDS: SlashCommand[] = [
    { id: "web", title: "Search the web", detail: "OneMind writes a search query and reads the sources.", insert: "/web ", keywords: ["news", "internet", "search"] },
    {
        id: "agent",
        title: "Agent mode",
        detail: "Run the tool loop against the workspace.",
        keywords: ["run", "execute", "tools"],
        requiresAgent: true,
    },
    {
        id: "plan",
        title: "Plan mode",
        detail: "Draft a plan and wait for approval.",
        keywords: ["draft", "steps", "todo"],
        requiresAgent: true,
    },
    {
        id: "ask",
        title: "Ask mode",
        detail: "Read-only questions, no changes.",
        keywords: ["question", "read"],
        insert: "Answer this without changing any files: ",
    },
    {
        id: "files",
        title: "Open Files panel",
        detail: "Browse the active workspace.",
        keywords: ["workspace", "tree", "browse"],
        action: { kind: "panel", tab: "files" },
    },
    {
        id: "changes",
        title: "Open Changes panel",
        detail: "Review file changes and checkpoints.",
        keywords: ["diff", "checkpoint"],
        action: { kind: "panel", tab: "changes" },
    },
    {
        id: "editor",
        title: "Open Editor panel",
        detail: "Edit a file in place.",
        keywords: ["code", "edit"],
        action: { kind: "panel", tab: "editor" },
    },
    {
        id: "terminal",
        title: "Open Terminal panel",
        detail: "Inspect terminal sessions.",
        keywords: ["shell", "command", "console"],
        action: { kind: "panel", tab: "terminal" },
    },
    {
        id: "memory",
        title: "Open Memory panel",
        detail: "See what is indexed for this workspace.",
        keywords: ["index", "recall", "knowledge"],
        action: { kind: "panel", tab: "memory" },
    },
    {
        id: "tasks",
        title: "Open Tasks panel",
        detail: "Show the task plan for this conversation.",
        keywords: ["plan", "todo", "steps"],
        action: { kind: "panel", tab: "tasks" },
    },
    {
        id: "context",
        title: "Open Context panel",
        detail: "Inspect the token budget.",
        keywords: ["tokens", "budget", "window"],
        action: { kind: "panel", tab: "context" },
    },
    {
        id: "environment",
        title: "Open Environment panel",
        detail: "Host, shell and detected toolchains.",
        keywords: ["system", "toolchain", "runtime"],
        action: { kind: "panel", tab: "environment" },
    },
    {
        id: "browser",
        title: "Open Browser panel",
        detail: "Preview a URL beside the conversation.",
        keywords: ["preview", "url", "web"],
        action: { kind: "panel", tab: "browser" },
    },
    {
        id: "new",
        title: "New conversation",
        detail: "Start a fresh chat in this workspace.",
        keywords: ["chat", "create"],
        action: { kind: "newConversation" },
    },
    {
        id: "settings",
        title: "Open Settings",
        detail: "Appearance, behaviour, providers, permissions.",
        keywords: ["preferences", "config", "options"],
        action: { kind: "surface", surface: "settings" },
    },
    {
        id: "sidebar",
        title: "Toggle sidebar",
        detail: "Collapse the sidebar to an icon rail.",
        keywords: ["nav", "collapse"],
        action: { kind: "toggleSidebar" },
    },
    {
        id: "panel",
        title: "Toggle inspection panel",
        detail: "Show or hide the right-hand panel.",
        keywords: ["inspect", "right"],
        action: { kind: "togglePanel" },
    },
    {
        id: "palette",
        title: "Command palette",
        detail: "Jump anywhere with Ctrl+K.",
        keywords: ["search", "jump"],
        action: { kind: "palette" },
    },
    {
        id: "about",
        title: "About OneMind",
        detail: "Version, paths, schema version.",
        keywords: ["version", "build", "info"],
        action: { kind: "surface", surface: "about" },
    },
    {
        id: "agents-md",
        title: "Insert AGENTS.md note",
        detail: "Ask for the project conventions to be followed.",
        keywords: ["conventions", "instructions", "rules"],
        insert: "Follow the conventions in AGENTS.md for this workspace.",
    },
    {
        id: "explain",
        title: "Insert: explain this codebase",
        detail: "Starter prompt that scopes the answer to the workspace.",
        keywords: ["overview", "walkthrough"],
        insert:
            "Explain how this codebase is organised: the main modules, how they depend on each other, and where the entry points are.",
    },
    {
        id: "tests",
        title: "Insert: find untested paths",
        detail: "Starter prompt for test-gap analysis.",
        keywords: ["coverage", "testing"],
        insert:
            "Identify the most important untested paths in this workspace and explain what each test should assert.",
    },
    {
        id: "fix",
        title: "Insert: fix the build",
        detail: "Starter prompt for a failing build.",
        keywords: ["error", "compile", "failure"],
        insert:
            "The build is failing. Find the cause, explain it, and propose the smallest correct fix.",
    },
];

/** Sources for the `@` mention menu. */
export interface MentionSource {
    id: string;
    title: string;
    detail: string;
    /** Text inserted into the composer when chosen. */
    insert: string;
    keywords?: string[];
}

export const MENTION_SOURCES: MentionSource[] = [
    {
        id: "workspace",
        title: "Workspace root",
        detail: "Reference the active workspace folder.",
        insert: "the workspace root",
        keywords: ["folder", "root"],
    },
    {
        id: "agents-md",
        title: "AGENTS.md",
        detail: "Project conventions file at the repository root.",
        insert: "AGENTS.md",
        keywords: ["conventions", "rules"],
    },
    {
        id: "package-json",
        title: "package.json",
        detail: "Frontend scripts and dependencies.",
        insert: "package.json",
        keywords: ["npm", "scripts"],
    },
    {
        id: "cargo-toml",
        title: "src-tauri/Cargo.toml",
        detail: "Rust backend crate manifest.",
        insert: "src-tauri/Cargo.toml",
        keywords: ["rust", "crate"],
    },
    {
        id: "tauri-conf",
        title: "src-tauri/tauri.conf.json",
        detail: "Window, bundle and security configuration.",
        insert: "src-tauri/tauri.conf.json",
        keywords: ["config", "capabilities", "csp"],
    },
    {
        id: "tokens",
        title: "src/styles/tokens.css",
        detail: "Design tokens and scales.",
        insert: "src/styles/tokens.css",
        keywords: ["css", "theme", "tokens"],
    },
    {
        id: "conversation",
        title: "This conversation",
        detail: "Reference the current thread.",
        insert: "this conversation",
        keywords: ["thread", "history"],
    },
    {
        id: "selection",
        title: "Current selection",
        detail: "Reference text selected in the conversation.",
        insert: "the selected text",
        keywords: ["highlight"],
    },
];

/** One-tap starters shown on the empty state (§25 language). */
export interface Suggestion {
    id: string;
    title: string;
    detail: string;
    prompt: string;
    /** Lucide icon name resolved in the component to keep this module data-only. */
    icon:
    | "Search"
    | "FileCode2"
    | "ListChecks"
    | "Bug"
    | "BookOpen"
    | "TerminalSquare";
}

export const SUGGESTIONS: Suggestion[] = [
    {
        id: "explain",
        title: "Explain this codebase",
        detail: "Map the modules, the dependencies and the entry points.",
        prompt:
            "Explain how this codebase is organised: the main modules, how they depend on each other, and where the entry points are.",
        icon: "BookOpen",
    },
    {
        id: "find",
        title: "Find something",
        detail: "Search the workspace for a symbol, string or pattern.",
        prompt:
            "Search the workspace for where the database schema is defined and explain how migrations are applied.",
        icon: "Search",
    },
    {
        id: "plan",
        title: "Plan a change",
        detail: "Turn a goal into reviewable steps before touching files.",
        prompt:
            "Plan the steps to add a new inspection panel tab, including the files to touch and the risks.",
        icon: "ListChecks",
    },
    {
        id: "fix",
        title: "Debug a failure",
        detail: "Work from a real error to a smallest correct fix.",
        prompt:
            "The build is failing. Find the cause, explain it, and propose the smallest correct fix.",
        icon: "Bug",
    },
    {
        id: "tests",
        title: "Review test coverage",
        detail: "Find important paths that nothing asserts on.",
        prompt:
            "Identify the most important untested paths in this workspace and explain what each test should assert.",
        icon: "FileCode2",
    },
    {
        id: "setup",
        title: "Set up a workspace",
        detail: "Get a new project ready to run locally.",
        prompt:
            "I am opening this project for the first time. Tell me exactly which commands to run and what could go wrong on Windows.",
        icon: "TerminalSquare",
    },
];

/** Case-insensitive fuzzy match used by both composer menus. */
export function matchesQuery(
    query: string,
    fields: (string | undefined)[],
): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    const haystack = fields.filter(Boolean).join(" ").toLowerCase();
    if (haystack.includes(needle)) return true;
    // Subsequence match: "tm" matches "terminal".
    let index = 0;
    for (const char of haystack) {
        if (char === needle[index]) index += 1;
        if (index === needle.length) return true;
    }
    return false;
}

export function filterSlashCommands(query: string): SlashCommand[] {
    return SLASH_COMMANDS.filter((command) =>
        matchesQuery(query, [command.id, command.title, command.detail, ...(command.keywords ?? [])]),
    );
}

export function filterMentions(query: string): MentionSource[] {
    return MENTION_SOURCES.filter((source) =>
        matchesQuery(query, [source.id, source.title, source.detail, ...(source.keywords ?? [])]),
    );
}
