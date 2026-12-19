import { activateWorkspace, activeWorkspace } from "~/stores/workspaces";
/** Conversation persistence and live agent-run integration. */

import { batch, createMemo, createSignal } from "solid-js";
import { createStore, produce, reconcile } from "solid-js/store";

import {
    cancelRun,
    createConversation as backendCreate,
    getConversation,
    deleteConversation as backendDelete,
    duplicateConversation as backendDuplicate,
    exportConversationToFile as backendExport,
    getRun,
    getTaskPlan,
    latestConversationRun,
    listConversations as backendList,
    listMessageParts,
    listMessages as backendListMessages,
    listRunEvents,
    pauseRun,
    answerQuestion as backendAnswerQuestion,
    resolveApproval as backendResolveApproval,
    searchConversations as backendSearch,
    setTaskPlanStatus,
    startAgentRun,
    subscribeAgentEvents,
    updateConversation as backendUpdate,
} from "~/lib/backend";
import { buildActivityTimeline, reduceAgentEvent, EMPTY_TIMELINE, type ActivityTimeline } from "~/lib/activity";
import { appendTextPart, DeltaBatcher } from "~/lib/streaming";
import { requestComposerInsert } from "~/stores/ui";
import { selectedModel } from "~/stores/providers";
import { settings } from "~/stores/settings";
import type {
    AgentEvent,
    AgentRun,
    ApprovalScope,
    Conversation,
    ConversationPatch,
    Message,
    MessagePart,
    MessageStatus,
    TaskPlan,
} from "~/shared/types";
import { BackendError } from "~/shared/types";

interface ConversationsState {
    items: Conversation[];
    activeId: string | null;
    messages: Message[];
    parts: MessagePart[];
    loading: boolean;
    messagesLoading: boolean;
    error: string | null;
    includeArchived: boolean;
    activeRun: AgentRun | null;
    events: AgentEvent[];
    timeline: ActivityTimeline;
    plan: TaskPlan | null;
    queued: { id: string; text: string }[];
    bookmarks: string[];
    tokenInspection: string | null;
    notice: string | null;
}

const [state, setState] = createStore<ConversationsState>({
    items: [], activeId: null, messages: [], parts: [], loading: false, messagesLoading: false,
    error: null, includeArchived: false, activeRun: null, events: [], timeline: EMPTY_TIMELINE,
    plan: null, queued: [], bookmarks: [], tokenInspection: null, notice: null,
});

const [searchQuery, setSearchQuery] = createSignal("");
const [searchResults, setSearchResults] = createSignal<Conversation[] | null>(null);
export { searchQuery, searchResults, setSearchQuery };

export function conversationsState(): ConversationsState { return state; }
export function activeConversation(): Conversation | null {
    return state.items.find((conversation) => conversation.id === state.activeId) ?? null;
}
export function activeMessages(): Message[] { return state.messages; }
export function partsForMessage(messageId: string): MessagePart[] {
    return state.parts.filter((part) => part.messageId === messageId).sort((a, b) => a.ordinal - b.ordinal);
}
export const sortedConversations = createMemo(() => [...state.items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
}));
export const runIsActive = createMemo(() => Boolean(state.activeRun && ["running", "waiting", "paused"].includes(state.activeRun.status)));

function messageText(parts: MessagePart[], kind: "text" | "reasoning" = "text"): string {
    return parts.filter((part) => part.partType === kind).map((part) => {
        try {
            const parsed = JSON.parse(part.contentJson) as { text?: unknown };
            return typeof parsed.text === "string" ? parsed.text : "";
        } catch { return ""; }
    }).join("\n");
}
export function messageBody(message: Message): string { return messageText(partsForMessage(message.id)); }
interface WebSource { title: string; url: string; number: number; published?: string }
export function messageSources(message: Message): WebSource[] {
    return partsForMessage(message.id).flatMap(part => {
        if (part.partType !== "web_sources") return [];
        try {
            const rows = JSON.parse(part.contentJson);
            return Array.isArray(rows) ? rows.filter(row => row && typeof row.title === "string" &&
                typeof row.url === "string" && row.url.startsWith("https://") && Number.isInteger(row.number)) : [];
        } catch { return []; }
    });
}
export function messageReasoning(message: Message): string { return messageText(partsForMessage(message.id), "reasoning"); }

function setError(error: unknown): void {
    setState("error", error instanceof BackendError
        ? `${error.kind}: ${error.message}`
        : error instanceof Error ? error.message : String(error));
}

