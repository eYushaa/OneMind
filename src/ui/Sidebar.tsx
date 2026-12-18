/**
 * Left sidebar: branding, New chat, workspace switcher, search, grouped
 * conversations and the Settings entry.
 *
 * Collapses to an icon rail driven by the `sidebarCollapsed` setting. Every
 * conversation action operates on the real SQLite store, and destructive ones
 * go through the two-step `useConfirm` helper rather than a modal.
 */

import type { Component } from "solid-js";
import { For, Show, createMemo, createSignal } from "solid-js";
import {
    Archive,
    ArchiveRestore,
    ChevronRight,
    Copy,
    Download,
    FolderOpen,
    Ellipsis,
    MessageSquare,
    Package,
    Pencil,
    Pin,
    PinOff,
    Plus,
    Search,
    Settings2,
    Trash2,
    X,
} from "lucide-solid";

import { Chip, IconButton, Spinner, useConfirm } from "~/ui/primitives";
import { nullsafe } from "~/lib/util";
import { BUCKET_LABELS, groupByBucket, relativeShortTime } from "~/lib/time";
import {
    archiveConversation,
    conversationsState,
    createConversation,
    duplicateConversation,
    exportConversation,
    openConversation,
    removeConversation,
    renameConversation,
    search,
    searchQuery,
    searchResults,
    togglePinned,
    unarchiveConversation,
} from "~/stores/conversations";
import {
    activateWorkspace,
    activeWorkspace,
    setPickerOpen,
    workspacesState,
} from "~/stores/workspaces";
import { pushToast, setSurface } from "~/stores/ui";
import { settings, updateSettings } from "~/stores/settings";
import type { Conversation } from "~/shared/types";

