import type { AgentEvent, ApprovalRequest } from "~/shared/types";

export type ActivityKind = "reading" | "creating" | "editing" | "terminal" | "search" | "web" | "memory" | "generic";

export interface ActivityItem {
    id: string;
    toolCallId: string;
    toolName: string;
    kind: ActivityKind;
    title: string;
    target: string;
    arguments: Record<string, unknown>;
    output: Record<string, unknown> | null;
    status: "running" | "complete" | "error";
    startedAt: number;
    durationMs: number | null;
}

export interface ActivityTimeline {
    items: ActivityItem[];
    approvals: ApprovalRequest[];
    resolvedApprovals: Record<string, { allow: boolean; scope: string }>;
    notices: { id: string; message: string; level: string }[];
    usage: { inputTokens: number; outputTokens: number; cachedTokens: number; costUsd: number; estimated: boolean } | null;
}

export const EMPTY_TIMELINE: ActivityTimeline = {
    items: [], approvals: [], resolvedApprovals: {}, notices: [], usage: null,
};

function text(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value : null;
}

export function activityFor(toolName: string, args: Record<string, unknown>): Pick<ActivityItem, "kind" | "title" | "target"> {
    const name = toolName.toLowerCase();
    const target = text(args.path) ?? text(args.filePath) ?? text(args.command) ?? text(args.query) ?? text(args.url) ?? text(args.pattern) ?? "";
    if (text(args.task) && text(args.model)) return {kind:"generic", title:toolName, target:String(args.task)};
    if (name === "web") return {kind:"web", title:args.action === "read" ? "Read page" : args.action === "news" ? "News search" : "Web search", target };
    if (name.includes("write") || name.includes("create")) return { kind: "creating", title: "Creating", target };
    if (name.includes("edit") || name.includes("patch") || name.includes("replace")) return { kind: "editing", title: "Editing", target };
    if (name.includes("read") || name.includes("list") || name.includes("file")) return { kind: "reading", title: "Reading", target };
    if (name.includes("terminal") || name.includes("shell") || name.includes("command") || name.includes("process")) return { kind: "terminal", title: "Terminal", target };
    if (name.includes("web") || name.includes("fetch") || name.includes("http")) return { kind: "web", title: "Web", target };
    if (name.includes("search") || name.includes("grep") || name.includes("find")) return { kind: "search", title: "Search", target };
    if (name.includes("memory") || name.includes("recall")) return { kind: "memory", title: "Memory", target };
    return { kind: "generic", title: toolName.replaceAll("_", " "), target };
}

export function reduceAgentEvent(timeline: ActivityTimeline, event: AgentEvent): ActivityTimeline {
    const payload = event.payload;
    switch (payload.type) {
        case "toolCallRequested": {
            const existing = timeline.items.find((item) => item.toolCallId === payload.toolCallId);
            if (existing) return timeline;
            return {
                ...timeline,
                items: [...timeline.items, {
                    id: payload.toolCallId,
                    toolCallId: payload.toolCallId,
                    toolName: payload.toolName,
                    ...activityFor(payload.toolName, payload.arguments),
                    arguments: payload.arguments,
                    output: null,
                    status: "running",
                    startedAt: event.createdAt,
                    durationMs: null,
                }],
            };
        }
        case "toolCallCompleted":
            return {
                ...timeline,
                items: timeline.items.map((item) => item.toolCallId === payload.toolCallId
                    ? { ...item, output: payload.output, status: payload.ok ? "complete" : "error", durationMs: payload.durationMs }
                    : item),
            };
        case "approvalRequested":
            return timeline.approvals.some((approval) => approval.id === payload.approval.id)
                ? timeline
                : { ...timeline, approvals: [...timeline.approvals, payload.approval] };
        case "approvalResolved":
            return {
                ...timeline,
                resolvedApprovals: { ...timeline.resolvedApprovals, [payload.approvalId]: { allow: payload.allow, scope: payload.scope } },
            };
        case "runNotice":
            return { ...timeline, notices: [...timeline.notices, { id: `${event.runId}-${event.sequence}`, message: payload.message, level: payload.level }] };
        case "usage":
            return { ...timeline, usage: { inputTokens: payload.inputTokens, outputTokens: payload.outputTokens, cachedTokens: payload.cachedTokens, costUsd: payload.costUsd, estimated: payload.estimated } };
        default:
            return timeline;
    }
}

export function buildActivityTimeline(events: AgentEvent[]): ActivityTimeline {
    return events.reduce(reduceAgentEvent, EMPTY_TIMELINE);
}

export function diffStats(output: Record<string, unknown> | null): { added: number; removed: number; diff: string | null } {
    if (!output) return { added: 0, removed: 0, diff: null };
    const candidate = text(output.diff) ?? text(output.unifiedDiff) ?? text(output.patch);
    if (!candidate) return { added: 0, removed: 0, diff: null };
    let added = 0;
    let removed = 0;
    for (const line of candidate.split("\n")) {
        if (line.startsWith("+++") || line.startsWith("---")) continue;
        if (line.startsWith("+")) added += 1;
        if (line.startsWith("-")) removed += 1;
    }
    return { added, removed, diff: candidate };
}

export function approvalArguments(value: string, fallback: Record<string, unknown>): Record<string, unknown> | null {
    try {
        const parsed = JSON.parse(value) as unknown;
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : fallback;
    } catch {
        return null;
    }
}

export function modelSelection<T extends { id: string; providerId: string; enabled: boolean }>(
    models: T[],
    selectedId: string | null,
): T | null {
    const enabled = models.filter((model) => model.enabled);
    return enabled.find((model) => model.id === selectedId) ?? enabled[0] ?? null;
}
