import { ProviderMark } from "../ProviderMark";
import type { Component } from "solid-js";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Check, Eye, Plus, RefreshCw, Star, Trash2, Wrench } from "lucide-solid";

import { Button, Chip, Notice, Spinner, Toggle } from "~/ui/primitives";
import {
    addModel, allModels, assignModelRole, deleteCredentialProfile, deleteModel, deleteProvider,
    discoverModels, enabledModels, loadProviders, providersState, saveCredentialProfile,
    saveProvider, selectCredentialProfile, selectModel, selectedModel, testProvider, updateModel,
} from "~/stores/providers";
import { settings, updateSettings } from "~/stores/settings";
import type { ModelRole } from "~/shared/settings";
import type { ProviderWithModels } from "~/shared/types";

const ROLES: { id: ModelRole; label: string }[] = [
    { id: "main", label: "Main" }, { id: "planning", label: "Planning" },
    { id: "review", label: "Review" },
];

export const ProvidersSection: Component = () => {
    const [editing, setEditing] = createSignal<ProviderWithModels | null>(null);
    const [adding, setAdding] = createSignal(false);
    return (
        <section class="om-settings__section">
            <div class="om-settings__section-head"><span class="om-settings__section-title">Providers</span><span class="om-settings__section-desc">Live provider connections. API keys go directly to the OS credential store and are never persisted in frontend settings.</span></div>
            <ProviderMessages />
            <Show when={providersState().credentialStorageAvailable === false}><Notice tone="warning">OS credential storage is unavailable. Providers requiring API keys cannot be configured securely.</Notice></Show>
            <div class="om-provider-actions"><Button variant="primary" icon={<Plus size={13} />} onClick={() => { setEditing(null); setAdding(true); }}>Add provider</Button><Button icon={<RefreshCw size={13} />} onClick={() => void loadProviders()}>Refresh</Button></div>
            <Show when={adding() || editing()}>
                <ProviderForm provider={editing()} onClose={() => { setAdding(false); setEditing(null); }} />
            </Show>
            <Show when={!providersState().loading} fallback={<Spinner />}>
                <Show when={providersState().items.length > 0} fallback={<div class="om-placeholder om-provider-empty"><span class="om-placeholder__title">No providers configured</span><span class="om-placeholder__detail">Add a hosted or local provider, then discover or register a model.</span></div>}>
                    <For each={providersState().items}>{(provider) => <ProviderCard provider={provider} onEdit={() => { setAdding(false); setEditing(provider); }} />}</For>
                </Show>
            </Show>
        </section>
    );
};

const ProviderMessages: Component = () => <><Show when={providersState().error}>{(message) => <Notice tone="error">{message()}</Notice>}</Show><Show when={providersState().notice}>{(message) => <Notice tone="info">{message()}</Notice>}</Show></>;

