import { previewHome } from "~/stores/workbench";
import { ThinkingDots } from "~/ui/Mark";
import type { Component } from "solid-js";
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import {
    AlertTriangle, ArrowDown, Bookmark, BookmarkCheck, BookOpen, Bug, Check, Copy,
    Download, FileCode2, ListChecks, Pencil, RotateCcw, Search, Sparkles, TerminalSquare,
} from "lucide-solid";

import { Chip, IconButton, Notice, Spinner } from "~/ui/primitives";
import { Composer } from "~/ui/Composer";
import { AgentActivity, ApprovalCards, TaskPlanCard } from "~/ui/AgentActivity";
import { BRANDING } from "~/lib/branding";
import { SUGGESTIONS, type Suggestion } from "~/lib/composer-data";
import { renderMarkdown } from "~/lib/markdown";
import { greetingForHour, relativeLongTime } from "~/lib/time";
import { estimateTokens } from "~/lib/tokens";
import { shortenPath, nullsafe } from "~/lib/util";
import {
    activeConversation, conversationsState, editMessage, exportConversation, inspectTokens,
    answering, answerQuestion, pendingQuestion, messageSources, messageReasoning, messageBody, retryMessage, toggleBookmark,
} from "~/stores/conversations";
import { activeWorkspace, setPickerOpen } from "~/stores/workspaces";
import { requestComposerInsert } from "~/stores/ui";
import { settings } from "~/stores/settings";
import { status } from "~/stores/agent";
import { selectedModel } from "~/stores/providers";
import type { Message } from "~/shared/types";

const ICONS: Record<Suggestion["icon"], () => any> = {
    Search: () => <Search size={15} />, FileCode2: () => <FileCode2 size={15} />,
    ListChecks: () => <ListChecks size={15} />, Bug: () => <Bug size={15} />,
    BookOpen: () => <BookOpen size={15} />, TerminalSquare: () => <TerminalSquare size={15} />,
};

export const ConversationView: Component = () => {
    const messages = createMemo(() => conversationsState().messages);
    const runError = createMemo(() => {
        const run = conversationsState().activeRun;
        if (!run || run.status !== "failed" || !run.errorMessage) return null;
        const shown = conversationsState().messages.some((message) => message.status === "error" && message.errorMessage === run.errorMessage);
        return shown ? null : run.errorMessage;
    });
    const hasThread = createMemo(() => messages().length > 0 || conversationsState().activeRun !== null);
    const [jumpVisible, setJumpVisible] = createSignal(false);
    let scrollRef: HTMLDivElement | undefined;
    let stickToBottom = true;
    const jump = () => { scrollRef?.scrollTo({ top: scrollRef.scrollHeight, behavior: "smooth" }); stickToBottom = true; setJumpVisible(false); };
    createEffect(() => {
        conversationsState().activeId;
        stickToBottom = true;
        setJumpVisible(false);
        if (!hasThread()) return;
        const follow = () => {
            if (stickToBottom && scrollRef) scrollRef.scrollTop = scrollRef.scrollHeight;
        };
        const observer = new ResizeObserver(follow);
        queueMicrotask(() => {
            if (scrollRef?.firstElementChild) observer.observe(scrollRef.firstElementChild);
            follow();
        });
        onCleanup(() => observer.disconnect());
    });
    return <div class="om-conversation">
        <Show when={hasThread()} fallback={<div class="om-empty"><EmptyIntro /><div class="om-empty__composer"><Composer variant="empty" /></div><SuggestionGrid /></div>}>
            <div class="om-conversation__scroll" ref={scrollRef} onScroll={(event) => {
                const element = event.currentTarget;
                stickToBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
                setJumpVisible(!stickToBottom);
            }}>
                <div class="om-conversation__inner">
                    <For each={messages()}>{(message) => <MessageRow message={message} />}</For>
                    <AgentActivity /><ApprovalCards /><TaskPlanCard />
                    <Show when={conversationsState().queued.length > 0}><Notice tone="info">{conversationsState().queued.length} message{conversationsState().queued.length === 1 ? "" : "s"} queued for this run.</Notice></Show>
                    <Show when={conversationsState().messagesLoading}><div class="om-message__pending"><Spinner /> Loading messages…</div></Show>
                    <Show when={conversationsState().error}>{(message) => <Notice tone="error">{message()}</Notice>}</Show>
                    <Show when={runError()}>{(message) => <Notice tone="error">{message()}</Notice>}</Show>
                    <Show when={conversationsState().notice}>{(message) => <Notice tone="info">{message()}</Notice>}</Show>
                </div>
            </div>
            <Show when={jumpVisible()}><button type="button" class="om-jump-latest" onClick={jump}><ArrowDown size={13} /> Jump to latest</button></Show>
            <Composer variant="thread" />
        </Show>
    </div>;
};

