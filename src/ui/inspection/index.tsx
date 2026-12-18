import { TaskPlanCard } from "~/ui/AgentActivity";
import { openFile, editorFile, editFile, saveFile, editorError, saving, refreshIndex, indexVersion, indexError, previewHome } from "~/stores/workbench";
import { listCheckpoints, memoryFiles } from "~/lib/backend";
import { messageBody } from "~/stores/conversations";
import { selectedModel } from "~/stores/providers";
/**
 * Inspection panel tab contents.
 *
 * Split from the panel chrome so each tab is independently readable. Every tab
 * either shows data that genuinely exists in Phase 1 or states which phase will
 * fill it. No tab renders invented activity.
 */

import type { Component } from "solid-js";
import {
    For,
    Match,
    Show,
    Suspense,
    Switch,
    createEffect,
    createMemo,
    createResource,
    createSignal,
} from "solid-js";
import {
    AlertTriangle,
    ChevronRight,
    FileText,
    FolderOpen,
    HardDrive,
    RefreshCw,
    SquareTerminal,
    Wrench,
} from "lucide-solid";

import {
    Chip,
    IconButton,
    KeyValueRow,
    Meter,
    Placeholder,
    Spinner,
} from "~/ui/primitives";
import {
    getEnvironment,
    getTerminalProfiles,
    listWorkspaceEntries,
} from "~/lib/backend";
import { formatBytes, shortenPath } from "~/lib/util";
import { activeWorkspace } from "~/stores/workspaces";
import { conversationsState } from "~/stores/conversations";
import { settings } from "~/stores/settings";
import { status as agentStatus, tools } from "~/stores/agent";
import { TeamChat } from "./TeamChat";
import type { InspectionTab } from "~/stores/ui";
import type {
    EnvironmentInfo,
    TerminalProfile,
    WorkspaceEntry,
} from "~/shared/types";
import { estimateTokens } from "~/lib/tokens";

/* --------------------------------------------------------------- dispatcher */

export const SettingsPanelTabs: Component<{ tab: InspectionTab }> = (props) => (
    <Switch>
        <Match when={props.tab === "team"}><TeamChat /></Match>
        <Match when={props.tab === "files"}>
            <FilesTab />
        </Match>
        <Match when={props.tab === "changes"}>
            <ChangesTab />
        </Match>
        <Match when={props.tab === "editor"}>
            <EditorTab />
        </Match>
        <Match when={props.tab === "terminal"}>
            <TerminalTab />
        </Match>
        <Match when={props.tab === "memory"}>
            <MemoryTab />
        </Match>
        <Match when={props.tab === "tasks"}>
            <TasksTab />
        </Match>
        <Match when={props.tab === "context"}>
            <ContextTab />
        </Match>
        <Match when={props.tab === "environment"}>
            <EnvironmentTab />
        </Match>
        <Match when={props.tab === "browser"}>
            <BrowserTab />
        </Match>
    </Switch>
);

/* -------------------------------------------------------------------- Files */