const ProviderForm: Component<{ provider: ProviderWithModels | null; onClose: () => void }> = (props) => {
    const preset = !props.provider && !providersState().items.length
        ? settings().providerConfigurations.find((item) =>
            item.id === settings().defaultProviderId && providersState().kinds.some((entry) => entry.kind === item.kind))
        : undefined;
    const [kind, setKind] = createSignal(props.provider?.kind ?? preset?.kind ?? providersState().kinds[0]?.kind ?? "openai");
    const descriptor = () => providersState().kinds.find((item) => item.kind === kind());
    const [name, setName] = createSignal(props.provider?.displayName ?? (preset?.kind === "openai-compatible" ? preset.displayName : ""));
    const [baseUrl, setBaseUrl] = createSignal(props.provider?.baseUrl ?? descriptor()?.defaultBaseUrl ?? preset?.baseUrl ?? "");
    const [apiKey, setApiKey] = createSignal("");
    const [enabled, setEnabled] = createSignal(props.provider?.enabled ?? true);
    const [isDefault, setIsDefault] = createSignal(props.provider?.isDefault ?? preset?.isDefault ?? false);
    const submit = async () => {
        const key = apiKey();
        try {
            const saved = await saveProvider({ id: props.provider?.id, kind: kind(), displayName: name().trim() || descriptor()?.displayName || kind(), baseUrl: baseUrl().trim() || null, enabled: enabled(), isDefault: isDefault(), apiKey: key || undefined });
            if (saved) props.onClose();
        } finally { setApiKey(""); }
    };
    return <div class="om-settings__card om-provider-form">
        <strong>{props.provider ? "Edit provider" : "Add provider"}</strong>
        <label class="om-form-field">
            <span>Provider type</span>
            <select class="om-input" value={kind()} disabled={Boolean(props.provider)}
                onChange={(event) => {
                    setKind(event.currentTarget.value);
                    setApiKey("");
                    setName("");
                    setBaseUrl(descriptor()?.defaultBaseUrl ?? "");
                }}>
                <For each={providersState().kinds}>
                    {(item) => <option value={item.kind}>{item.displayName}</option>}
                </For>
            </select>
        </label>
        <label class="om-form-field"><span>Display name</span><input class="om-input" value={name()} placeholder={descriptor()?.displayName ?? "Provider"} onInput={(event) => setName(event.currentTarget.value)} /></label>
        <label class="om-form-field"><span>Base URL</span><input class="om-input" type="url" value={baseUrl()} placeholder={descriptor()?.defaultBaseUrl ?? "https://…"} onInput={(event) => setBaseUrl(event.currentTarget.value)} /></label>
        <Show when={descriptor()?.requiresCredentials || props.provider?.hasCredential}><label class="om-form-field"><span>API key</span><input class="om-input" type="password" autocomplete="off" value={apiKey()} placeholder={props.provider?.hasCredential ? "••••••••  (leave blank to keep stored key)" : "Enter API key"} onInput={(event) => setApiKey(event.currentTarget.value)} /><small>Sent only with this save request; cleared from the form immediately afterward.</small></label></Show>
        <div class="om-provider-form__toggles"><Toggle checked={enabled()} onChange={setEnabled} label="Enabled" /><Toggle checked={isDefault()} onChange={setIsDefault} label="Default" /></div>
        <div class="om-provider-actions"><Button variant="primary" disabled={providersState().busyId !== null} onClick={() => void submit()}>Save provider</Button><Button variant="ghost" onClick={props.onClose}>Cancel</Button></div>
    </div>;
};

const ProviderTeam: Component<{ provider: ProviderWithModels }> = (props) => {
    const agents = createMemo(() => settings().team.filter(row => row.providerId === props.provider.id));
    const models = createMemo(() => props.provider.models.filter(model => model.enabled));
    const change = (id: string, patch: Partial<(ReturnType<typeof settings>["team"])[number]> | null) =>
        updateSettings({ team: settings().team.flatMap(row => row.id !== id ? [row] : patch ? [{...row, ...patch}] : []) });
    const add = () => {
        const model = models().find(m => m.id === selectedModel()?.id) ?? models()[0];
        if (!model) return;
        let index = agents().length + 1;
        while (agents().some(a => a.name === "Agent " + index)) index++;
        void updateSettings({ team: [...settings().team, { id: crypto.randomUUID(), name: "Agent " + index,
            modelId: model.id, enabled: true, providerId: props.provider.id }] });
    };
    return <section class="om-team">
        <div class="om-team__head"><strong>Agents · {agents().length}</strong>
            <Button size="sm" disabled={!models().length} icon={<Plus size={13} />} onClick={add}>Add agent</Button></div>
        <span class="type-caption">The lead model assigns roles. Agents can exchange messages and write assigned files in Agent mode, subject to workspace permissions. Each round uses this provider’s active key and can incur charges. Follow the conversation in Crew.</span>
        <For each={agents()}>{agent => <div class="om-team__row">
            <input class="om-input" aria-label="Agent name" maxlength={60} value={agent.name}
                onChange={e => { const name = e.currentTarget.value.trim() || agent.name; e.currentTarget.value = name; void change(agent.id, {name}); }} />
            <div class="om-team__select" title={models().find(m => m.id === agent.modelId)?.modelKey}>
                <span>{models().find(m => m.id === agent.modelId)?.displayName ?? "Choose model"}</span>
                <select class="om-input" aria-label={agent.name + " model"} value={agent.modelId}
                onChange={e => void change(agent.id, {modelId:e.currentTarget.value})}>
                <Show when={!models().some(m => m.id === agent.modelId)}><option value="" selected disabled>Choose model</option></Show>
                <For each={models()}>{model => <option selected={agent.modelId === model.id} value={model.id}>{model.displayName}</option>}</For>
                </select>
            </div>
            <Toggle checked={agent.enabled} onChange={enabled => void change(agent.id, {enabled})} label={agent.enabled ? "On" : "Off"} />
            <Button size="sm" variant="ghost" aria-label={"Remove " + agent.name} onClick={() => {
                if (!settings().confirmDestructiveActions || window.confirm("Remove " + agent.name + "?")) void change(agent.id,null);
            }}><Trash2 size={13} /></Button>
        </div>}</For>
    </section>;
};