export const Sidebar: Component = () => {
    const [renamingId, setRenamingId] = createSignal<string | null>(null);
    const [renameValue, setRenameValue] = createSignal("");

    const collapsed = createMemo(() => settings().sidebarCollapsed);
    const items = createMemo(() => searchResults() ?? conversationsState().items
        .filter((item) => !item.archived)
        .sort((a, b) => b.updatedAt - a.updatedAt));
    const pinned = createMemo(() => items().filter((c) => c.pinned));
    const unpinned = createMemo(() => items().filter((c) => !c.pinned));
    const groups = createMemo(() => {
        if (settings().sidebarGrouping === "date") return groupByBucket(unpinned(),
            c => c.lastMessageAt ?? c.updatedAt).map(group => ({ label: BUCKET_LABELS[group.bucket], items: group.items }));
        const groups = new Map<string | null, Conversation[]>();
        for (const item of unpinned()) {
            const rows = groups.get(item.workspaceId) ?? [];
            rows.push(item);
            groups.set(item.workspaceId, rows);
        }
        return Array.from(groups, ([id, items]) => ({
            label: workspacesState().items.find(w => w.id === id)?.name ?? "No workspace", items,
        }));
    });
    const archived = createMemo(() =>
        conversationsState().items.filter((c) => c.archived),
    );

    const beginRename = (conversation: Conversation) => {
        setRenamingId(conversation.id);
        setRenameValue(conversation.title);
    };

    const commitRename = async (id: string) => {
        const value = renameValue().trim();
        if (value) await renameConversation(id, value);
        setRenamingId(null);
    };

    const onExport = async (conversation: Conversation) => {
        const path = await exportConversation(conversation.id);
        if (path) pushToast("success", "Conversation exported", path);
    };

    return (
        <aside
            class="om-sidebar"
            data-collapsed={collapsed() ? "true" : "false"}
            aria-label="Navigation"
        >
            <Show
                when={collapsed()}
                fallback={
                    <>
                        <div class="om-sidebar__actions">
                            <button
                                type="button"
                                class="om-nav-row om-sidebar__new"
                                onClick={() => void createConversation()}
                            >
                                <Plus size={14} stroke-width={2} />
                                New chat
                                <span class="om-sidebar__kbd-hint">
                                    <kbd>Ctrl N</kbd>
                                </span>
                            </button>
                            <WorkspaceSwitcher />
                        </div>

                        <div class="om-sidebar__scroll">
                            <div class="om-search">
                                <span class="om-search__icon">
                                    <Search size={13} stroke-width={1.75} />
                                </span>
                                <input
                                    class="om-input"
                                    type="search"
                                    placeholder="Search conversations"
                                    aria-label="Search conversations"
                                    value={searchQuery()}
                                    style={{ height: "var(--control-height-sm)" }}
                                    onInput={(event) => void search(event.currentTarget.value)}
                                />
                                <Show when={searchQuery()}>
                                    <IconButton
                                        label="Clear search"
                                        size="xs"
                                        onClick={() => void search("")}
                                    >
                                        <X size={12} stroke-width={2} />
                                    </IconButton>
                                </Show>
                            </div>

                            <SidebarError />

                            <Show when={pinned().length > 0}>
                                <section class="om-sidebar__section">
                                    <div class="om-sidebar__section-head">
                                        <span class="type-overline">Pinned</span>
                                    </div>
                                    <For each={pinned()}>
                                        {(conversation) => (
                                            <ConversationRow
                                                conversation={conversation}
                                                renaming={renamingId() === conversation.id}
                                                renameValue={renameValue()}
                                                onRenameInput={setRenameValue}
                                                onBeginRename={() => beginRename(conversation)}
                                                onCommitRename={() => void commitRename(conversation.id)}
                                                onExport={() => void onExport(conversation)}
                                            />
                                        )}
                                    </For>
                                </section>
                            </Show>

                            <Show when={searchResults() === null}>
                                <For each={groups()}>
                                    {(group) => (
                                        <section class="om-sidebar__section">
                                            <div class="om-sidebar__group-label type-overline">
                                                {group.label}
                                            </div>
                                            <For each={group.items}>
                                                {(conversation) => (
                                                    <ConversationRow
                                                        conversation={conversation}
                                                        renaming={renamingId() === conversation.id}
                                                        renameValue={renameValue()}
                                                        onRenameInput={setRenameValue}
                                                        onBeginRename={() => beginRename(conversation)}
                                                        onCommitRename={() =>
                                                            void commitRename(conversation.id)
                                                        }
                                                        onExport={() => void onExport(conversation)}
                                                    />
                                                )}
                                            </For>
                                        </section>
                                    )}
                                </For>
                            </Show>

                            <Show when={searchResults() !== null}>
                                <section class="om-sidebar__section">
                                    <div class="om-sidebar__section-head">
                                        <span class="type-overline">Results</span>
                                        <span class="om-nav-row__trailing">
                                            {searchResults()?.length ?? 0}
                                        </span>
                                    </div>
                                    <For each={searchResults() ?? []}>
                                        {(conversation) => (
                                            <ConversationRow
                                                conversation={conversation}
                                                renaming={false}
                                                renameValue=""
                                                onRenameInput={setRenameValue}
                                                onBeginRename={() => beginRename(conversation)}
                                                onCommitRename={() => void commitRename(conversation.id)}
                                                onExport={() => void onExport(conversation)}
                                            />
                                        )}
                                    </For>
                                </section>
                            </Show>

                            <Show when={!searchResults() && archived().length > 0}>
                                <section class="om-sidebar__section">
                                    <div class="om-sidebar__section-head">
                                        <span class="type-overline">Archived</span>
                                        <Chip>{archived().length}</Chip>
                                    </div>
                                    <For each={archived()}>
                                        {(conversation) => (
                                            <div class="om-conv">
                                                <span class="om-conv__icon">
                                                    <Archive size={13} stroke-width={1.75} />
                                                </span>
                                                <span class="om-conv__title">{conversation.title}</span>
                                                <span class="om-conv__actions">
                                                    <IconButton
                                                        label="Restore"
                                                        size="xs"
                                                        onClick={() =>
                                                            void unarchiveConversation(conversation.id)
                                                        }
                                                    >
                                                        <ArchiveRestore size={12} stroke-width={1.75} />
                                                    </IconButton>
                                                </span>
                                            </div>
                                        )}
                                    </For>
                                </section>
                            </Show>

                            <Show when={conversationsState().loading}>
                                <div class="om-sidebar__status">
                                    <Spinner /> Loading conversations…
                                </div>
                            </Show>

                            <Show
                                when={
                                    items().length === 0 &&
                                    !conversationsState().loading &&
                                    searchResults() === null
                                }
                            >
                                <div class="om-sidebar__empty">
                                    No conversations yet. Start one with <strong>New chat</strong> —
                                    it is written to your local SQLite database straight away.
                                </div>
                            </Show>
                        </div>

                        <div class="om-sidebar__footer">
                            <button
                                type="button"
                                class="om-nav-row"
                                onClick={() => setSurface("settings")}
                            >
                                <Settings2 size={14} stroke-width={1.75} />
                                <span class="om-nav-row__label">Settings</span>
                                <span class="om-nav-row__trailing">
                                    <kbd>Ctrl ,</kbd>
                                </span>
                            </button>
                        </div>
                    </>
                }
            >
                {/* Icon rail ---------------------------------------------------- */}
                <div class="om-sidebar__scroll om-sidebar__scroll--rail">
                    <IconButton label="New chat" tooltip onClick={() => void createConversation()}>
                        <Plus size={16} stroke-width={2} />
                    </IconButton>
                    <IconButton
                        label="Search"
                        tooltip
                        onClick={() => {
                            void updateSettings({ sidebarCollapsed: false });
                        }}
                    >
                        <Search size={16} stroke-width={1.75} />
                    </IconButton>
                    <IconButton label="Workspaces" tooltip onClick={() => setPickerOpen(true)}>
                        <FolderOpen size={16} stroke-width={1.75} />
                    </IconButton>
                    <IconButton
                        label="Show sidebar"
                        tooltip
                        onClick={() => void updateSettings({ sidebarCollapsed: false })}
                    >
                        <MessageSquare size={16} stroke-width={1.75} />
                    </IconButton>
                </div>
                <div class="om-sidebar__footer">
                    <IconButton label="Settings" tooltip onClick={() => setSurface("settings")}>
                        <Settings2 size={16} stroke-width={1.75} />
                    </IconButton>
                </div>
            </Show>
        </aside>
    );
};