const FilesTab: Component = () => {
    const [path, setPath] = createSignal("");
    createEffect(() => { activeWorkspace()?.id; setPath(""); });
    const [includeHidden, setIncludeHidden] = createSignal(false);

    const [entries, { refetch }] = createResource(
        () => ({
            workspaceId: activeWorkspace()?.id,
            path: path(),
            includeHidden: includeHidden(),
        }),
        async (args) => {
            if (!args.workspaceId) return [] as WorkspaceEntry[];
            return listWorkspaceEntries(args);
        },
    );

    const folders = createMemo(() => {
        const value = path();
        if (!value) return [] as string[];
        return value.split(/[\\/]/).filter(Boolean);
    });

    return (
        <div style={{ display: "flex", "flex-direction": "column", gap: "var(--space-5)" }}>
            <Show
                when={activeWorkspace()}
                fallback={
                    <Placeholder
                        icon={<FolderOpen size={22} stroke-width={1.5} />}
                        title="No workspace selected"
                        detail="Add a folder from the sidebar to browse its files here."
                    />
                }
            >
                {(workspace) => (
                    <>
                        <div style={{ display: "flex", "align-items": "center", gap: "var(--space-3)" }}>
                            <IconButton
                                label="Workspace root"
                                size="sm"
                                onClick={() => setPath("")}
                            >
                                <HardDrive size={13} stroke-width={1.75} />
                            </IconButton>
                            <For each={folders()}>
                                {(segment, index) => (
                                    <>
                                        <span style={{ color: "var(--text-muted)" }}>
                                            <ChevronRight size={11} stroke-width={2} />
                                        </span>
                                        <button
                                            type="button"
                                            class="om-btn om-btn--ghost"
                                            style={{ height: "22px", padding: "0 var(--space-3)" }}
                                            onClick={() =>
                                                setPath(folders().slice(0, index() + 1).join("/"))
                                            }
                                        >
                                            {segment}
                                        </button>
                                    </>
                                )}
                            </For>
                            <span class="om-composer__spacer" />
                            <IconButton
                                label={includeHidden() ? "Hide dotfiles" : "Show dotfiles"}
                                size="sm"
                                active={includeHidden()}
                                onClick={() => setIncludeHidden((v) => !v)}
                            >
                                <FileText size={13} stroke-width={1.75} />
                            </IconButton>
                            <IconButton label="Refresh" size="sm" onClick={() => void refetch()}>
                                <RefreshCw size={13} stroke-width={1.75} />
                            </IconButton>
                        </div>

                        <div class="type-caption truncate" title={workspace().rootPath}>
                            {shortenPath(workspace().rootPath, 56)}
                        </div>

                        <Show when={entries.loading}>
                            <div style={{ display: "flex", gap: "var(--space-3)", "align-items": "center" }}>
                                <Spinner /> <span class="type-caption">Reading directory…</span>
                            </div>
                        </Show>

                        <Show when={entries.error}>
                            <div class="om-notice om-notice--error">
                                {(entries.error as Error).message}
                            </div>
                        </Show>

                        <div class="om-tree">
                            <For each={entries.error ? [] : entries() ?? []}>
                                {(entry) => (
                                    <button
                                        type="button"
                                        class="om-tree__row"
                                        title={entry.path}
                                        onClick={() => {
                                            if (entry.isDir) setPath(entry.path); else void openFile(entry.path);
                                        }}
                                        style={{ "padding-left": entry.isDir ? undefined : "var(--space-6)" }}
                                    >
                                        <span class="om-tree__icon">
                                            {entry.isDir ? (
                                                <FolderOpen size={12} stroke-width={1.75} />
                                            ) : (
                                                <FileText size={12} stroke-width={1.75} />
                                            )}
                                        </span>
                                        <span class="om-tree__name">{entry.name}</span>
                                        <Show when={!entry.isDir}>
                                            <span class="om-tree__size">{formatBytes(entry.size)}</span>
                                        </Show>
                                    </button>
                                )}
                            </For>
                            <Show when={!entries.error && (entries() ?? []).length === 0 && !entries.loading}>
                                <div class="om-sidebar__empty">This folder is empty.</div>
                            </Show>
                        </div>
                    </>
                )}
            </Show>
        </div>
    );
};

/* ------------------------------------------------------------------ Changes */

const ChangesTab: Component = () => {
    const [entries] = createResource(() => {
        const run = conversationsState().activeRun;
        return run && { id: run.id, count: conversationsState().timeline.items.length, status: run.status };
    }, ({ id }) => listCheckpoints(id));
    return <div class="om-settings__subgroup"><strong>Run checkpoints</strong>
        <Show when={!entries.error} fallback={String(entries.error)}>
            <For each={entries()} fallback={<span>No checkpoints for this run.</span>}>{entry =>
                <div class="type-caption">{entry.path} · {formatBytes(entry.byteSize)}</div>}
            </For>
        </Show>
    </div>;
};

const EditorTab: Component = () => {
    let gutter: HTMLPreElement | undefined;
    return <div class="om-settings__subgroup">
        <Show when={editorError()}><div role="alert">{editorError()}</div></Show>
        <Show when={editorFile()} fallback={<span>Open a text file from Files.</span>}>{file => <>
            <div class="om-team__head"><span class="truncate">{file().path}{file().dirty ? " •" : ""}</span>
                <button class="om-btn" disabled={!file().dirty || saving()} onClick={() => void saveFile()}>Save</button></div>
            <div class="om-file-editor" style={{"font-variant-ligatures":settings().codeFontLigatures ? "normal" : "none"}}>
                <Show when={settings().showLineNumbers}><pre ref={gutter} aria-hidden="true">{file().text.split("\n").map((_,i) => i+1).join("\n")}</pre></Show>
                <textarea aria-label="File contents" spellcheck={false} wrap={settings().editorWordWrap ? "soft" : "off"}
                    style={{"tab-size":settings().editorTabSize}} value={file().text}
                    onScroll={e => { if (gutter) gutter.scrollTop=e.currentTarget.scrollTop; }}
                    onKeyDown={e => {
                        if (e.ctrlKey && e.key === "s") { e.preventDefault(); void saveFile(); }
                        if (e.key === "Tab" && !e.shiftKey) {
                            e.preventDefault();
                            const el=e.currentTarget;
                            el.setRangeText(" ".repeat(settings().editorTabSize),el.selectionStart,el.selectionEnd,"end");
                            editFile(el.value);
                        }
                    }}
                    onInput={e => editFile(e.currentTarget.value)} />
            </div>
        </>}</Show>
    </div>;
};