const ProviderModelPicker: Component<{ provider: ProviderWithModels }> = (props) => {
    const [query, setQuery] = createSignal("");
    const discovery = () => providersState().discovery[props.provider.id];
    const matches = createMemo(() => {
        const term = query().trim().toLowerCase();
        return props.provider.models.filter((model) => model.enabled &&
            (!term || `${model.displayName} ${model.modelKey}`.toLowerCase().includes(term)));
    });
    const current = () => matches().find((model) => model.id === selectedModel()?.id);
    return <div class="om-form-field">
        <span>Chat model <Show when={discovery()?.loading}>· Loading models…</Show></span>
        <Show when={props.provider.models.length > 8}>
            <input class="om-input" type="search" aria-label={`Search ${props.provider.displayName} models`}
                placeholder="Search by name or model ID" value={query()}
                onInput={(event) => setQuery(event.currentTarget.value)} />
        </Show>
        <select class="om-input" aria-label={`${props.provider.displayName} chat model`}
            disabled={!matches().length} value={current()?.id ?? ""}
            onChange={(event) => {
                void selectModel(event.currentTarget.value);
                setQuery("");
            }}>
            <option value="" disabled>{matches().length ? "Choose a model" : query() ? "No matching models" :
                discovery()?.loading ? "Loading models…" : "No enabled models"}</option>
            <For each={matches()}>{(model) => <option value={model.id} selected={current()?.id === model.id}>
                {model.displayName}{model.displayName !== model.modelKey ? ` · ${model.modelKey}` : ""}
            </option>}</For>
        </select>
        <Show when={discovery()?.error}>{(error) =>
            <Notice tone="error">Could not refresh models. {error()}</Notice>
        }</Show>
    </div>;
};

const ProviderCard: Component<{ provider: ProviderWithModels; onEdit: () => void }> = (props) => {
    const [addingProfile, setAddingProfile] = createSignal(false);
    const [profileLabel, setProfileLabel] = createSignal("");
    const [profileKey, setProfileKey] = createSignal("");
    const addProfile = async () => {
        const key = profileKey();
        try {
            const saved = await saveCredentialProfile({
                providerId: props.provider.id,
                label: profileLabel().trim() || `Profile ${props.provider.credentialProfiles.length + 1}`,
                apiKey: key || undefined,
                activate: true,
            });
            if (saved) { setProfileLabel(""); setAddingProfile(false); }
        } finally { setProfileKey(""); }
    };
    return <article class="om-provider-card">
        <header><span class="om-provider-badge"><ProviderMark kind={props.provider.kind} /></span><div><strong>{props.provider.displayName}</strong><span>{props.provider.baseUrl}</span></div><Chip tone={props.provider.status === "reachable" ? "success" : "default"}>{props.provider.status}</Chip></header>
        <div class="om-provider-card__meta"><Chip>{props.provider.kind}</Chip><Chip>{props.provider.models.length} models</Chip><Show when={props.provider.hasCredential}><Chip tone="success">key stored</Chip></Show><Show when={providersState().kinds.find((kind) => kind.kind === props.provider.kind)?.isLocal}><Chip>local</Chip></Show></div>
        <Show when={props.provider.enabled}><ProviderModelPicker provider={props.provider} /><ProviderTeam provider={props.provider} /></Show>
        <div class="om-credential-profiles">
            <span class="type-overline">Credential profiles</span>
            <For each={props.provider.credentialProfiles}>{(profile) => <div class="om-credential-profile">
                <button type="button" class="om-credential-profile__select" data-active={profile.isActive ? "true" : undefined} onClick={() => void selectCredentialProfile(props.provider.id, profile.id)}><strong>{profile.label}</strong><span>{profile.isActive ? "Active" : "Use profile"} · {profile.hasCredential ? "OS key stored" : "No key"}</span></button>
                <Button size="sm" variant="ghost" aria-label={`Delete credential profile ${profile.label}`} onClick={() => { if (!settings().confirmDestructiveActions || window.confirm("Delete this item?")) void deleteCredentialProfile(props.provider.id, profile.id); }}><Trash2 size={12} /></Button>
            </div>}</For>
            <Show when={addingProfile()} fallback={<Button size="sm" icon={<Plus size={12} />} onClick={() => setAddingProfile(true)}>Add credential profile</Button>}>
                <div class="om-credential-profile__form">
                    <input class="om-input" aria-label="Credential profile label" placeholder="Profile label" value={profileLabel()} onInput={(event) => setProfileLabel(event.currentTarget.value)} />
                    <input class="om-input" type="password" autocomplete="off" aria-label="Credential profile API key" placeholder="API key (never stored in settings)" value={profileKey()} onInput={(event) => setProfileKey(event.currentTarget.value)} />
                    <div class="om-provider-actions"><Button size="sm" variant="primary" onClick={() => void addProfile()}>Save securely</Button><Button size="sm" variant="ghost" onClick={() => { setAddingProfile(false); setProfileKey(""); }}>Cancel</Button></div>
                </div>
            </Show>
        </div>
        <div class="om-provider-actions"><Button size="sm" onClick={props.onEdit}>Edit</Button><Button size="sm" disabled={providersState().busyId === props.provider.id} onClick={() => void testProvider(props.provider.id)}>Test</Button><Button size="sm" disabled={!props.provider.enabled || providersState().discovery[props.provider.id]?.loading} onClick={() => void discoverModels(props.provider.id)}>Refresh models</Button><Button size="sm" variant="danger" icon={<Trash2 size={12} />} onClick={() => { if (!settings().confirmDestructiveActions || window.confirm("Delete this item?")) void deleteProvider(props.provider.id); }}>Delete</Button></div>
    </article>;
};

