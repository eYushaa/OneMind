import { createMemo } from "solid-js";
import { createStore, produce } from "solid-js/store";

import {
    addModel as backendAddModel,
    credentialStorageStatus,
    deleteCredentialProfile as backendDeleteCredentialProfile,
    deleteModel as backendDeleteModel,
    deleteProvider as backendDeleteProvider,
    discoverModels as backendDiscoverModels,
    isTauriRuntime,
    listProviderKinds,
    listProviders,
    saveCredentialProfile as backendSaveCredentialProfile,
    saveProvider as backendSaveProvider,
    selectCredentialProfile as backendSelectCredentialProfile,
    testProvider as backendTestProvider,
    updateModel as backendUpdateModel,
} from "~/lib/backend";
import { loadAgentStatus } from "~/stores/agent";
import { settings, updateSettings } from "~/stores/settings";
import type {
    AddModelArgs,
    ModelDescriptor,
    SaveCredentialProfileArgs,
    ProviderDescriptor,
    ProviderWithModels,
    SaveProviderArgs,
    UpdateModelArgs,
} from "~/shared/types";
import type { ModelRole } from "~/shared/settings";

interface ProvidersState {
    discovery: Record<string, { loading: boolean; error: string | null }>;
    kinds: ProviderDescriptor[];
    items: ProviderWithModels[];
    loading: boolean;
    busyId: string | null;
    error: string | null;
    notice: string | null;
    credentialStorageAvailable: boolean | null;
}

const [state, setState] = createStore<ProvidersState>({
    discovery: {},
    kinds: [], items: [], loading: false, busyId: null, error: null, notice: null,
    credentialStorageAvailable: null,
});

export function providersState(): ProvidersState { return state; }

export const allModels = createMemo(() => state.items.flatMap((provider) => provider.models));
export const enabledModels = createMemo(() => allModels().filter((model) =>
    model.enabled && state.items.find((provider) => provider.id === model.providerId)?.enabled));
// A background response must never choose a different provider for the user's next message.
export const selectedModel = createMemo(() =>
    enabledModels().find((model) => model.id === settings().selectedModelId) ?? null);
export const selectedProvider = createMemo(() => {
    const model = selectedModel();
    return state.items.find((provider) => provider.id === (model?.providerId ?? settings().selectedProviderId)) ?? null;
});

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function replaceProvider(provider: ProviderWithModels): void {
    setState(produce((draft) => {
        const index = draft.items.findIndex((item) => item.id === provider.id);
        if (index < 0) draft.items.push(provider);
        else draft.items[index] = provider;
    }));
}

function replaceModel(model: ModelDescriptor): void {
    setState(produce((draft) => {
        const provider = draft.items.find((item) => item.id === model.providerId);
        if (!provider) return;
        const index = provider.models.findIndex((item) => item.id === model.id);
        if (index < 0) provider.models.push(model);
        else provider.models[index] = model;
    }));
}

export async function loadProviders(): Promise<void> {
    if (!isTauriRuntime()) {
        setState({ loading: false, error: "Provider management requires the desktop app.", credentialStorageAvailable: null });
        return;
    }
    setState({ loading: true, error: null });
    try {
        const [kinds, items, credentialAvailable] = await Promise.all([
            listProviderKinds(), listProviders(), credentialStorageStatus(),
        ]);
        setState({ kinds, items, credentialStorageAvailable: credentialAvailable, error: null });
        for (const item of items) refreshEnabledProvider(item.id);
    } catch (error) {
        setState("error", errorMessage(error));
    } finally {
        setState("loading", false);
    }
}

export async function saveProvider(args: SaveProviderArgs): Promise<ProviderWithModels | null> {
    setState({ busyId: args.id ?? "new", error: null, notice: null });
    try {
        // Do not retain the transient key in this store or copy it into settings.
        const saved = await backendSaveProvider(args);
        replaceProvider(saved);
        setState("notice", `${saved.displayName} saved.`);
        refreshEnabledProvider(saved.id, true);
        return saved;
    } catch (error) {
        setState("error", errorMessage(error));
        return null;
    } finally {
        setState("busyId", null);
    }
}

export async function deleteProvider(id: string): Promise<boolean> {
    const leadIds = new Set(allModels().filter(m => m.providerId === id).map(m => m.id));
    setState({ busyId: id, error: null });
    try {
        await backendDeleteProvider(id);
        const team = settings().team.filter(a => a.providerId !== id && !leadIds.has(a.orchestratorModelId ?? ""));
        if (team.length !== settings().team.length) await updateSettings({ team });
        pending.delete(id);
        setState(produce((draft) => { delete draft.discovery[id]; }));
        setState(produce((draft) => { draft.items = draft.items.filter((item) => item.id !== id); }));
        if (settings().selectedProviderId === id) await updateSettings({ selectedProviderId: null, selectedModelId: null });
        return true;
    } catch (error) {
        setState("error", errorMessage(error));
        return false;
    } finally {
        setState("busyId", null);
    }
}

export async function testProvider(id: string): Promise<number | null> {
    setState({ busyId: id, error: null, notice: null });
    try {
        const count = await backendTestProvider(id);
        setState("notice", `Connection succeeded. ${count} model${count === 1 ? "" : "s"} reported.`);
        return count;
    } catch (error) {
        setState("error", errorMessage(error));
        return null;
    } finally {
        setState("busyId", null);
    }
}