/* --------------------------------------------------------------- sections */

const SidebarError: Component = () => (
    <Show when={conversationsState().error}>
        {(error) => (
            <div class="om-notice om-notice--error" style={{ "font-size": "0.6875rem" }}>
                {error()}
            </div>
        )}
    </Show>
);

const WorkspaceSwitcher: Component = () => {
    const [expanded, setExpanded] = createSignal(false);
    const active = () => activeWorkspace();

    return (
        <div style={{ position: "relative" }}>
            <button
                type="button"
                class="om-nav-row"
                aria-expanded={expanded()}
                onClick={() => setExpanded((value) => !value)}
            >
                <Package size={14} stroke-width={1.75} />
                <span class="om-nav-row__label">
                    {nullsafe(active()?.name, "No workspace")}
                </span>
                <ChevronRight
                    size={13}
                    stroke-width={2}
                    style={{
                        transform: expanded() ? "rotate(90deg)" : "none",
                        transition: "transform var(--duration-fast) var(--ease-standard)",
                    }}
                />
            </button>

            <Show when={expanded()}>
                <div class="om-dropdown om-dropdown--full">
                    <For each={workspacesState().items}>
                        {(workspace) => (
                            <button
                                type="button"
                                class="om-dropdown__item"
                                onClick={() => {
                                    void activateWorkspace(workspace.id);
                                    setExpanded(false);
                                }}
                            >
                                <FolderOpen size={13} stroke-width={1.75} />
                                <span class="truncate" style={{ flex: 1 }}>
                                    {workspace.name}
                                </span>
                                <Chip>{workspace.conversationCount}</Chip>
                            </button>
                        )}
                    </For>
                    <div class="om-dropdown__sep" />
                    <button
                        type="button"
                        class="om-dropdown__item"
                        onClick={() => {
                            setPickerOpen(true);
                            setExpanded(false);
                        }}
                    >
                        <Plus size={13} stroke-width={2} />
                        Add a folder…
                    </button>
                </div>
            </Show>
        </div>
    );
};

