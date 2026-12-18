/** Pure helpers for coalescing high-frequency provider deltas. */

export interface TextDelta {
    messageId: string;
    text: string;
}

export class DeltaBatcher {
    private pending = new Map<string, string>();
    private timer: ReturnType<typeof setTimeout> | null = null;

    constructor(
        private readonly flush: (deltas: TextDelta[]) => void,
        private readonly intervalMs = 40,
    ) { }

    push(messageId: string, text: string): void {
        if (!text) return;
        this.pending.set(messageId, `${this.pending.get(messageId) ?? ""}${text}`);
        if (this.timer !== null) return;
        this.timer = setTimeout(() => this.drain(), this.intervalMs);
    }

    drain(): TextDelta[] {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        const deltas = [...this.pending].map(([messageId, text]) => ({ messageId, text }));
        this.pending.clear();
        if (deltas.length > 0) this.flush(deltas);
        return deltas;
    }

    dispose(): void {
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = null;
        this.pending.clear();
    }
}

export function appendTextPart(
    parts: import("~/shared/types").MessagePart[],
    messageId: string,
    text: string,
    now = Date.now(),
    kind: "text" | "reasoning" = "text",
): import("~/shared/types").MessagePart[] {
    const next = [...parts];
    const index = next.findIndex((part) => part.messageId === messageId && part.partType === kind);
    if (index < 0) {
        next.push({
            id: `stream-${kind}-${messageId}`,
            messageId,
            ordinal: kind === "text" ? 0 : -1,
            partType: kind,
            contentJson: JSON.stringify({ text }),
            createdAt: now,
        });
        return next;
    }
    let current = "";
    try {
        const parsed = JSON.parse(next[index].contentJson) as { text?: unknown };
        if (typeof parsed.text === "string") current = parsed.text;
    } catch {
        // Replace malformed local stream state with the valid incoming delta.
    }
    next[index] = { ...next[index], contentJson: JSON.stringify({ text: current + text }) };
    return next;
}