const TerminalTab: Component = () => {
    const [profiles] = createResource(getTerminalProfiles);

    return (
        <div style={{ display: "flex", "flex-direction": "column", gap: "var(--space-6)" }}>
            <Suspense fallback={<Spinner />}>
                <Show when={!profiles.error && profiles()} fallback={profiles.error && <span class="type-caption">{String(profiles.error)}</span>}>
                    {(list) => (
                        <div class="om-kv">
                            <For each={list()}>
                                {(profile: TerminalProfile) => (
                                    <KeyValueRow label={profile.label}>
                                        {profile.available ? (
                                            <span style={{ color: "var(--success-text)" }}>
                                                available — {profile.program}
                                            </span>
                                        ) : (
                                            <span style={{ color: "var(--text-muted)" }}>not found</span>
                                        )}
                                    </KeyValueRow>
                                )}
                            </For>
                        </div>
                    )}
                </Show>
            </Suspense>

            <strong>Agent command output</strong>
            <pre class="om-command-output" style={{ "font-size": settings().terminalFontSize+"px", "font-variant-ligatures": settings().codeFontLigatures ? "normal" : "none" }}>{
                conversationsState().timeline.items.filter(item => item.kind === "terminal" && item.output)
                    .map(item => [item.toolName, item.output?.stdout, item.output?.stderr, item.output?.output ?? (item.output?.stdout || item.output?.stderr ? "" : JSON.stringify(item.output,null,2))].filter(Boolean).join("\n"))
                    .join("\n").split("\n").slice(-settings().terminalScrollback).join("\n") || "No commands in this run."
            }</pre>
        </div>
    );
};

/* ------------------------------------------------------------------- Memory */

const MemoryTab: Component = () => {
    const [query,setQuery] = createSignal("");
    const enabled = () => settings().memoryEnabled && settings().memoryScope !== "off" && activeWorkspace()?.id;
    const [results] = createResource(() => Boolean(enabled()) && {id: activeWorkspace()!.id, query: query(), version:indexVersion(), scope:settings().memoryScope},
        ({id,query}) => memoryFiles(id,false,query));
    return <div class="om-settings__subgroup">
        <Show when={enabled()} fallback={<span>Choose a workspace and enable the file index in Settings → Memory.</span>}>
            <button type="button" class="om-btn" onClick={() => void refreshIndex()}>Refresh workspace index</button>
            <input class="om-input" type="search" placeholder="Search indexed file names" value={query()} onInput={e => setQuery(e.currentTarget.value)} />
            <span class="type-caption">{indexError() || (results.error ? String(results.error) : "Up to 100 matching paths")}</span>
            <For each={results.error ? [] : results()}>{path => <div class="type-caption type-select">{path}</div>}</For>
        </Show>
    </div>;
};

const TasksTab: Component = () => (
    <div class="om-settings__subgroup">
        <Show when={conversationsState().plan} fallback={<span>No plan for this conversation.</span>}><TaskPlanCard /></Show>
        <div class="om-settings__subgroup">
            <span class="type-overline">Agent capability</span>
            <KeyValueRow label="Runnable">
                {agentStatus().available ? "yes" : "no"}
            </KeyValueRow>
            <KeyValueRow label="Registered tools">
                {agentStatus().registeredTools}
            </KeyValueRow>
            <KeyValueRow label="Implemented tools">
                {agentStatus().implementedTools}
            </KeyValueRow>
            <div class="type-caption">{agentStatus().reason}</div>
        </div>
    </div>
);

/* ------------------------------------------------------------------ Context */

