import { describe, expect, it, vi } from "vitest";
import {
    clearSearch, conversationsState, loadConversations, openConversation,
    removeConversation, search, searchResults, sendPrompt, pendingQuestion, messageBody, messageReasoning, messageSources,
} from "~/stores/conversations";

const backend = vi.hoisted(() => {
    const chat = { id: "one", modelId: "model", providerId: "provider", mode: "ask" };
    let listener: ((event: any) => void) | null = null;
    return {
        listConversations: async () => [chat, { ...chat, id: "two" }],
        getConversation: async () => chat,
        listMessages: vi.fn().mockResolvedValue([]),
        listMessageParts: vi.fn().mockResolvedValue([]),
        latestConversationRun: vi.fn().mockResolvedValue(null),
        getRun: vi.fn().mockResolvedValue({ id: "run", status: "completed" }),
        answerQuestion: vi.fn(),
        getTaskPlan: async () => null,
        listRunEvents: vi.fn().mockResolvedValue([]),
        subscribeAgentEvents: async (handler: (event: any) => void) => {
            listener = handler;
            return () => { listener = null; };
        },
        receiveEvent: (event: any) => listener?.(event),
        startAgentRun: vi.fn(),
        createMessage: vi.fn(),
        deleteConversation: async () => {},
        searchConversations: vi.fn(),
    };
});
vi.mock("~/lib/backend", () => backend);
vi.mock("~/stores/providers", () => ({ selectedModel: () => ({ id: "model", providerId: "provider" }) }));
vi.mock("~/stores/settings", () => ({ settings: () => ({}) }));
vi.mock("~/stores/ui", () => ({ requestComposerInsert: vi.fn() }));

describe("conversation switching", () => {
    it("restores the current card and sends a typed answer without starting a second run", async () => {
        await loadConversations();
        backend.latestConversationRun.mockResolvedValueOnce("run");
        backend.getRun.mockResolvedValue({ id: "run", status: "waiting", state: "waiting-for-input" });
        backend.listRunEvents.mockResolvedValueOnce([
            { runId: "run", sequence: 1, payload: { type: "questionRequested", questionId: "first" } },
            { runId: "run", sequence: 2, payload: { type: "stateChanged", status: "waiting-for-input" } },
            { runId: "run", sequence: 3, payload: { type: "questionRequested", questionId: "second" } },
        ]);
        await openConversation("one");
        expect(pendingQuestion()?.questionId).toBe("second");
        await sendPrompt("Windows");
        expect(backend.answerQuestion).toHaveBeenCalledWith("second", "Windows");
        expect(backend.startAgentRun).not.toHaveBeenCalled();
        backend.getRun.mockResolvedValue({ id: "run", status: "completed" });
        await openConversation("two");
        expect(pendingQuestion()).toBeUndefined();
    });

    it("restores clickable web sources separately from the answer", async () => {
        const source = {number:1,title:"Example",url:"https://example.org/"};
        backend.listMessages.mockResolvedValueOnce([{id:"news",status:"complete",role:"assistant"}]);
        backend.listMessageParts.mockResolvedValueOnce([
            {messageId:"news",partType:"text",contentJson:JSON.stringify({text:"Answer [1]"})},
            {messageId:"news",partType:"web_sources",contentJson:JSON.stringify([source, {...source,url:"file:///ignored"}])},
            {messageId:"news",partType:"web_sources",contentJson:"invalid"}
        ]);
        await openConversation("one");
        const message = conversationsState().messages[0];
        expect(messageBody(message)).toBe("Answer [1]");
        expect(messageSources(message)).toEqual([source]);
    });

    it("keeps provider notes separate from the streamed answer", async () => {
        await loadConversations();
        backend.startAgentRun.mockResolvedValueOnce("run");
        backend.listMessages.mockResolvedValueOnce([{ id: "m", status: "streaming", role: "assistant" }]);
        backend.listRunEvents.mockResolvedValueOnce(["reasoningDelta", "textDelta", "textDelta"].map((type, i) =>
            ({ runId: "run", sequence: i + 1, payload: { type, text: ["thought", "hel", "lo"][i], messageId: "m" } })));
        await sendPrompt("hello");
        const message = conversationsState().messages[0];
        expect(messageBody(message)).toBe("hello");
        expect(messageReasoning(message)).toBe("thought");
    });

    it("keeps a fast reply and leaves the backend as the only writer of the prompt", async () => {
        await loadConversations();
        await openConversation("one");
        backend.startAgentRun.mockResolvedValueOnce("run");
        backend.listMessages.mockResolvedValueOnce([{ role: "user" }, { role: "assistant" }]);
        expect((await sendPrompt("hello")).started).toBe(true);
        expect(backend.createMessage).not.toHaveBeenCalled();
        expect(conversationsState().messages.map((message) => message.role)).toEqual(["user", "assistant"]);
        await removeConversation("one");
        expect(conversationsState().activeRun).toBeNull();
    });

    it("keeps a delayed run out of a different conversation", async () => {
        await loadConversations();
        await openConversation("one");
        let finish!: (run: string) => void;
        backend.startAgentRun.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        const pending = sendPrompt("hello");
        await openConversation("two");
        finish("run");
        expect((await pending).started).toBe(true);
        expect(conversationsState().activeId).toBe("two");
        expect(conversationsState().activeRun).toBeNull();
        expect(conversationsState().messages).toEqual([]);
    });

    it("keeps cleared search results empty after an in-flight query returns", async () => {
        backend.searchConversations.mockResolvedValueOnce([{ id: "one" }]);
        const pending = search("one");
        clearSearch();
        await pending;
        expect(searchResults()).toBeNull();
    });
});

