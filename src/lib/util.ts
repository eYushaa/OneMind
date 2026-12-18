/** Tiny helpers shared by components. No framework dependencies. */

/** Returns `value` when it is a non-empty string, otherwise `fallback`. */
export function nullsafe(
    value: string | null | undefined,
    fallback: string,
): string {
    return typeof value === "string" && value.length > 0 ? value : fallback;
}

/** Joins class names, dropping falsy entries. */
export function cx(...parts: (string | false | null | undefined)[]): string {
    return parts.filter(Boolean).join(" ");
}

/** `1234` -> `"1,234"`. */
export function formatNumber(value: number): string {
    return value.toLocaleString();
}

/** Truncates a path from the left so the leaf stays visible. */
export function shortenPath(path: string, maxLength = 42): string {
    if (path.length <= maxLength) return path;
    const separator = path.includes("\\") ? "\\" : "/";
    const parts = path.split(separator).filter(Boolean);
    if (parts.length <= 2) return `…${path.slice(-(maxLength - 1))}`;
    let tail = parts[parts.length - 1];
    for (let i = parts.length - 2; i >= 0; i -= 1) {
        const candidate = `${parts[i]}${separator}${tail}`;
        if (candidate.length + 2 > maxLength) break;
        tail = candidate;
    }
    return `…${separator}${tail}`;
}

/** Byte count as `KiB`/`MiB`. */
export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
    if (bytes < 1024 * 1024 * 1024)
        return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

/** Stable id generator for local, non-persisted UI keys. */
export function localId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
}

/** Clamps a number into a range. */
export function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** Milliseconds since the epoch, or `null` for a missing value. */
export function timestampOrNull(
    value: number | null | undefined,
): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}