const EmptyIntro: Component = () => {
    const workspace = () => activeWorkspace();
    const conversation = () => activeConversation();
    return <div class="om-empty__intro">
        <h1 class="type-display om-empty__greeting">{greetingForHour()} <span style={{ color: "var(--text-tertiary)" }}>What are we working on?</span></h1>
        <button type="button" class="om-empty__workspace" title={workspace()?.rootPath ?? "No workspace selected"} onClick={() => setPickerOpen(true)}><BookOpen size={13} /><span>{nullsafe(workspace()?.name, "No workspace selected")}</span><span class="om-empty__workspace-path">{workspace() ? shortenPath(workspace()!.rootPath, 38) : "Click to choose a folder"}</span></button>
        <Show when={conversation()}>{(value) => <span class="type-caption">{nullsafe(value().title, "Untitled conversation")} · started {relativeLongTime(value().createdAt)}</span>}</Show>
        <Show when={!selectedModel()}><span class="om-empty__capability"><AlertTriangle size={13} /><span>{BRANDING.name} needs an enabled provider and model before it can start a run. Configure them in Settings → Providers.</span></span></Show>
    </div>;
};

const SuggestionGrid: Component = () => <div class="om-suggestions" role="list"><For each={SUGGESTIONS}>{(suggestion) => <button type="button" class="om-suggestion" role="listitem" title={suggestion.prompt} onClick={() => requestComposerInsert(suggestion.prompt, false)}><span class="om-suggestion__icon">{ICONS[suggestion.icon]()}</span><span class="om-suggestion__body"><span class="om-suggestion__title">{suggestion.title}</span><span class="om-suggestion__detail">{suggestion.detail}</span></span></button>}</For></div>;