function streamBatcher(kind: "text" | "reasoning") {
    return new DeltaBatcher((deltas) => {
        setState("parts", (parts) => deltas.reduce((current, delta) =>
            appendTextPart(current, delta.messageId, delta.text, Date.now(), kind), parts));
    }, 24);
}
const answers = streamBatcher("text");
const thoughts = streamBatcher("reasoning");
function drainStreams(): void {
    answers.drain();
    thoughts.drain();
}

let subscription: Promise<void> | undefined;
let messagesVersion = 0;
let openToken = 0;
const seenEvents = new Set<string>();

export async function initAgentEvents(): Promise<void> {
    subscription ??= subscribeAgentEvents((event) => {
        if (event.runId === state.activeRun?.id) applyAgentEvent(event);
    }).then((unsubscribe) => {
        if (typeof window !== "undefined") window.addEventListener("beforeunload", unsubscribe, { once: true });
    }).catch((error) => {
        subscription = undefined;
        throw error;
    });
    return subscription;
}

const TERMINAL_RUN_STATES = new Set(["completed", "failed", "cancelled"]);

function applyMessageStatus(message: Message, status: MessageStatus, errorMessage?: string | null): void {
    message.status = status;
    if (status === "streaming") {
        message.errorMessage = null;
    } else if (errorMessage) {
        message.errorMessage = errorMessage;
    } else if (status !== "error") {
        message.errorMessage = null;
    }
}

function applyRunState(run: AgentRun, status: string, errorMessage?: string | null): void {
    run.state = status;
    if (TERMINAL_RUN_STATES.has(status)) {
        run.status = status;
        run.errorMessage = errorMessage ?? null;
    } else if (status === "paused") {
        run.status = "paused";
    } else if (status === "waiting-for-approval" || status === "waiting-for-input") {
        run.status = "waiting";
    } else {
        run.status = "running";
    }
}

async function synchronizeRun(runId: string): Promise<void> {
    const events = await listRunEvents(runId);
    const run = await getRun(runId);
    if (state.activeRun?.id !== runId) return;
    setState(produce((draft) => {
        if (!draft.events.length || (draft.events.at(-1)?.sequence ?? 0) <= (events.at(-1)?.sequence ?? 0)) {
            draft.activeRun = run;
        }
        for (const event of events) {
            const key = `${event.runId}:${event.sequence}`;
            if (seenEvents.has(key)) continue;
            seenEvents.add(key);
            draft.events.push(event);
            const payload = event.payload;
            if (payload.type === "messageUpdated") {
                const message = draft.messages.find((candidate) => candidate.id === payload.messageId);
                if (message) applyMessageStatus(message, payload.status, payload.errorMessage);
            }
        }
        draft.events.sort((a, b) => a.sequence - b.sequence);
        draft.timeline = buildActivityTimeline(draft.events);
    }));
}

function applyAgentEvent(event: AgentEvent): void {
    const key = `${event.runId}:${event.sequence}`;
    if (seenEvents.has(key)) return;
    seenEvents.add(key);
    setState(produce((draft) => {
        draft.events.push(event);
        const payload = event.payload;
        if (payload.type !== "textDelta" && payload.type !== "reasoningDelta") {
            draft.timeline = reduceAgentEvent(draft.timeline, event);
        }
        if (payload.type === "stateChanged" && draft.activeRun) {
            applyRunState(draft.activeRun, payload.status, payload.errorMessage);
            if (TERMINAL_RUN_STATES.has(payload.status)) {
                draft.queued = [];
                draft.notice = null;
            }
        } else if (payload.type === "textDelta" || payload.type === "reasoningDelta" ||
            (payload.type === "messageUpdated" && payload.status === "streaming")) {
            if (payload.type !== "messageUpdated") {
                const stream = payload.type === "textDelta" ? answers : thoughts;
                stream.push(payload.messageId, payload.text);
            }
            const existing = draft.messages.find((message) => message.id === payload.messageId);
            if (existing) {
                if (payload.type === "messageUpdated") applyMessageStatus(existing, "streaming");
            } else {
                const now = event.createdAt;
                draft.messages.push({
                    id: payload.messageId, conversationId: draft.activeId ?? "", parentMessageId: null,
                    role: "assistant", status: "streaming", authorLabel: "OneMind",
                    modelId: draft.activeRun?.modelId ?? null, tokenInput: null, tokenOutput: null,
                    metadataJson: "{}", createdAt: now, updatedAt: now,
                });
            }
        } else if (payload.type === "messageUpdated") {
            const message = draft.messages.find((candidate) => candidate.id === payload.messageId);
            if (message) applyMessageStatus(message, payload.status, payload.errorMessage);
        } else if (payload.type === "runNotice") {
            draft.notice = payload.message;
        }
    }));
    if (event.payload.type === "planUpdated" && state.activeId) void refreshPlan(state.activeId);
    if (event.payload.type === "messageUpdated" && event.payload.status !== "streaming") {
        drainStreams();
        void refreshMessages(state.activeId, false);
    }
}

