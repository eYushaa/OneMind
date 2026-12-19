import { AgentRoster } from "./AgentRoster";
import { ProviderMark } from "./ProviderMark";
/**
 * Message composer with live model/mode/permission selection, native file
 * references, keyboard-accessible menus, real agent runs, queueing and
 * cancellation. Provider failures remain typed errors; no reply is fabricated.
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
    AtSign,
    Bot,
    ChevronDown,
    FilePlus2,
    Gauge,
    Info,
    Paperclip,
    ArrowUp,
    Shield,
    Slash,
    Square,
    X,
} from "lucide-solid";

import { IconButton, Notice } from "~/ui/primitives";
import {
    filterMentions,
    filterSlashCommands,
    type MentionSource,
    type SlashCommand,
} from "~/lib/composer-data";
import { isTauriRuntime, pickFiles } from "~/lib/backend";
import { shortenPath } from "~/lib/util";
import {
    cancelActiveRun,
    conversationsState,
    createConversation,
    runIsActive,
    pendingQuestion,
    sendPrompt,
    setConversationField,
} from "~/stores/conversations";
import { enabledModels, providersState, selectedModel, selectedProvider, selectModel } from "~/stores/providers";
import {
    MODE_META,
    PERMISSION_PROFILE_META,
    settings,
    updateSettings,
    type SettingsDocument,
} from "~/stores/settings";
import {
    consumeComposerInsertion,
    pendingInsertion,
    setPaletteOpen,
    setSurface,
    updateInspectionTab,
} from "~/stores/ui";

export interface ComposerProps {
    /** `empty` centres the composer inside the empty state; `thread` docks it. */
    variant?: "empty" | "thread";
}