describe("agent failure propagation", () => {
    const errorText = "operation timed out: provider 'Nvidia' did not return a response within 1m (model z-ai/glm-5.3-flash); it may be overloaded or unavailable";

    it("applies live failure details to the active run and message before any refresh", async () => {
        backend.latestConversationRun.mockReset();
        backend.latestConversationRun.mockResolvedValue(null);
        backend.listMessages.mockReset();
        backend.listMessages.mockResolvedValueOnce([]);
        backend.listMessageParts.mockReset();
        backend.listMessageParts.mockResolvedValueOnce([]);
        await loadConversations();
        await openConversation("one");

        const runningRun = {
            id: "run-fail", conversationId: "one", workspaceId: null, status: "running", state: "generating",
            goal: "Merhaba!", mode: "ask", modelId: "model", providerId: "provider", recoveryNote: null,
            errorMessage: null, createdAt: 1, updatedAt: 1,
        };
        const failedRun = { ...runningRun, status: "failed", state: "failed", errorMessage: errorText, updatedAt: 5 };
        const events = [
            { runId: "run-fail", sequence: 1, createdAt: 2, payload: { type: "messageUpdated", messageId: "m1", status: "streaming" } },
            { runId: "run-fail", sequence: 2, createdAt: 3, payload: { type: "textDelta", messageId: "m1", text: "partial" } },
            { runId: "run-fail", sequence: 3, createdAt: 4, payload: { type: "messageUpdated", messageId: "m1", status: "error", errorMessage: errorText } },
            { runId: "run-fail", sequence: 4, createdAt: 5, payload: { type: "stateChanged", status: "failed", errorMessage: errorText } },
        ];
        const storedMessage = {
            id: "m1", conversationId: "one", parentMessageId: null, role: "assistant", status: "error",
            authorLabel: "OneMind", modelId: "model", tokenInput: null, tokenOutput: null,
            errorMessage: errorText, metadataJson: "{}", createdAt: 2, updatedAt: 5,
        };
        let releaseEvents!: (events: unknown[]) => void;
        backend.startAgentRun.mockReset();
        backend.startAgentRun.mockResolvedValueOnce("run-fail");
        backend.getRun.mockReset();
        backend.getRun.mockResolvedValueOnce(runningRun).mockResolvedValueOnce(failedRun);
        backend.listRunEvents.mockReset();
        backend.listRunEvents.mockReturnValueOnce(new Promise((resolve) => { releaseEvents = resolve; }));
        backend.listMessages.mockResolvedValue([storedMessage]);
        backend.listMessageParts.mockResolvedValue([]);

        const pending = sendPrompt("Merhaba!");
        await vi.waitFor(() => expect(backend.listRunEvents).toHaveBeenCalledWith("run-fail"));
        expect(conversationsState().activeRun?.id).toBe("run-fail");

        for (const event of events) backend.receiveEvent(event);
        const liveMessage = conversationsState().messages.find((message) => message.id === "m1");
        expect(liveMessage?.status).toBe("error");
        expect(liveMessage?.errorMessage).toBe(errorText);
        expect(conversationsState().activeRun?.status).toBe("failed");
        expect(conversationsState().activeRun?.state).toBe("failed");
        expect(conversationsState().activeRun?.errorMessage).toBe(errorText);

        releaseEvents(events);
        expect((await pending).started).toBe(true);
        expect(conversationsState().events.map((event) => event.sequence)).toEqual([1, 2, 3, 4]);
        const restored = conversationsState().messages.find((message) => message.id === "m1");
        expect(restored?.status).toBe("error");
        expect(restored?.errorMessage).toBe(errorText);
    });

    it("restores failure details from the run record when legacy events carry no error text", async () => {
        backend.latestConversationRun.mockReset();
        backend.latestConversationRun.mockImplementation(async (conversationId: string) => conversationId === "two" ? "run-saved" : null);
        backend.getRun.mockReset();
        backend.getRun.mockResolvedValue({
            id: "run-saved", conversationId: "two", workspaceId: null, status: "failed", state: "failed",
            goal: "Merhaba!", mode: "ask", modelId: "model", providerId: "provider", recoveryNote: null,
            errorMessage: "provider rate limit: quota exhausted", createdAt: 1, updatedAt: 5,
        });
        backend.listRunEvents.mockReset();
        backend.listRunEvents.mockResolvedValue([
            { runId: "run-saved", sequence: 1, createdAt: 1, payload: { type: "stateChanged", status: "generating" } },
            { runId: "run-saved", sequence: 2, createdAt: 2, payload: { type: "messageUpdated", messageId: "m2", status: "error" } },
            { runId: "run-saved", sequence: 3, createdAt: 3, payload: { type: "stateChanged", status: "failed" } },
        ]);
        backend.listMessages.mockReset();
        backend.listMessages.mockResolvedValue([{
            id: "m2", conversationId: "two", parentMessageId: null, role: "assistant", status: "error",
            authorLabel: "OneMind", modelId: "model", tokenInput: null, tokenOutput: null,
            errorMessage: "provider rate limit: quota exhausted", metadataJson: "{}", createdAt: 2, updatedAt: 3,
        }]);
        backend.listMessageParts.mockReset();
        backend.listMessageParts.mockResolvedValue([]);

        await loadConversations();
        await openConversation("two");
        expect(conversationsState().activeRun?.status).toBe("failed");
        expect(conversationsState().activeRun?.errorMessage).toBe("provider rate limit: quota exhausted");
        expect(conversationsState().messages.find((message) => message.id === "m2")).toMatchObject({
            status: "error", errorMessage: "provider rate limit: quota exhausted",
        });
        expect(conversationsState().error).toBeNull();
    });
});