const ContextTab: Component = () => {
    const [showTools, setShowTools] = createSignal(false);

    const usedTokens = createMemo(() => estimateTokens(conversationsState().messages
        .slice(settings().autoCompactContext ? -30 : 0).map(messageBody).join("\n")));
    const windowTokens = () => selectedModel()?.contextWindow ?? 0;
    return (
        <div class="om-settings__subgroup">
            <Show when={windowTokens()} fallback={<span>Estimated conversation tokens · {usedTokens()} (model window unknown)</span>}>
                <Meter label="Estimated conversation tokens" value={usedTokens().toLocaleString()+" / "+windowTokens().toLocaleString()}
                    utilization={Math.min(1,usedTokens()/windowTokens())} over={usedTokens()>windowTokens()} />
            </Show>
            <span class="type-caption">Excludes system instructions, tool calls and reserved output.</span>
            <div class="om-settings__subgroup">
                <div
                    style={{
                        display: "flex",
                        "align-items": "center",
                        "justify-content": "space-between",
                    }}
                >
                    <span class="type-overline">Tool schemas</span>
                    <button
                        type="button"
                        class="om-btn om-btn--ghost"
                        style={{ height: "22px", padding: "0 var(--space-4)" }}
                        onClick={() => setShowTools((v) => !v)}
                    >
                        {showTools() ? "Hide" : `Show ${tools().length}`}
                    </button>
                </div>
                <Show when={showTools()}>
                    <For each={tools()}>{(tool) => <ToolRow tool={tool} />}</For>
                </Show>
            </div>
        </div>
    );
};

const ToolRow: Component<{ tool: import("~/shared/types").ToolDescriptor }> = (props) => (
    <div class="om-tool-row">
        <span class="om-tool-row__body">
            <span class="om-tool-row__name">{props.tool.name}</span>
            <span class="om-tool-row__desc">{props.tool.description}</span>
        </span>
        <span class="om-tool-row__meta">
            <Chip>{props.tool.category}</Chip>
            <Chip tone={props.tool.risk === "dangerous" ? "error" : props.tool.risk === "read" ? "success" : "warning"}>
                {props.tool.risk}
            </Chip>
            <Show when={!props.tool.implemented}>
                <Chip>later phase</Chip>
            </Show>
        </span>
    </div>
);

/* ------------------------------------------------------------- Environment */

const EnvironmentTab: Component = () => {
    const [info] = createResource(getEnvironment);

    return (
        <Suspense fallback={<Spinner />}>
            <Show when={!info.error && info()} fallback={info.error ? <span class="type-caption">{String(info.error)}</span> : <div class="type-caption">Probing…</div>}>
                {(value: () => EnvironmentInfo) => (
                    <div style={{ display: "flex", "flex-direction": "column", gap: "var(--space-6)" }}>
                        <div class="om-kv">
                            <KeyValueRow label="OS">
                                {value().os} ({value().osVersion})
                            </KeyValueRow>
                            <KeyValueRow label="Architecture">{value().arch}</KeyValueRow>
                            <KeyValueRow label="Hostname">{value().hostname}</KeyValueRow>
                            <KeyValueRow label="User">{value().username ?? "—"}</KeyValueRow>
                            <KeyValueRow label="Shell">{value().shell ?? "not found"}</KeyValueRow>
                            <KeyValueRow label="CPU threads">{value().cpuCount}</KeyValueRow>
                            <KeyValueRow label="Home">{value().homeDir ?? "—"}</KeyValueRow>
                        </div>

                        <div class="om-settings__subgroup">
                            <span class="type-overline">Detected toolchains</span>
                            <For each={value().toolchains}>
                                {(probe) => (
                                    <KeyValueRow label={probe.name}>
                                        {probe.detected ? (
                                            <span style={{ color: "var(--success-text)" }}>
                                                {shortenPath(probe.detectedPath ?? "", 34)}
                                            </span>
                                        ) : (
                                            <span style={{ color: "var(--text-muted)" }}>
                                                not on PATH
                                            </span>
                                        )}
                                    </KeyValueRow>
                                )}
                            </For>
                        </div>
                    </div>
                )}
            </Show>
        </Suspense>
    );
};

/* ------------------------------------------------------------------ Browser */

const BrowserTab: Component = () => {
    const [address,setAddress] = createSignal(settings().browserHomeUrl === "about:blank" ? "" : settings().browserHomeUrl);
    const [error,setError] = createSignal("");
    return <div class="om-settings__subgroup">
        <input class="om-input" type="url" aria-label="Preview URL" placeholder="https://example.org" value={address()} onInput={e => setAddress(e.currentTarget.value)} />
        <span class="type-caption">Use /web in chat to research a topic or paste a link to read.</span>
        <button class="om-btn" disabled={settings().networkAccess === "deny"} onClick={() => {
            setError(""); void previewHome(address().trim()).catch(e => setError(String(e)));
        }}>Open preview</button>
        <span>{settings().networkAccess === "deny" ? "Preview disabled in Permissions." : error()}</span>
    </div>;
};

/* ---------------------------------------------------------------- exports */

export { Wrench, AlertTriangle, SquareTerminal };