interface ConversationRowProps {
    conversation: Conversation;
    renaming: boolean;
    renameValue: string;
    onRenameInput: (value: string) => void;
    onBeginRename: () => void;
    onCommitRename: () => void;
    onExport: () => void;
}

const ConversationRow: Component<ConversationRowProps> = (props) => {
    let actions!: HTMLDivElement;
    const archiveConfirm = useConfirm();
    const deleteConfirm = useConfirm();
    const isActive = () => conversationsState().activeId === props.conversation.id;
    const timestamp = () =>
        props.conversation.lastMessageAt ?? props.conversation.updatedAt;

    return (
        <div
            class="om-conv"
            data-active={isActive() ? "true" : "false"}
            data-pinned={props.conversation.pinned ? "true" : "false"}
        >


            <Show
                when={props.renaming}
                fallback={
                    <>
                        <button
                            type="button"
                            class="om-conv__title"
                            title={props.conversation.title}
                            onClick={() => void openConversation(props.conversation.id)}
                        >
                            {props.conversation.title}
                        </button>

                        <span class="om-conv__meta">
                            <Show when={props.conversation.pinned}>
                                <Pin size={10} stroke-width={2} />
                            </Show>
                            {relativeShortTime(timestamp())}
                        </span>

                        <button type="button" class="om-icon-btn om-icon-btn--xs om-conv__more"
                            aria-label="Conversation actions" title="Conversation actions"
                            popovertarget={`actions-${props.conversation.id}`}
                            onClick={(event) => {
                                const rect = event.currentTarget.getBoundingClientRect();
                                actions.style.left = `${Math.max(8, rect.right - 184)}px`;
                                actions.style.top = `${rect.bottom + 230 < window.innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - 222)}px`;
                            }}>
                            <Ellipsis size={16} />
                        </button>
                        <div class="om-conv-menu" popover="auto" ref={actions}
                            id={`actions-${props.conversation.id}`}
                            onToggle={() => { archiveConfirm.cancel(); deleteConfirm.cancel(); }}>
                            <button type="button" onClick={() => {
                                actions.hidePopover();
                                void togglePinned(props.conversation.id, !props.conversation.pinned);
                            }}>
                                {props.conversation.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                                {props.conversation.pinned ? "Unpin" : "Pin"}
                            </button>
                            <button type="button" onClick={() => { actions.hidePopover(); props.onBeginRename(); }}>
                                <Pencil size={14} /> Rename
                            </button>
                            <button type="button" onClick={() => { actions.hidePopover(); void duplicateConversation(props.conversation.id); }}>
                                <Copy size={14} /> Duplicate
                            </button>
                            <button type="button" onClick={() => { actions.hidePopover(); props.onExport(); }}>
                                <Download size={14} /> Export as JSON
                            </button>
                            <button type="button" onClick={() => (settings().confirmDestructiveActions ? archiveConfirm.request : (act: () => void) => act())(() => {
                                actions.hidePopover();
                                void archiveConversation(props.conversation.id);
                            })}>
                                <Archive size={14} /> {archiveConfirm.confirming() ? "Confirm archive" : "Archive"}
                            </button>
                            <button type="button" class="om-conv-menu__delete" onClick={() => (settings().confirmDestructiveActions ? deleteConfirm.request : (act: () => void) => act())(() => {
                                actions.hidePopover();
                                void removeConversation(props.conversation.id);
                            })}>
                                <Trash2 size={14} /> {deleteConfirm.confirming() ? "Confirm delete" : "Delete"}
                            </button>
                        </div>
                    </>
                }
            >
                <input
                    class="om-conv__rename-input"
                    value={props.renameValue}
                    autofocus
                    aria-label="Conversation title"
                    onInput={(event) => props.onRenameInput(event.currentTarget.value)}
                    onBlur={props.onCommitRename}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            props.onCommitRename();
                        } else if (event.key === "Escape") {
                            event.preventDefault();
                            props.onRenameInput(props.conversation.title);
                            props.onCommitRename();
                        }
                    }}
                />
            </Show>
        </div>
    );
};
