import { describe, expect, it, vi } from "vitest";
import {
    discoverModels, loadProviders, providersState, saveProvider, selectedModel, selectModel,
} from "~/stores/providers";

const fixture = vi.hoisted(() => ({
    provider: { id: "p", displayName: "Local", enabled: true, kind: "ollama", models: [] },
    models: [
        { id: "a", providerId: "p", enabled: true },
        { id: "b", providerId: "p", enabled: true },
        { id: "off", providerId: "p", enabled: false },
    ],
    fetch: vi.fn(),
    selection: { selectedModelId: null, selectedProviderId: null },
}));

// Solid's Node renderer evaluates memos once. Read the current snapshot on each assertion.
vi.mock("solid-js", async (original) => ({
    ...await original<typeof import("solid-js")>(),
    createMemo: (read: () => unknown) => read,
}));
vi.mock("~/stores/settings", () => ({
    settings: () => fixture.selection,
    updateSettings: (patch: object) => Object.assign(fixture.selection, patch),
}));
vi.mock("~/stores/agent", () => ({ loadAgentStatus: vi.fn() }));
vi.mock("~/lib/backend", () => ({
    isTauriRuntime: () => true,
    listProviderKinds: async () => [],
    credentialStorageStatus: async () => true,
    listProviders: async () => [
        { ...fixture.provider, models: [...fixture.models] },
        { ...fixture.provider, id: "disabled", enabled: false },
    ],
    saveProvider: async () => ({ ...fixture.provider }),
    discoverModels: fixture.fetch,
}));

describe("provider discovery", () => {
    it("fetches after saving and uses the user's explicit model and provider", async () => {
        fixture.fetch.mockResolvedValueOnce(fixture.models);
        await saveProvider(fixture.provider);
        expect(fixture.fetch).toHaveBeenCalledWith("p");
        expect(selectedModel()).toBeNull();
        await selectModel("b");
        expect(fixture.selection).toEqual({ selectedModelId: "b", selectedProviderId: "p" });
        await selectModel("off");
        expect(selectedModel()?.id).toBe("b");
    });

    it("loads enabled providers without blocking startup or dropping cached models on failure", async () => {
        fixture.fetch.mockClear();
        let reject!: (error: Error) => void;
        fixture.fetch.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
        await loadProviders();
        expect(providersState().discovery.p.loading).toBe(true);
        await discoverModels("p");
        expect(fixture.fetch).toHaveBeenCalledTimes(1);
        expect(fixture.fetch).toHaveBeenCalledWith("p");
        reject(new Error("offline"));
        await vi.waitFor(() => expect(providersState().discovery.p.error).toBe("offline"));
        expect(providersState().items[0].models).toHaveLength(3);
    });
});