async function refreshMessages(conversationId: string | null, showLoading = true): Promise<void> {
    if (!conversationId) return;
    const version = ++messagesVersion;
    if (showLoading) setState("messagesLoading", true);
    try {
        const [messages, parts] = await Promise.all([backendListMessages(conversationId), listMessageParts(conversationId)]);
        if (state.activeId !== conversationId || version !== messagesVersion) return;
        drainStreams();
        // An event and a database read can cover the same chunk. Rebuild live
        // parts from the deduplicated event stream, then trust the final snapshot.
        let merged = parts;
        for (const message of messages.filter((item) => item.status === "streaming")) {
            const chunks = { text: "", reasoning: "" };
            for (const { payload } of state.events) {
                if ((payload.type === "textDelta" || payload.type === "reasoningDelta") && payload.messageId === message.id) {
                    chunks[payload.type === "textDelta" ? "text" : "reasoning"] += payload.text;
                }
            }
            for (const kind of ["text", "reasoning"] as const) {
                if (!chunks[kind]) continue;
                merged = merged.filter((part) => part.messageId !== message.id || part.partType !== kind);
                merged = appendTextPart(merged, message.id, chunks[kind], message.createdAt, kind);
            }
        }
        batch(() => {
            setState("messages", reconcile(messages));
            setState("parts", merged);
            setState("error", null);
        });
    } catch (error) { if (version === messagesVersion) setError(error); }
    finally { if (version === messagesVersion) setState("messagesLoading", false); }
}

async function refreshPlan(conversationId: string): Promise<void> {
    try {
        const plan = await getTaskPlan(conversationId);
        if (state.activeId === conversationId) setState("plan", plan);
    } catch (error) { setError(error); }
}

async function loadLatestRun(conversationId: string): Promise<void> {
    const token = openToken;
    try {
        const runId = await latestConversationRun(conversationId);
        if (!runId || token !== openToken || state.activeId !== conversationId) return;
        const run = await getRun(runId);
        if (token !== openToken || state.activeId !== conversationId || state.activeRun) return;
        setState("activeRun", run);
        await synchronizeRun(runId);
        if (token === openToken && conversationsState().activeRun?.id === runId) await refreshMessages(conversationId, false);
    } catch (error) { setError(error); }
}

export async function loadConversations(includeArchived?: boolean): Promise<void> {
    const archived = includeArchived ?? state.includeArchived;
    setState("loading", true);
    try {
        const items = await backendList(archived);
        setState(produce((draft) => {
            draft.items = items; draft.includeArchived = archived; draft.error = null;
            if (draft.activeId && !items.some((conversation) => conversation.id === draft.activeId)) {
                draft.activeId = null; draft.messages = []; draft.parts = [];
            }
        }));
    } catch (error) { setError(error); }
    finally { setState("loading", false); }
}

export async function openConversation(id: string | null): Promise<void> {
    const target = id ?? sortedConversations().find((item) => !item.archived)?.id ?? null;
    const token = ++openToken;
    ++messagesVersion;
    seenEvents.clear();
    drainStreams();
    setState(produce((draft) => {
        draft.activeId = target; draft.messagesLoading = false; draft.messages = []; draft.parts = []; draft.activeRun = null;
        draft.events = []; draft.timeline = EMPTY_TIMELINE; draft.plan = null; draft.queued = [];
        draft.tokenInspection = null; draft.notice = null;
    }));
    if (!target) return;
    const workspaceId = state.items.find(c => c.id === target)?.workspaceId;
    if (workspaceId && workspaceId !== activeWorkspace()?.id) await activateWorkspace(workspaceId);
    try { await initAgentEvents(); } catch (error) { setError(error); }
    if (token !== openToken) return;
    await refreshMessages(target);
    if (token !== openToken) return;
    await Promise.all([loadLatestRun(target), refreshPlan(target)]);
}