export const Composer: Component<ComposerProps> = (props) => {
    const [text, setText] = createSignal("");
    const [submitting, setSubmitting] = createSignal(false);
    const [attachments, setAttachments] = createSignal<string[]>([]);
    const [menuOpen, setMenuOpen] = createSignal<"none" | "at" | "slash">("none");
    const [menuQuery, setMenuQuery] = createSignal("");
    const [menuIndex, setMenuIndex] = createSignal(0);
    const [notice, setNotice] = createSignal<string | null>(null);

    let textareaRef: HTMLTextAreaElement | undefined;

    const activeConversation = createMemo(() =>
        conversationsState().items.find(
            (c) => c.id === conversationsState().activeId,
        ),
    );
    const mode = () => activeConversation()?.mode ?? settings().defaultMode;
    const permissionProfile = () =>
        activeConversation()?.permissionProfile ?? settings().permissionProfile;

    const fetching = () => Object.values(providersState().discovery).some((item) => item.loading);
    const modelPlaceholder = () => enabledModels().length ? "Choose a model" : fetching() ? "Loading models…" : "No model selected";
    let teamDialog!: HTMLDialogElement;
    const lead = createMemo(() => {
        const roles = settings().roleAssignments;
        const override = mode() === "plan" ? roles.planning : mode() === "review" ? roles.review : null;
        return enabledModels().find(m => m.id === (override ?? roles.main)) ?? selectedModel();
    });
    const leadProvider = () => providersState().items.find(p => p.id === lead()?.providerId);
    const teamLabel = createMemo(() => {
        const model = lead();
        if (!model) return "";
        const models = new Map(enabledModels().map(m => [m.id, m.providerId]));
        const count = settings().team.filter(a =>
            a.enabled && a.id && models.get(a.modelId) === a.providerId &&
            (a.orchestratorModelId ? a.orchestratorModelId === model.id : a.providerId === model.providerId)
        ).length;
        return count === 1 ? "1 agent" : count + " agents";
    });
    const modelTitle = () => {
        const model = selectedModel();
        if (!model) return modelPlaceholder();
        return [
            selectedProvider()?.displayName, model.displayName, teamLabel() + " available",
            model.modelKey !== model.displayName && model.modelKey,
            model.contextWindow && `${model.contextWindow.toLocaleString()} context`,
            model.supportsTools && "Tools", model.supportsVision && "Vision", model.isLocal && "Local",
        ].filter(Boolean).join(" · ");
    };

    const slashCommands = createMemo(() => filterSlashCommands(menuQuery()));
    const mentions = createMemo(() => filterMentions(menuQuery()));
    const menuItems = createMemo(() =>
        menuOpen() === "slash" ? slashCommands() : mentions(),
    );

    /* ------------------------------------------------------- auto-expansion */

    const resize = () => {
        const element = textareaRef;
        if (!element) return;
        element.style.height = "auto";
        element.style.height = `${Math.min(element.scrollHeight, 262)}px`;
    };

    createEffect(() => {
        text();
        resize();
    });

    /* -------------------------------------------------- external insertions */

    createEffect(() => {
        const insertion = pendingInsertion();
        if (!insertion) return;
        setText((current) =>
            current.length > 0 ? `${current}${insertion.text}` : insertion.text,
        );
        consumeComposerInsertion();
        queueMicrotask(() => {
            textareaRef?.focus();
            if (insertion.submit) void submit();
        });
    });

    /* ------------------------------------------------------------ menu logic */

    const syncMenuFromText = (value: string, caret: number) => {
        const before = value.slice(0, caret);
        const slash = before.lastIndexOf("/");
        const at = before.lastIndexOf("@");
        const boundary = Math.max(before.lastIndexOf(" "), before.lastIndexOf("\n"));

        if (slash > boundary && (slash === 0 || /\s/.test(before[slash - 1]))) {
            setMenuOpen("slash");
            setMenuQuery(before.slice(slash + 1));
            setMenuIndex(0);
            return;
        }
        if (at > boundary && (at === 0 || /\s/.test(before[at - 1]))) {
            setMenuOpen("at");
            setMenuQuery(before.slice(at + 1));
            setMenuIndex(0);
            return;
        }
        setMenuOpen("none");
        setMenuQuery("");
    };

    const closeMenu = () => {
        setMenuOpen("none");
        setMenuQuery("");
    };

    /** Removes the `/` token the user typed, wherever the caret is. */
    const removeTriggerToken = () => {
        const element = textareaRef;
        if (!element) {
            setText("");
            return;
        }
        const value = text();
        const caret = element.selectionStart ?? value.length;
        const before = value.slice(0, caret);
        const index = before.lastIndexOf("/");
        if (index < 0) return;
        setText(`${value.slice(0, index)}${value.slice(caret)}`);
    };

    /** Replaces the active `/` or `@` token with chosen text. */
    const replaceToken = (insert: string) => {
        const element = textareaRef;
        if (!element) return;
        const value = text();
        const caret = element.selectionStart ?? value.length;
        const before = value.slice(0, caret);
        const trigger = menuOpen() === "slash" ? "/" : "@";
        const index = before.lastIndexOf(trigger);
        if (index < 0) return;
        const next = `${value.slice(0, index)}${insert} ${value.slice(caret)}`;
        setText(next);
        closeMenu();
        queueMicrotask(() => {
            const position = index + insert.length + 1;
            element.focus();
            element.setSelectionRange(position, position);
            resize();
        });
    };

    const runCommand = async (command: SlashCommand) => {
        if (command.requiresAgent && !selectedModel()) {
            closeMenu();
            removeTriggerToken();
            setNotice(`“/${command.id}” needs an enabled provider and model. Configure one in Settings → Providers.`);
            return;
        }

        if (command.action) {
            closeMenu();
            removeTriggerToken();
            const action = command.action;
            switch (action.kind) {
                case "panel":
                    updateInspectionTab(action.tab);
                    break;
                case "surface":
                    setSurface(action.surface);
                    break;
                case "palette":
                    setPaletteOpen(true);
                    break;
                case "newConversation":
                    await createConversation();
                    break;
                case "toggleSidebar":
                    await updateSettings({
                        sidebarCollapsed: !settings().sidebarCollapsed,
                    });
                    break;
                case "togglePanel":
                    await updateSettings({
                        inspectionPanelOpen: !settings().inspectionPanelOpen,
                    });
                    break;
            }
            return;
        }

        if (command.insert) {
            replaceToken(command.insert);
            return;
        }
        closeMenu();
        removeTriggerToken();
    };

    /* ---------------------------------------------------------------- send */

    const submit = async () => {
        const draft = text();
        const value = draft.trim();
        if (!value || submitting()) return;
        if (!selectedModel()) {
            setNotice(enabledModels().length ? "Choose a model below before sending." : "Configure a provider in Settings → Providers to load models.");
            return;
        }
        setSubmitting(true);
        try {
            if (!conversationsState().activeId) {
                const created = await createConversation();
                if (!created) { setNotice("Could not create a conversation — check the error above."); return; }
                if (conversationsState().activeId !== created.id) return;
            }
            const result = await sendPrompt(value);
            if ((result.started || result.queued) && text() === draft) {
                setText(""); setAttachments([]); closeMenu(); queueMicrotask(resize);
            }
            setNotice(result.started || result.queued ? null : result.message);
        } finally {
            setSubmitting(false);
        }
    };

    const onEscape = async () => {
        const cancelled = await cancelActiveRun();
        setNotice(cancelled ? "Cancellation requested for the active run." : "No active run to cancel.");
    };

    const onKeyDown = (
        event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
    ) => {
        if (event.isComposing) return;
        if (menuOpen() !== "none") {
            const items = menuItems();
            if (event.key === "ArrowDown") {
                event.preventDefault();
                setMenuIndex((index) => (items.length ? (index + 1) % items.length : 0));
                return;
            }
            if (event.key === "ArrowUp") {
                event.preventDefault();
                setMenuIndex((index) =>
                    items.length ? (index - 1 + items.length) % items.length : 0,
                );
                return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
                event.preventDefault();
                const selected = items[menuIndex()];
                if (!selected) return;
                if (menuOpen() === "slash") {
                    void runCommand(selected as SlashCommand);
                } else {
                    replaceToken((selected as MentionSource).insert);
                }
                return;
            }
            if (event.key === "Escape") {
                event.preventDefault();
                closeMenu();
                return;
            }
        }

        if (event.key === "Escape") {
            event.preventDefault();
            void onEscape();
            return;
        }

        if (event.key === "Enter") {
            if (event.shiftKey) return;
            const send = settings().sendOnEnter
                ? !event.ctrlKey && !event.metaKey && !event.altKey
                : event.ctrlKey || event.metaKey;
            if (send) {
                event.preventDefault();
                void submit();
            }
        }
    };

    /* ---------------------------------------------------------- attachments */

    const onAttach = async () => {
        if (!isTauriRuntime()) {
            setNotice(
                "Attachments need the desktop app — the native file dialog is unavailable in the browser.",
            );
            return;
        }
        try {
            const files = await pickFiles({ multiple: true, title: "Attach files" });
            if (files.length === 0) return;
            setAttachments((current) => [...current, ...files]);
            setNotice(`${files.length} file${files.length === 1 ? "" : "s"} referenced. Include their paths in your prompt for the file tools.`);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : String(error));
        }
    };

    /* ------------------------------------------------------------- styles */

    const outerClass = () =>
        `om-composer ${props.variant === "empty" ? "om-composer--floating" : ""}`;

    return (
        <div class={outerClass()}>
            <dialog ref={teamDialog} class="om-crew-dialog" aria-label="Orchestrator team">
                <Show when={leadProvider()}>{p => <>
                    <header><ProviderMark kind={p().kind} />
                        <div><small>Orchestrator · {p().displayName}</small><strong>{lead()?.displayName}</strong></div>
                        <button type="button" onClick={() => teamDialog.close()}>Done</button>
                    </header>
                    <AgentRoster provider={p()} lead={lead()} />
                </>}</Show>
            </dialog>
            <div class="om-composer__inner">
                <Show when={menuOpen() !== "none"}>
                    <ComposerMenu
                        kind={menuOpen() === "slash" ? "slash" : "at"}
                        query={menuQuery()}
                        index={menuIndex()}
                        commands={slashCommands()}
                        mentions={mentions()}
                        onHover={setMenuIndex}
                        onRunCommand={(command) => void runCommand(command)}
                        onChooseMention={(source) => replaceToken(source.insert)}
                    />
                </Show>

                <Show when={attachments().length > 0}>
                    <div class="om-composer__attachments">
                        <For each={attachments()}>
                            {(path) => (
                                <span class="om-composer__attachment">
                                    <FilePlus2 size={12} stroke-width={1.75} />
                                    <span class="om-composer__attachment-name" title={path}>
                                        {shortenPath(path, 28)}
                                    </span>
                                    <IconButton
                                        label={`Remove ${path}`}
                                        size="xs"
                                        onClick={() =>
                                            setAttachments((current) =>
                                                current.filter((entry) => entry !== path),
                                            )
                                        }
                                    >
                                        <X size={11} stroke-width={2} />
                                    </IconButton>
                                </span>
                            )}
                        </For>
                    </div>
                </Show>

                <div class="om-composer__field">
                    <textarea
                        ref={textareaRef}
                        class="om-composer__textarea"
                        rows={1}
                        placeholder={pendingQuestion() ? "Type your own answer…" : runIsActive() ? "Queue a follow-up…" : "Message OneMind…"}
                        aria-label="Message"
                        spellcheck={false}
                        value={text()}
                        onInput={(event) => {
                            setText(event.currentTarget.value);
                            syncMenuFromText(
                                event.currentTarget.value,
                                event.currentTarget.selectionStart ?? 0,
                            );
                        }}
                        onKeyDown={onKeyDown}
                    />

                    <Show when={text().length > 0}>
                        <IconButton label="Clear message" onClick={() => setText("")}>
                            <X size={14} stroke-width={1.75} />
                        </IconButton>
                    </Show>

                    <button
                        type="button"
                        class="om-composer__send"
                        disabled={submitting() || text().trim().length === 0}
                        aria-label="Send message"
                        title={settings().sendOnEnter ? "Send (Enter)" : "Send (Ctrl+Enter)"}
                        onClick={() => void submit()}
                    >
                        <ArrowUp size={18} stroke-width={2} />
                    </button>
                </div>

                <div class="om-composer__toolbar">
                    <IconButton label="Attach files" onClick={() => void onAttach()}>
                        <Paperclip size={14} stroke-width={1.75} />
                    </IconButton>
                    <IconButton
                        label="Mention (@)"
                        active={menuOpen() === "at"}
                        onClick={() => {
                            setText((current) => `${current}@`);
                            setMenuOpen("at");
                            setMenuQuery("");
                            textareaRef?.focus();
                        }}
                    >
                        <AtSign size={14} stroke-width={1.75} />
                    </IconButton>
                    <IconButton
                        label="Commands (/)"
                        active={menuOpen() === "slash"}
                        onClick={() => {
                            setText((current) => (current.length ? `${current} /` : "/"));
                            setMenuOpen("slash");
                            setMenuQuery("");
                            textareaRef?.focus();
                        }}
                    >
                        <Slash size={14} stroke-width={1.75} />
                    </IconButton>

                    <span class="om-composer__divider" aria-hidden="true" />

                    <span class="om-composer__select" title={`Agent mode · ${MODE_META[mode()].label}`}>
                        <Bot size={13} stroke-width={1.75} />
                        <select
                            class="om-select"
                            aria-label="Agent mode"
                            value={mode()}
                            onChange={(event) =>
                                void applyConversationField(
                                    "mode",
                                    event.currentTarget.value as SettingsDocument["defaultMode"],
                                )
                            }
                        >
                            <For each={Object.entries(MODE_META)}>
                                {([value, meta]) => <option value={value}>{meta.label}</option>}
                            </For>
                        </select>
                    </span>

                    <span class="om-composer__select" title={`Permission profile · ${PERMISSION_PROFILE_META[permissionProfile()].label}`}>
                        <Shield size={13} stroke-width={1.75} />
                        <select
                            class="om-select"
                            aria-label="Permission profile"
                            value={permissionProfile()}
                            onChange={(event) =>
                                void applyConversationField(
                                    "permissionProfile",
                                    event.currentTarget
                                        .value as SettingsDocument["permissionProfile"],
                                )
                            }
                        >
                            <For each={Object.entries(PERMISSION_PROFILE_META)}>
                                {([value, meta]) => <option value={value}>{meta.label}</option>}
                            </For>
                        </select>
                    </span>

                    <span class="om-composer__select om-composer__model" title={modelTitle()}>
                        <ProviderMark kind={providersState().items.find(p => p.id === selectedModel()?.providerId)?.kind} />
                        <span class="om-composer__model-info">
                            <span class="om-composer__model-label" aria-hidden="true">
                                {selectedModel()?.displayName ?? modelPlaceholder()}
                            </span>
                            <Show when={selectedModel()}>
                                <button type="button" class="om-composer__team" aria-label="Manage agent team" aria-haspopup="dialog" onClick={() => teamDialog.showModal()}>
                                    <span>{leadProvider()?.displayName}</span> · {teamLabel()} <ChevronDown size={10} />
                                </button>
                            </Show>
                        </span>
                        <ChevronDown size={13} stroke-width={1.75} />
                        <select class="om-select" aria-label="Selected model"
                            value={selectedModel()?.id ?? ""} onChange={(event) => void selectModel(event.currentTarget.value)}>
                            <Show when={!selectedModel()}><option disabled value="">{modelPlaceholder()}</option></Show>
                            <For each={enabledModels()}>{(model) =>
                                <option value={model.id} selected={selectedModel()?.id === model.id}>
                                    <ProviderMark kind={providersState().items.find(p => p.id === model.providerId)?.kind} />
                                    {providersState().items.find((provider) => provider.id === model.providerId)?.displayName} · {model.displayName}
                                </option>
                            }</For>
                        </select>
                    </span>
                </div>

                <Show when={runIsActive()}>
                    <div class="om-composer__hint">
                        <Gauge size={12} />
                        <span>{pendingQuestion() ? "Waiting for your answer" : conversationsState().activeRun?.state?.replaceAll("-", " ")}</span>
                        <button type="button" class="om-btn om-btn--ghost" title="Cancel run (Escape)" onClick={() => void onEscape()}>
                            <Square size={10} fill="currentColor" /> Cancel run
                        </button>
                    </div>
                </Show>
            </div>

            <Show when={notice()}>
                {(message) => (
                    <div class="om-composer__notice">
                        <Notice tone="info" icon={<Info size={13} stroke-width={1.75} />}>
                            <span>{message()}</span>
                            <button
                                type="button"
                                class="om-btn om-btn--ghost om-composer__notice-dismiss"
                                onClick={() => setNotice(null)}
                            >
                                Dismiss
                            </button>
                        </Notice>
                    </div>
                )}
            </Show>
        </div>
    );
};

