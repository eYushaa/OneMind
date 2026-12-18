import { describe, expect, it, vi } from "vitest";
import {
    clearSearch, conversationsState, loadConversations, openConversation,
    removeConversation, search, searchResults, sendPrompt, pendingQuestion, messageBody, messageReasoning, messageSources,
} from "~/stores/conversations";

const backend = vi.hoisted(() => {
    const chat = { id: "one", modelId: "model", providerId: "provider", mode: "ask" };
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
        subscribeAgentEvents: async () => () => {},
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