export async function createConversation(options?: {
    title?: string; workspaceId?: string | null; modelId?: string | null; providerId?: string | null;
}): Promise<Conversation | null> {
    try {
        const model = selectedModel();
        const created = await backendCreate({
            title: options?.title, workspaceId: options?.workspaceId ?? undefined,
            modelId: options?.modelId ?? model?.id ?? null,
            providerId: options?.providerId ?? model?.providerId ?? null,
            mode: settings().defaultMode, permissionProfile: settings().permissionProfile,
        });
        setState(produce((draft) => { draft.items.unshift(created); draft.error = null; }));
        await openConversation(created.id);
        return created;
    } catch (error) { setError(error); return null; }
}

async function patchConversation(id: string, patch: ConversationPatch): Promise<void> {
    try {
        const updated = await backendUpdate(id, patch);
        setState(produce((draft) => {
            const index = draft.items.findIndex((conversation) => conversation.id === id);
            if (index >= 0) draft.items[index] = updated;
            draft.error = null;
        }));
    } catch (error) { setError(error); }
}
export const renameConversation = (id: string, title: string) => patchConversation(id, { title });
export async function setConversationField(
    id: string,
    field: "mode" | "permissionProfile" | "modelId" | "providerId",
    value: string | null,
): Promise<void> { await patchConversation(id, { [field]: value } as ConversationPatch); }
export const togglePinned = (id: string, pinned: boolean) => patchConversation(id, { pinned });
export const archiveConversation = (id: string) => patchConversation(id, { archived: true });
export const unarchiveConversation = (id: string) => patchConversation(id, { archived: false });

export async function removeConversation(id: string): Promise<void> {
    try {
        await backendDelete(id);
        const wasActive = state.activeId === id;
        if (wasActive) {
            ++openToken;
            ++messagesVersion;
            drainStreams();
            seenEvents.clear();
        }
        setState(produce((draft) => {
            draft.items = draft.items.filter((conversation) => conversation.id !== id);
            if (wasActive) {
                draft.activeId = null; draft.messages = []; draft.parts = []; draft.messagesLoading = false;
                draft.activeRun = null; draft.events = []; draft.timeline = EMPTY_TIMELINE;
                draft.plan = null; draft.queued = []; draft.notice = null;
            }
            draft.error = null;
        }));
    } catch (error) { setError(error); }
}
export async function duplicateConversation(id: string): Promise<void> {
    try {
        const copy = await backendDuplicate(id);
        setState(produce((draft) => { draft.items.unshift(copy); draft.error = null; }));
    } catch (error) { setError(error); }
}
export async function exportConversation(id: string): Promise<string | null> {
    try { return await backendExport(id); }
    catch (error) { setError(error); return null; }
}

export interface SendResult { started: boolean; queued: boolean; message: string; }

export function pendingQuestion() {
    if (state.activeRun?.state !== "waiting-for-input" || state.activeRun.status !== "waiting") return;
    for (let i = state.events.length - 1; i >= 0; i--) {
        const payload = state.events[i].payload;
        if (payload.type === "questionRequested") return payload;
        if (payload.type === "stateChanged") return;
    }
}

const [answering, setAnswering] = createSignal(false);
export { answering };
export async function answerQuestion(id: string, answer: string): Promise<boolean> {
    if (answering() || pendingQuestion()?.questionId !== id) return false;
    setAnswering(true);
    try {
        await backendAnswerQuestion(id, answer);
        return true;
    } catch (error) { setError(error); return false; }
    finally { setAnswering(false); }
}

