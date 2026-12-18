/**
 * Bottom status bar.
 *
 * Every item is a real, clickable control bound to the store or the backend:
 * workspace, conversation counts, message/token totals, capability state,
 * schema version, persistence health and the selected model. Items that relate
 * to a later phase say so in their tooltip rather than pretending to be ready.
 */

import type { Component } from "solid-js";
import { Show, createResource, createMemo } from "solid-js";
import {
    AlertTriangle,
    Check,
    CircleAlert,
    Cpu,
    Database,
    Gauge,
    Hash,
    Layers,
    MessageSquare,
    ShieldAlert,
    Sparkles,
} from "lucide-solid";

import { getDiagnostics, getUsageSummary, isTauriRuntime } from "~/lib/backend";
import { formatBytes, nullsafe } from "~/lib/util";
import { formatNumber } from "~/lib/util";
import { status as agentStatus, tools } from "~/stores/agent";
import { conversationsState } from "~/stores/conversations";
import { selectedModel } from "~/stores/providers";
import { activeWorkspace } from "~/stores/workspaces";
import { pushToast, setPaletteOpen, setSurface } from "~/stores/ui";
import {
    settings,
    updateSettings,
} from "~/stores/settings";

export const StatusBar: Component = () => {
    const [usageResource] = createResource(
        () => isTauriRuntime() && [conversationsState().items.length, conversationsState().messages.length, conversationsState().activeRun?.status],
        () => getUsageSummary(),
    );
    const [diagnosticsResource] = createResource(isTauriRuntime, () => getDiagnostics());
    const usage = () => usageResource.error ? undefined : usageResource();
    const diagnostics = () => diagnosticsResource.error ? undefined : diagnosticsResource();

    const toolCount = createMemo(() => tools().length);
    const activeCount = createMemo(
        () => conversationsState().items.filter((c) => !c.archived).length,
    );

    const dbState = createMemo(() => {
        const value = diagnostics();
        if (!value) return "unknown" as const;
        if (!value.toolchainOk) return "error" as const;
        return "ok" as const;
    });

    return (
        <footer class="om-statusbar" aria-label="Status bar">
            {/* Workspace + model ------------------------------------------------ */}
            <button
                type="button"
                class="om-statusbar__item"
                title={activeWorkspace()?.rootPath ?? "No workspace selected"}
                onClick={() => setPaletteOpen(true)}
            >
                <Layers size={11} stroke-width={1.75} />
                <span>{nullsafe(activeWorkspace()?.name, "No workspace")}</span>
            </button>

            <button
                type="button"
                class="om-statusbar__item om-statusbar__model"
                title={selectedModel()?.displayName ?? "Open settings to manage models"}
                onClick={() => setSurface("settings")}
            >
                <Cpu size={11} stroke-width={1.75} />
                <span>{selectedModel()?.displayName ?? "No model"}</span>
            </button>

            <span class="om-statusbar__spacer" />

            {/* Counts ---------------------------------------------------------- */}
            <span
                class="om-statusbar__item"
                title={`${activeCount()} active conversations`}
            >
                <MessageSquare size={11} stroke-width={1.75} />
                <span class="om-statusbar__value">{formatNumber(activeCount())}</span>
            </span>

            <span
                class="om-statusbar__item"
                title="Messages stored in this database"
            >
                <Hash size={11} stroke-width={1.75} />
                <span class="om-statusbar__value">
                    {formatNumber(usage()?.messages ?? 0)}
                </span>
            </span>

            <span
                class="om-statusbar__item"
                title="Token usage is recorded once provider calls happen"
            >
                <Gauge size={11} stroke-width={1.75} />
                <span class="om-statusbar__value">
                    {formatNumber(
                        (usage()?.inputTokens ?? 0) + (usage()?.outputTokens ?? 0),
                    )}
                </span>
            </span>

            <span class="om-statusbar__spacer" />

            {/* Capability ------------------------------------------------------ */}
            <button
                type="button"
                class="om-statusbar__item"
                data-state={agentStatus().available ? "ok" : "warn"}
                title={agentStatus().reason}
                onClick={() =>
                    pushToast(
                        "info",
                        "Agent capability",
                        `${agentStatus().implementedTools} of ${agentStatus().registeredTools} tools implemented. ${agentStatus().reason}`,
                    )
                }
            >
                <Show
                    when={agentStatus().available}
                    fallback={<ShieldAlert size={11} stroke-width={1.75} />}
                >
                    <Check size={11} stroke-width={2} />
                </Show>
                <span>{agentStatus().available ? "Agent ready" : "No provider"}</span>
                <span class="om-statusbar__value">
                    {toolCount() > 0 ? `${toolCount()} tools` : ""}
                </span>
            </button>

            {/* Reduced motion indicator --------------------------------------- */}
            <Show when={settings().reducedMotion !== "allow"}>
                <button
                    type="button"
                    class="om-statusbar__item"
                    title="Motion preference — click to change"
                    onClick={() =>
                        void updateSettings({
                            reducedMotion:
                                settings().reducedMotion === "system" ? "reduce" : "system",
                        })
                    }
                >
                    <Sparkles size={11} stroke-width={1.75} />
                    <span>Motion: {settings().reducedMotion}</span>
                </button>
            </Show>

            {/* Persistence ----------------------------------------------------- */}
            <button
                type="button"
                class="om-statusbar__item"
                data-state={dbState() === "ok" ? "ok" : dbState()}
                title={
                    diagnostics()
                        ? `${diagnostics()!.databasePath} · ${formatBytes(diagnostics()!.databaseSizeBytes)}`
                        : diagnosticsResource.loading ? "Checking database…" : "Diagnostics unavailable"
                }
                onClick={() =>
                    pushToast(
                        dbState() === "ok" ? "success" : "warning",
                        "Local database",
                        diagnostics()
                            ? `${diagnostics()!.tableCounts.map((t) => `${t.table}:${t.count}`).join(" · ")}`
                            : "Diagnostics unavailable",
                    )
                }
            >
                <Show
                    when={dbState() === "ok"}
                    fallback={
                        dbState() === "unknown" ? (
                            <CircleAlert size={11} stroke-width={1.75} />
                        ) : (
                            <AlertTriangle size={11} stroke-width={1.75} />
                        )
                    }
                >
                    <Database size={11} stroke-width={1.75} />
                </Show>
                <span class="om-statusbar__value">
                    {diagnostics() ? `schema v${diagnostics()!.schemaVersion}` : diagnosticsResource.loading ? "…" : "Unavailable"}
                </span>
            </button>
        </footer>
    );
};
