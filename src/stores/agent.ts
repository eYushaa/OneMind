/**
 * Agent capability store.
 *
 * Reports live provider/tool availability. Cancellation is delivered to the
 * Rust run's cancellation token; the UI never claims a run stopped before the
 * backend confirms its terminal state.
 */

import { createSignal } from "solid-js";

import { cancelRun as backendCancel, getAgentStatus, listTools } from "~/lib/backend";
import { BackendError } from "~/shared/types";
import type { AgentStatus, ToolDescriptor } from "~/shared/types";

const [status, setStatus] = createSignal<AgentStatus>({
    available: false,
    reason: "Checking backend capability…",
    registeredTools: 0,
    implementedTools: 0,
    activeRuns: 0,
});

const [tools, setTools] = createSignal<ToolDescriptor[]>([]);
const [lastError, setLastError] = createSignal<string | null>(null);
const [cancelRequested, setCancelRequested] = createSignal(false);

export { status, tools, lastError, cancelRequested };

export function agentAvailable(): boolean {
    return status().available;
}

export async function loadAgentStatus(): Promise<void> {
    try {
        const [reported, registry] = await Promise.all([
            getAgentStatus(),
            listTools(),
        ]);
        setStatus(reported);
        setTools(registry);
        setLastError(null);
    } catch (error) {
        setStatus({
            available: false,
            reason:
                error instanceof BackendError
                    ? `${error.kind}: ${error.message}`
                    : "The backend is unreachable.",
            registeredTools: 0,
            implementedTools: 0,
            activeRuns: 0,
        });
        if (error instanceof BackendError && error.kind !== "unavailable") {
            setLastError(error.message);
        }
    }
}

/** Requests cancellation for a run, or reports that no run is active. */
export async function requestCancel(runId?: string): Promise<{ cancelled: boolean; note: string }> {
    setCancelRequested(true);
    if (!runId) {
        return {
            cancelled: false,
            note: "No active agent run to cancel.",
        };
    }
    try {
        await backendCancel(runId);
        return { cancelled: true, note: `Cancellation requested for ${runId}.` };
    } catch (error) {
        return {
            cancelled: false,
            note:
                error instanceof BackendError && error.isNotImplemented
                    ? "No agent run is active."
                    : "Cancellation could not be delivered.",
        };
    }
}

export function resetCancel(): void {
    setCancelRequested(false);
}
