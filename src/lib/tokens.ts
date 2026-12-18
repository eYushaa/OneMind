/**
 * Token estimation.
 *
 * A real tokenizer arrives with the context phase; until then the Context panel
 * needs *an* estimate. This is byte-based (≈4 bytes per token for English and
 * source code) and it is always labelled as an estimate wherever it is shown,
 * so the UI never presents it as a measured value.
 */

/** Conservative estimate: never returns 0 for non-empty input. */
export function estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.max(1, Math.ceil(text.length / 4));
}

/** Estimates the token cost of a message list. */
export function estimateMessagesTokens(
    messages: { role: string; body: string }[],
): number {
    // ~4 tokens of framing per message (role markers, separators).
    return messages.reduce(
        (total, message) => total + estimateTokens(message.body) + 4,
        0,
    );
}

export interface BudgetBreakdown {
    windowTokens: number;
    reservedOutput: number;
    reservedSystem: number;
    available: number;
    used: number;
    utilization: number;
    overBudget: boolean;
}

/** Mirrors `ContextBudget` in `src-tauri/src/context/budget.rs`. */
export function budgetBreakdown(
    used: number,
    windowTokens = 128_000,
    reservedOutput = 8_000,
    reservedSystem = 2_000,
): BudgetBreakdown {
    const available = Math.max(0, windowTokens - reservedOutput - reservedSystem);
    return {
        windowTokens,
        reservedOutput,
        reservedSystem,
        available,
        used,
        utilization:
            available <= 0 ? 1 : Math.min(1, Math.max(0, used / available)),
        overBudget: used > available,
    };
}

/** Human-readable token count: `1.2k`, `128k`. */
export function formatTokens(value: number): string {
    if (value < 1000) return String(value);
    if (value < 1_000_000) return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)}k`;
    return `${(value / 1_000_000).toFixed(1)}M`;
}
