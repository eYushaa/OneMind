/**
 * Time-bucket helpers for the sidebar conversation groups.
 *
 * The buckets are fixed by the spec: Today / Yesterday / Previous 7 days /
 * Previous 30 days / Older. Buckets are computed from local midnight, not from
 * "24 hours ago", so a conversation does not jump groups mid-afternoon.
 */

export type ConversationBucket =
    | "today"
    | "yesterday"
    | "previous-7-days"
    | "previous-30-days"
    | "older";

export const BUCKET_ORDER: ConversationBucket[] = [
    "today",
    "yesterday",
    "previous-7-days",
    "previous-30-days",
    "older",
];

export const BUCKET_LABELS: Record<ConversationBucket, string> = {
    today: "Today",
    yesterday: "Yesterday",
    "previous-7-days": "Previous 7 days",
    "previous-30-days": "Previous 30 days",
    older: "Older",
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight at the start of the local day containing `timestamp`. */
export function startOfDay(timestamp: number): number {
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
}

/** Which sidebar group a timestamp belongs to, relative to `now`. */
export function bucketFor(
    timestamp: number,
    now: number = Date.now(),
): ConversationBucket {
    const today = startOfDay(now);
    if (timestamp >= today) return "today";
    if (timestamp >= today - DAY_MS) return "yesterday";
    if (timestamp >= today - 6 * DAY_MS) return "previous-7-days";
    if (timestamp >= today - 29 * DAY_MS) return "previous-30-days";
    return "older";
}

export function groupByBucket<T>(
    items: readonly T[],
    timestampOf: (item: T) => number,
    now: number = Date.now(),
): { bucket: ConversationBucket; items: T[] }[] {
    const buckets = new Map<ConversationBucket, T[]>();
    for (const item of items) {
        const bucket = bucketFor(timestampOf(item), now);
        const list = buckets.get(bucket);
        if (list) {
            list.push(item);
        } else {
            buckets.set(bucket, [item]);
        }
    }
    return BUCKET_ORDER.filter((bucket) => buckets.has(bucket)).map((bucket) => ({
        bucket,
        items: buckets.get(bucket) ?? [],
    }));
}

/** Compact relative label used in the conversation list ("2h", "3d", "Mar 4"). */
export function relativeShortTime(
    timestamp: number,
    now: number = Date.now(),
): string {
    const delta = now - timestamp;
    if (delta < 60_000) return "now";
    if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m`;
    if (delta < DAY_MS) return `${Math.floor(delta / 3_600_000)}h`;
    if (delta < 7 * DAY_MS) return `${Math.floor(delta / DAY_MS)}d`;
    return new Date(timestamp).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
    });
}

/** Long form used in tooltips and the status bar. */
export function relativeLongTime(
    timestamp: number,
    now: number = Date.now(),
): string {
    const delta = Math.abs(now - timestamp);
    const minutes = Math.round(delta / 60_000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days} d ago`;
    return new Date(timestamp).toLocaleDateString();
}

/** Greeting used by the conversation empty state, based on local hour. */
export function greetingForHour(hour: number = new Date().getHours()): string {
    if (hour < 5) return "Still up?";
    if (hour < 12) return "Good morning.";
    if (hour < 18) return "Good afternoon.";
    if (hour < 22) return "Good evening.";
    return "Good night.";
}

/** `1,234` with a locale-independent grouping used in the status bar. */
export function formatCount(value: number): string {
    return value.toLocaleString();
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
    if (bytes < 1024 * 1024 * 1024)
        return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}