/* --------------------------------------------------------- menu component */

interface ComposerMenuProps {
    kind: "slash" | "at";
    query: string;
    index: number;
    commands: SlashCommand[];
    mentions: MentionSource[];
    onHover: (index: number) => void;
    onRunCommand: (command: SlashCommand) => void;
    onChooseMention: (source: MentionSource) => void;
}

const ComposerMenu: Component<ComposerMenuProps> = (props) => {
    const count = () =>
        props.kind === "slash" ? props.commands.length : props.mentions.length;

    return (
        <div class="om-menu" role="listbox">
            <div class="om-menu__head">
                <Show
                    when={props.kind === "slash"}
                    fallback={<AtSign size={12} stroke-width={1.75} />}
                >
                    <Slash size={12} stroke-width={1.75} />
                </Show>
                <span>
                    {props.kind === "slash" ? "Commands" : "Mentions"}
                    {props.query ? ` matching “${props.query}”` : ""}
                </span>
                <span style={{ "margin-left": "auto" }}>
                    {count()} · ↑↓ navigate · Enter select
                </span>
            </div>

            <div class="om-menu__list">
                <Show
                    when={count() > 0}
                    fallback={<div class="om-menu__empty">No matches</div>}
                >
                    <Show when={props.kind === "slash"}>
                        <For each={props.commands}>
                            {(command, index) => (
                                <button
                                    type="button"
                                    class="om-menu__item"
                                    role="option"
                                    aria-selected={props.index === index()}
                                    data-active={props.index === index() ? "true" : undefined}
                                    onMouseEnter={() => props.onHover(index())}
                                    onClick={() => props.onRunCommand(command)}
                                >
                                    <span class="om-menu__item-icon">
                                        <Slash size={13} stroke-width={1.75} />
                                    </span>
                                    <span class="om-menu__item-body">
                                        <span class="om-menu__item-title">
                                            /{command.id} — {command.title}
                                        </span>
                                        <span class="om-menu__item-detail">{command.detail}</span>
                                    </span>
                                    <Show when={command.requiresAgent}>
                                        <span class="om-menu__item-tier">agent</span>
                                    </Show>
                                </button>
                            )}
                        </For>
                    </Show>

                    <Show when={props.kind === "at"}>
                        <For each={props.mentions}>
                            {(source, index) => (
                                <button
                                    type="button"
                                    class="om-menu__item"
                                    role="option"
                                    aria-selected={props.index === index()}
                                    data-active={props.index === index() ? "true" : undefined}
                                    onMouseEnter={() => props.onHover(index())}
                                    onClick={() => props.onChooseMention(source)}
                                >
                                    <span class="om-menu__item-icon">
                                        <AtSign size={13} stroke-width={1.75} />
                                    </span>
                                    <span class="om-menu__item-body">
                                        <span class="om-menu__item-title">@{source.id}</span>
                                        <span class="om-menu__item-detail">{source.detail}</span>
                                    </span>
                                </button>
                            )}
                        </For>
                    </Show>
                </Show>
            </div>
        </div>
    );
};

/**
 * Writes a mode/permission choice.
 *
 * With an open conversation the value is stored on that conversation row;
 * otherwise it becomes the default that new conversations inherit.
 */
async function applyConversationField(
    field: "mode" | "permissionProfile",
    value: string,
): Promise<void> {
    const activeId = conversationsState().activeId;
    if (activeId) {
        await setConversationField(activeId, field, value);
        return;
    }
    if (field === "mode") {
        await updateSettings({
            defaultMode: value as SettingsDocument["defaultMode"],
        });
    } else {
        await updateSettings({
            permissionProfile: value as SettingsDocument["permissionProfile"],
        });
    }
}

/** Icon lookup for the empty-state suggestion cards. */
export function suggestionIcon(name: string): JSX.Element {
    return <Bot size={15} stroke-width={1.75} data-suggestion-icon={name} />;
}