export const ModelsSection: Component = () => {
    const [providerId, setProviderId] = createSignal("");
    const [modelKey, setModelKey] = createSignal("");
    const [contextWindow, setContextWindow] = createSignal("");
    const [maxOutput, setMaxOutput] = createSignal("");
    const [inputPrice, setInputPrice] = createSignal("");
    const [outputPrice, setOutputPrice] = createSignal("");
    const [tools, setTools] = createSignal(true);
    const [vision, setVision] = createSignal(false);
    const [search, setSearch] = createSignal("");
    const [limit, setLimit] = createSignal(25);
    const models = createMemo(() => {
        const term = search().trim().toLowerCase();
        return allModels().filter((model) => !term || `${model.displayName} ${model.modelKey}`.toLowerCase().includes(term));
    });
    const add = async () => {
        if (!providerId() || !modelKey().trim()) return;
        const created = await addModel({ providerId: providerId(), modelKey: modelKey().trim(), contextWindow: contextWindow() ? Number(contextWindow()) : null, maxOutputTokens: maxOutput() ? Number(maxOutput()) : null, inputPricePerMtok: inputPrice() ? Number(inputPrice()) : null, outputPricePerMtok: outputPrice() ? Number(outputPrice()) : null, supportsTools: tools(), supportsVision: vision() });
        if (created) { setModelKey(""); setContextWindow(""); setMaxOutput(""); }
    };
    return <section class="om-settings__section">
        <div class="om-settings__section-head"><span class="om-settings__section-title">Models</span><span class="om-settings__section-desc">Select the active model, manage capabilities and pricing, and assign optional role overrides. Empty roles use Main.</span></div>
        <ProviderMessages />
        <div class="om-settings__card"><strong>Add a model manually</strong><div class="om-model-form">
            <select class="om-input" aria-label="Model provider" value={providerId()} onChange={(event) => setProviderId(event.currentTarget.value)}><option value="">Choose provider</option><For each={providersState().items}>{(provider) => <option value={provider.id}>{provider.displayName}</option>}</For></select>
            <input class="om-input" aria-label="Model key" placeholder="model-key" value={modelKey()} onInput={(event) => setModelKey(event.currentTarget.value)} />
            <input class="om-input" type="number" aria-label="Context window" placeholder="Context window" value={contextWindow()} onInput={(event) => setContextWindow(event.currentTarget.value)} />
            <input class="om-input" type="number" aria-label="Maximum output tokens" placeholder="Max output tokens" value={maxOutput()} onInput={(event) => setMaxOutput(event.currentTarget.value)} />
            <input class="om-input" type="number" step="any" aria-label="Input price per million tokens" placeholder="Input $ / Mtok" value={inputPrice()} onInput={(event) => setInputPrice(event.currentTarget.value)} />
            <input class="om-input" type="number" step="any" aria-label="Output price per million tokens" placeholder="Output $ / Mtok" value={outputPrice()} onInput={(event) => setOutputPrice(event.currentTarget.value)} />
        </div><div class="om-provider-form__toggles"><Toggle checked={tools()} onChange={setTools} label="Tools" /><Toggle checked={vision()} onChange={setVision} label="Vision" /><Button variant="primary" icon={<Plus size={13} />} disabled={!providerId() || !modelKey().trim()} onClick={() => void add()}>Add model</Button></div></div>
        <input type="search" class="om-input" aria-label="Search models" placeholder="Search by name or model ID"
            value={search()} onInput={(event) => { setSearch(event.currentTarget.value); setLimit(25); }} />
        <Show when={models().length > 0} fallback={<div class="om-placeholder om-provider-empty"><span class="om-placeholder__title">{search() ? "No matching models" : "No models registered"}</span></div>}>
            <For each={models().slice(0, limit())}>{(model) => <article class="om-model-card" data-selected={selectedModel()?.id === model.id ? "true" : undefined}>
                <header><button type="button" class="om-model-card__star" aria-label={model.favorite ? "Remove favorite" : "Add favorite"} onClick={() => void updateModel({ id: model.id, favorite: !model.favorite })}><Star size={14} fill={model.favorite ? "currentColor" : "none"} /></button><div><strong>{model.displayName}</strong><span class="type-mono">{model.modelKey}</span></div><Show when={selectedModel()?.id === model.id}><Chip tone="accent" icon={<Check size={10} />}>selected</Chip></Show></header>
                <div class="om-provider-card__meta"><Chip>{model.contextWindow ? `${model.contextWindow.toLocaleString()} context` : "context unknown"}</Chip><Show when={model.supportsTools}><Chip icon={<Wrench size={10} />}>tools</Chip></Show><Show when={model.supportsVision}><Chip icon={<Eye size={10} />}>vision</Chip></Show><Show when={model.isLocal}><Chip>local</Chip></Show></div>
                <div class="om-model-card__pricing"><label>Input $/Mtok<input class="om-input" type="number" step="any" value={model.inputPricePerMtok ?? ""} onChange={(event) => void updateModel({ id: model.id, inputPricePerMtok: event.currentTarget.value ? Number(event.currentTarget.value) : null })} /></label><label>Output $/Mtok<input class="om-input" type="number" step="any" value={model.outputPricePerMtok ?? ""} onChange={(event) => void updateModel({ id: model.id, outputPricePerMtok: event.currentTarget.value ? Number(event.currentTarget.value) : null })} /></label></div>
                <div class="om-provider-actions"><Button size="sm" variant={selectedModel()?.id === model.id ? "primary" : "secondary"} disabled={!enabledModels().some((item) => item.id === model.id)} onClick={() => void selectModel(model.id)}>Use</Button><Toggle checked={model.enabled} onChange={(enabled) => void updateModel({ id: model.id, enabled })} label="Enabled" /><Button size="sm" variant="danger" onClick={() => { if (!settings().confirmDestructiveActions || window.confirm("Delete this item?")) void deleteModel(model.id); }}>Delete</Button></div>
            </article>}</For>
            <Show when={models().length > limit()}>
                <Button onClick={() => setLimit((count) => count + 25)}>Show more ({models().length - limit()} remaining)</Button>
            </Show>
        </Show>
        <div class="om-settings__subgroup"><span class="type-overline">Role assignments</span><For each={ROLES}>{(role) => <label class="om-role-row"><span>{role.label}<small>{role.id === "main" ? "Default for runs" : "Empty uses Main"}</small></span><select class="om-input" value={settings().roleAssignments[role.id] ?? ""} onChange={(event) => void assignModelRole(role.id, event.currentTarget.value || null)}><option value="">{role.id === "main" ? "Use selected model" : "Use Main"}</option><For each={enabledModels()}>{(model) => <option value={model.id}>{model.displayName}</option>}</For></select></label>}</For></div>
    </section>;
};