const MessageRow: Component<{ message: Message }> = (props) => {
    const body = createMemo(() => messageBody(props.message));
    const streaming = () => props.message.status === "streaming";
    const sources = createMemo(() => messageSources(props.message));
    const reasoning = createMemo(() => messageReasoning(props.message));
    const thinking = () => streaming() && !body() && conversationsState().activeRun?.state === "generating";
    const html = createMemo(() => streaming() ? "" : renderMarkdown(body()));
    const isUser = () => props.message.role === "user";
    const [copied, setCopied] = createSignal(false);
    const [actionNotice, setActionNotice] = createSignal<string | null>(null);
    const positionHints = (footer: HTMLElement) => {
        const bottom = footer.closest(".om-conversation__scroll")?.getBoundingClientRect().bottom ?? window.innerHeight;
        footer.classList.toggle("om-hints-above", bottom - footer.getBoundingClientRect().bottom < 46);
    };
    const bookmarked = () => conversationsState().bookmarks.includes(props.message.id);
    const copy = async () => {
        try { await navigator.clipboard.writeText(body()); setCopied(true); setTimeout(() => setCopied(false), 1500); }
        catch { setActionNotice("Clipboard access is unavailable in this runtime."); }
    };
    const exportThread = async () => {
        const activeId = conversationsState().activeId;
        if (!activeId) return;
        const path = await exportConversation(activeId);
        setActionNotice(path ? `Exported to ${path}` : "Export cancelled or unavailable.");
    };
    const retry = async () => setActionNotice((await retryMessage(props.message.id)).message);
    return <article class="om-message" data-role={props.message.role}>
        <Show when={props.message.role === "system"}><strong class="type-caption">System</strong></Show>
        <Show when={!streaming() && props.message.status !== "complete"}><Chip tone={props.message.status === "error" ? "error" : "warning"}>{props.message.status}</Chip></Show>
        <Show when={streaming() && conversationsState().activeRun?.state === "researching"}>
            <div class="om-thinking" role="status"><ThinkingDots /> Searching the web</div>
        </Show>
        <Show when={reasoning().length > 0} fallback={
            <Show when={thinking()}><div role="status" class="om-thinking"><ThinkingDots /> Thinking</div></Show>
        }>
            <details class="om-thinking">
                <summary classList={{ "is-thinking": thinking() }}><Show when={thinking()}><ThinkingDots /></Show>{thinking() ? "Thinking" : "Thinking notes"}</summary>
                <div class="type-select">{reasoning()}</div>
            </details>
        </Show>
        <Show when={streaming()} fallback={<div class="om-message__body om-markdown type-message type-select" style={{ "font-variant-ligatures": settings().codeFontLigatures ? "normal" : "none" }} innerHTML={html()} />}>
            <Show when={body()}>
                <Show when={settings().streamResponses} fallback={<div class="om-thinking"><Spinner /> Preparing a response…</div>}>
                    <div class="om-message__body om-live type-message type-select">{body()}</div>
                </Show>
            </Show>
            <Show when={pendingQuestion()} keyed>{(card) =>
                <section class="om-question" aria-label="OneMind">
                    <strong>{card.question}</strong>
                    <For each={card.options}>{(option, index) =>
                        <button type="button" disabled={answering()} onClick={() => void answerQuestion(card.questionId, option)}>
                            <span>{index() + 1}</span>{option}
                        </button>}
                    </For>
                    <small>{card.options.length ? "Choose an option or type your own answer below." : "Type your answer below."}</small>
                </section>
            }</Show>
        </Show>
        <Show when={sources().length > 0}>
            <details class="om-web-references">
                <summary>Sources · {sources().length}</summary>
                <div class="om-sources">
                    <For each={sources()}>{source =>
                        <button type="button" disabled={settings().networkAccess === "deny"}
                            title={[source.title, source.published, source.url].filter(Boolean).join("\n")}
                            onClick={() => void previewHome(source.url).catch(e => setActionNotice(String(e)))}>
                            [{source.number}] {source.title || source.url}
                        </button>}
                    </For>
                </div>
            </details>
        </Show>
        <Show when={props.message.status === "error" && props.message.errorMessage}>
            {(message) => <Notice tone="error">{message()}</Notice>}
        </Show>
        <Show when={conversationsState().tokenInspection === props.message.id}><div class="om-token-inspect"><span>Input: {props.message.tokenInput ?? "not reported"}</span><span>Output: {props.message.tokenOutput ?? "not reported"}</span><span>Local estimate: ~{estimateTokens(body())} tokens</span><Show when={conversationsState().timeline.usage}>{(usage) => <span>Latest run: {usage().inputTokens} in / {usage().outputTokens} out · ${usage().costUsd.toFixed(4)}{usage().estimated ? " estimated" : ""}</span>}</Show></div></Show>
        <Show when={actionNotice()}>{(notice) => <span role="status" class="om-message-feedback">{notice()}</span>}</Show>
        <Show when={!streaming()}>
            <footer class="om-message__footer"
                onPointerEnter={event => positionHints(event.currentTarget)}
                onFocusIn={event => positionHints(event.currentTarget)}>
                <span class="om-message__actions">
                    <IconButton tooltip size="sm" label={copied() ? "Copied" : "Copy message"} onClick={() => void copy()}>{copied() ? <Check size={16} /> : <Copy size={16} />}</IconButton>
                    <Show when={isUser()}><IconButton tooltip size="sm" label="Edit message" onClick={() => editMessage(props.message.id)}><Pencil size={16} /></IconButton></Show>
                    <IconButton tooltip size="sm" label="Retry" onClick={() => void retry()}><RotateCcw size={16} /></IconButton>
                    <IconButton tooltip size="sm" label={bookmarked() ? "Remove bookmark" : "Add bookmark"} active={bookmarked()} onClick={() => toggleBookmark(props.message.id)}>{bookmarked() ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}</IconButton>
                    <IconButton tooltip size="sm" label="Export chat" onClick={() => void exportThread()}><Download size={16} /></IconButton>
                    <IconButton tooltip size="sm" label="Token usage" active={conversationsState().tokenInspection === props.message.id} onClick={() => inspectTokens(props.message.id)}><ListChecks size={16} /></IconButton>
                </span>
                <time title={new Date(props.message.createdAt).toLocaleString()}>{relativeLongTime(props.message.createdAt)}</time>
            </footer>
        </Show>
    </article>;
};

export const PendingAssistantNotice: Component = () => <Notice tone="info" icon={<Sparkles size={13} />}>No assistant response has been received. Configure a provider and start a real run.</Notice>;

export function conversationStatusLabel(): string { return status().reason; }