const pending = new Map<string, symbol>();

function refreshEnabledProvider(id: string, changed = false): void {
    const provider = state.items.find((item) => item.id === id);
    if (changed) {
        pending.delete(id);
        setState("discovery", id, { loading: false, error: null });
    }
    if (!provider?.enabled || ["bedrock", "azure-openai"].includes(provider.kind)) return;
    if (!provider.hasCredential && state.kinds.find((item) => item.kind === provider.kind)?.requiresCredentials) return;
    void discoverModels(id);
}

export async function discoverModels(id: string): Promise<ModelDescriptor[] | null> {
    if (pending.has(id)) return null;
    const request = Symbol();
    pending.set(id, request);
    setState("discovery", id, { loading: true, error: null });
    try {
        const models = await backendDiscoverModels(id);
        if (pending.get(id) !== request) return null;
        setState(produce((draft) => {
            const provider = draft.items.find((item) => item.id === id);
            if (provider) { provider.models = models; provider.status = "reachable"; }
        }));
        void loadAgentStatus();
        return models;
    } catch (error) {
        if (pending.get(id) === request) setState("discovery", id, "error", errorMessage(error));
        return null;
    } finally {
        if (pending.get(id) === request) {
            pending.delete(id);
            setState("discovery", id, "loading", false);
        }
    }
}

export async function addModel(args: AddModelArgs): Promise<ModelDescriptor | null> {
    setState({ busyId: args.providerId, error: null });
    try {
        const model = await backendAddModel(args);
        replaceModel(model);
        return model;
    } catch (error) {
        setState("error", errorMessage(error));
        return null;
    } finally {
        setState("busyId", null);
    }
}

export async function updateModel(args: UpdateModelArgs): Promise<ModelDescriptor | null> {
    setState({ busyId: args.id, error: null });
    try {
        const model = await backendUpdateModel(args);
        replaceModel(model);
        return model;
    } catch (error) {
        setState("error", errorMessage(error));
        return null;
    } finally {
        setState("busyId", null);
    }
}

export async function deleteModel(id: string): Promise<boolean> {
    setState({ busyId: id, error: null });
    try {
        await backendDeleteModel(id);
        setState(produce((draft) => {
            for (const provider of draft.items) provider.models = provider.models.filter((model) => model.id !== id);
        }));
        if (settings().selectedModelId === id) await updateSettings({ selectedModelId: null });
        return true;
    } catch (error) {
        setState("error", errorMessage(error));
        return false;
    } finally {
        setState("busyId", null);
    }
}

export async function selectModel(id: string): Promise<void> {
    const model = enabledModels().find((candidate) => candidate.id === id);
    if (!model) return;
    await updateSettings({ selectedModelId: model.id, selectedProviderId: model.providerId });
}

export async function assignModelRole(role: ModelRole, modelId: string | null): Promise<void> {
    await updateSettings({ roleAssignments: { ...settings().roleAssignments, [role]: modelId } });
}

export async function saveCredentialProfile(args: SaveCredentialProfileArgs): Promise<boolean> {
    setState({ busyId: args.providerId, error: null, notice: null });
    try {
        const profiles = await backendSaveCredentialProfile(args);
        setState(produce((draft) => {
            const provider = draft.items.find((item) => item.id === args.providerId);
            if (!provider) return;
            provider.credentialProfiles = profiles;
            const active = profiles.find((profile) => profile.isActive);
            provider.credentialProfileId = active?.id ?? null;
            provider.hasCredential = active?.hasCredential ?? false;
        }));
        setState("notice", "Credential profile saved in the OS credential store.");
        if (args.activate) refreshEnabledProvider(args.providerId, true);
        return true;
    } catch (error) {
        setState("error", errorMessage(error));
        return false;
    } finally { setState("busyId", null); }
}

export async function selectCredentialProfile(providerId: string, profileId: string): Promise<void> {
    setState({ busyId: providerId, error: null });
    try {
        const profiles = await backendSelectCredentialProfile(providerId, profileId);
        setState(produce((draft) => {
            const provider = draft.items.find((item) => item.id === providerId);
            if (!provider) return;
            provider.credentialProfiles = profiles;
            provider.credentialProfileId = profileId;
            provider.hasCredential = profiles.find((profile) => profile.id === profileId)?.hasCredential ?? false;
        }));
        refreshEnabledProvider(providerId, true);
    } catch (error) { setState("error", errorMessage(error)); }
    finally { setState("busyId", null); }
}

export async function deleteCredentialProfile(providerId: string, profileId: string): Promise<void> {
    setState({ busyId: providerId, error: null });
    try {
        const profiles = await backendDeleteCredentialProfile(providerId, profileId);
        setState(produce((draft) => {
            const provider = draft.items.find((item) => item.id === providerId);
            if (!provider) return;
            provider.credentialProfiles = profiles;
            const active = profiles.find((profile) => profile.isActive);
            provider.credentialProfileId = active?.id ?? null;
            provider.hasCredential = active?.hasCredential ?? false;
        }));
        refreshEnabledProvider(providerId, true);
    } catch (error) { setState("error", errorMessage(error)); }
    finally { setState("busyId", null); }
}

export function clearProviderMessages(): void { setState({ error: null, notice: null }); }