export async function sendPrompt(text: string): Promise<SendResult> {
    const conversation = activeConversation();
    const value = text.trim();
    if (!conversation || !value) return { started: false, queued: false, message: "Open a conversation and enter a message." };
    const question = pendingQuestion();
    if (question) {
        const ok = await answerQuestion(question.questionId, value);
        return { started: ok, queued: false, message: ok ? "" : "Could not send your answer." };
    }
    const model = selectedModel();
    if (!model) return { started: false, queued: false, message: "Select an enabled model in Settings → Models before sending." };
    const id = conversation.id;
    const token = openToken;
    let accepted: SendResult | undefined;
    const workspaceId = activeWorkspace()?.id ?? conversation.workspaceId;
    if (conversation.modelId !== model.id || conversation.providerId !== model.providerId || workspaceId !== conversation.workspaceId) {
        await patchConversation(conversation.id, { modelId: model.id, providerId: model.providerId, workspaceId: workspaceId ?? undefined });
    }
    try {
        await initAgentEvents();
        const result = await startAgentRun({
            conversationId: conversation.id, workspaceId, prompt: value,
            mode: conversation.mode, modelId: model.id, providerId: model.providerId,
            permissionProfile: conversation.permissionProfile,
        });
        const queued = result.startsWith("queued:");
        accepted = { started: !queued, queued, message: queued ? "Message saved and queued for the active run." : "Run started." };
        // The backend commits the prompt with the run before streaming starts.
        const updated = await getConversation(id);
        setState(produce((draft) => {
            const index = draft.items.findIndex((item) => item.id === id);
            if (index >= 0) draft.items[index] = updated;
        }));
        if (token !== openToken || state.activeId !== id) return accepted;
        if (queued) {
            setState(produce((draft) => { draft.queued.push({ id: result, text: value }); draft.notice = "Message saved and queued for the active run."; }));
            if (!state.activeRun) await loadLatestRun(id);
        } else {
            const run = await getRun(result);
            if (token !== openToken || state.activeId !== id) return accepted;
            seenEvents.clear();
            setState(produce((draft) => {
                draft.activeRun = run; draft.events = []; draft.timeline = EMPTY_TIMELINE; draft.notice = null; draft.queued = [];
            }));
            await synchronizeRun(result);
        }
        if (token === openToken && state.activeId === id) await refreshMessages(id, false);
        return accepted;
    } catch (error) {
        setError(error);
        if (accepted) return accepted;
        return { started: false, queued: false, message: `The run did not start; no duplicate message was saved: ${error instanceof Error ? error.message : String(error)}` };
    }
}

export async function cancelActiveRun(): Promise<boolean> {
    if (!state.activeRun || !runIsActive()) { setState("notice", "No active run to cancel."); return false; }
    try { await cancelRun(state.activeRun.id); setState("notice", "Cancellation requested."); return true; }
    catch (error) { setError(error); return false; }
}
export async function pauseActiveRun(paused: boolean): Promise<boolean> {
    if (!state.activeRun) return false;
    try {
        await pauseRun(state.activeRun.id, paused);
        setState("activeRun", "status", paused ? "paused" : "running");
        return true;
    } catch (error) { setError(error); return false; }
}
export async function resolveApproval(
    approvalId: string, allow: boolean, scope: ApprovalScope, modifiedArguments?: Record<string, unknown>,
): Promise<boolean> {
    try {
        await backendResolveApproval({ approvalId, allow, scope, modifiedArguments: modifiedArguments ?? null });
        setState("timeline", "resolvedApprovals", approvalId, { allow, scope });
        return true;
    } catch (error) { setError(error); return false; }
}
export async function updatePlanStatus(status: string): Promise<boolean> {
    if (!state.plan) return false;
    try { await setTaskPlanStatus(state.plan.id, status); setState("plan", "status", status); return true; }
    catch (error) { setError(error); return false; }
}

export function editMessage(messageId: string): void {
    const message = state.messages.find((candidate) => candidate.id === messageId);
    if (message?.role === "user") requestComposerInsert(messageBody(message), false);
}
export async function retryMessage(messageId: string): Promise<SendResult> {
    const index = state.messages.findIndex((message) => message.id === messageId);
    if (index < 0) return { started: false, queued: false, message: "Message no longer available." };
    const source = state.messages[index].role === "user"
        ? state.messages[index]
        : [...state.messages.slice(0, index)].reverse().find((message) => message.role === "user");
    if (!source) return { started: false, queued: false, message: "No user prompt is available to retry." };
    return sendPrompt(messageBody(source));
}
export function toggleBookmark(messageId: string): void {
    setState("bookmarks", (current) => current.includes(messageId) ? current.filter((id) => id !== messageId) : [...current, messageId]);
}
export function inspectTokens(messageId: string): void {
    setState("tokenInspection", state.tokenInspection === messageId ? null : messageId);
}
export function clearConversationNotice(): void { setState({ notice: null, error: null }); }

let searchVersion = 0;
export async function search(query: string): Promise<void> {
    const version = ++searchVersion;
    setSearchQuery(query);
    if (!query.trim()) { setSearchResults(null); return; }
    try {
        const results = await backendSearch(query.trim());
        if (version === searchVersion) setSearchResults(results);
    } catch (error) {
        if (version === searchVersion) { setError(error); setSearchResults([]); }
    }
}
export function clearSearch(): void { ++searchVersion; setSearchQuery(""); setSearchResults(null); }

export function messageStatus(messageId: string, status: MessageStatus): void {
    setState("messages", (message) => message.id === messageId, "status", status);
}
