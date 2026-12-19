import { For, Show, createMemo, type Component } from "solid-js";
import { Plus, Trash2 } from "lucide-solid";
import { Button, Toggle } from "~/ui/primitives";
import { enabledModels, providersState, selectedModel } from "~/stores/providers";
import { settings, updateSettings } from "~/stores/settings";
import type { ProviderWithModels } from "~/shared/types";
import { ProviderMark } from "./ProviderMark";

export const AgentRoster: Component<{ provider: ProviderWithModels; lead: ReturnType<typeof selectedModel> }> = (props) => {
    const agents = createMemo(() => settings().team.filter(row => row.orchestratorModelId ? row.orchestratorModelId === props.lead?.id : row.providerId === props.provider.id));
    const models = createMemo(() => props.lead ? enabledModels() : props.provider.models.filter(model => model.enabled));
    const provider = (id: string) => providersState().items.find(p => p.id === id);
    const change = (id: string, patch: Partial<(ReturnType<typeof settings>["team"])[number]> | null) =>
        updateSettings({ team: settings().team.flatMap(row => row.id !== id ? [row] : patch ? [{...row, ...patch}] : []) });
    const add = () => {
        const model = models().find(m => m.id === props.lead?.id) ?? models()[0];
        if (!model) return;
        let index = agents().length + 1;
        while (agents().some(a => a.name === "Agent " + index)) index++;
        void updateSettings({ team: [...settings().team, { id: crypto.randomUUID(), name: "Agent " + index,
            modelId: model.id, enabled: true, providerId: model.providerId, orchestratorModelId: props.lead?.id }] });
    };
    return <section class="om-team">
        <div class="om-team__head"><strong>{props.lead ? "Agents" : "Provider agents"} · {agents().length}</strong>
            <Button size="sm" disabled={!models().length} icon={<Plus size={13} />} onClick={add}>Add agent</Button></div>
        <span class="type-caption">{props.lead
            ? "Choose a model for each agent. Tasks, file contents and replies can reach the selected providers. Each uses its own credentials and may charge separately."
            : "Select a chat model above to add agents from other providers. Provider agents are shared by all lead models here."}</span>
        <For each={agents()}>{agent => <div class="om-team__row">
            <ProviderMark kind={provider(agent.providerId)?.kind} />
            <input class="om-input" aria-label="Agent name" maxlength={60} value={agent.name}
                onChange={e => { const name = e.currentTarget.value.trim() || agent.name; e.currentTarget.value = name; void change(agent.id, {name}); }} />
            <div class="om-team__select" title={models().find(m => m.id === agent.modelId)?.modelKey}>
                <span>{provider(agent.providerId)?.displayName} · {models().find(m => m.id === agent.modelId)?.displayName ?? "Choose model"}</span>
                <select class="om-input" aria-label={agent.name + " model"} value={agent.modelId}
                onChange={e => {
                    const model = models().find(m => m.id === e.currentTarget.value);
                    if (model) void change(agent.id, { modelId: model.id, providerId: model.providerId,
                        orchestratorModelId: agent.orchestratorModelId ?? (model.providerId !== props.provider.id ? props.lead?.id : undefined) });
                }}>
                <Show when={!models().some(m => m.id === agent.modelId)}><option value="" selected disabled>Choose model</option></Show>
                <For each={models()}>{model => <option selected={agent.modelId === model.id} value={model.id}>{provider(model.providerId)?.displayName} · {model.displayName}</option>}</For>
                </select>
            </div>
            <Toggle checked={agent.enabled} onChange={enabled => void change(agent.id, {enabled})} label={agent.enabled ? "On" : "Off"} />
            <Button size="sm" variant="ghost" aria-label={"Remove " + agent.name} onClick={() => {
                if (!settings().confirmDestructiveActions || window.confirm("Remove " + agent.name + "?")) void change(agent.id,null);
            }}><Trash2 size={13} /></Button>
        </div>}</For>
    </section>;
};
