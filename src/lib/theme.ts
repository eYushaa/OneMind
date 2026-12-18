/**
 * Applies the settings document to the DOM.
 *
 * `documentElement` carries `data-theme`, `data-accent`, `data-density`,
 * `data-font-size` and `data-reduced-motion`. The CSS in
 * [`src/styles/themes.css`](src/styles/themes.css:1) keys off those attributes,
 * so this module is the only place that mutates them.
 */

import { BRANDING, accentDefinition } from "~/lib/branding";
import type { SettingsDocument } from "~/shared/settings";

/** The `data-theme` values understood by themes.css. */
export type ResolvedTheme = "light" | "dark" | "true-black";

const MEDIA_QUERY_DARK = "(prefers-color-scheme: dark)";
const MEDIA_QUERY_REDUCED = "(prefers-reduced-motion: reduce)";

/** Hex `#RRGGBB` -> `"R G B"` for `rgb(var(--accent-rgb) / 0.2)` usage. */
export function hexToRgbTriplet(hex: string): string {
    const value = hex.trim().replace(/^#/, "");
    const normalized =
        value.length === 3
            ? value
                .split("")
                .map((c) => c + c)
                .join("")
            : value;
    if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return "198 106 70";
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    return `${r} ${g} ${b}`;
}

/** Resolves `system`/`true-black` into the concrete palette to render. */
export function resolveTheme(
    mode: SettingsDocument["theme"],
    prefersDark: boolean,
): ResolvedTheme {
    switch (mode) {
        case "light":
            return "light";
        case "dark":
            return "dark";
        case "true-black":
            return "true-black";
        case "system":
        default:
            return prefersDark ? "dark" : "light";
    }
}

export interface ThemeApplyResult {
    resolvedTheme: ResolvedTheme;
    reducedMotion: boolean;
}

/**
 * Writes every appearance attribute. Called on boot and whenever settings
 * change. Returns what was actually applied so the store can expose it.
 */
export function applyTheme(
    settings: SettingsDocument,
    options?: { prefersDark?: boolean; prefersReducedMotion?: boolean },
): ThemeApplyResult {
    if (typeof document === "undefined") {
        return { resolvedTheme: "light", reducedMotion: false };
    }

    const prefersDark =
        options?.prefersDark ??
        (typeof window !== "undefined" &&
            window.matchMedia?.(MEDIA_QUERY_DARK).matches === true);

    const prefersReduced =
        options?.prefersReducedMotion ??
        (typeof window !== "undefined" &&
            window.matchMedia?.(MEDIA_QUERY_REDUCED).matches === true);

    const resolved = resolveTheme(settings.theme, prefersDark);
    const reducedMotion =
        settings.reducedMotion === "reduce" ||
        (settings.reducedMotion === "system" && prefersReduced);

    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePreference = settings.theme;
    root.dataset.accent = settings.accent in BRANDING.accents ? settings.accent : BRANDING.defaultAccent;
    root.dataset.density = settings.density;
    root.dataset.fontSize = settings.fontSize;
    root.dataset.reducedMotion = reducedMotion ? "reduce" : "allow";
    root.dataset.motion = reducedMotion ? "reduce" : "allow";
    root.dataset.brand = BRANDING.storageNamespace;

    // The accent is written as a raw triplet so alpha variants compose in CSS.
    const accent = accentDefinition(root.dataset.accent);
    const accentHex =
        settings.accent === "custom" && settings.customAccent
            ? settings.customAccent
            : resolved === "light"
                ? accent.light
                : accent.dark;

    root.style.setProperty("--accent", accentHex);
    root.style.setProperty("--accent-rgb", hexToRgbTriplet(accentHex));
    root.style.setProperty("--accent-strong", accent.strong);
    root.style.setProperty("--accent-strong-rgb", hexToRgbTriplet(accent.strong));

    return { resolvedTheme: resolved, reducedMotion };
}

/**
 * Subscribes to OS-level changes for `system` theme and `system` motion.
 * Returns an unsubscribe function.
 */
export function watchSystemPreferences(onChange: () => void): () => void {
    if (typeof window === "undefined" || !window.matchMedia) return () => { };
    const dark = window.matchMedia(MEDIA_QUERY_DARK);
    const motion = window.matchMedia(MEDIA_QUERY_REDUCED);
    const handler = () => onChange();
    dark.addEventListener("change", handler);
    motion.addEventListener("change", handler);
    return () => {
        dark.removeEventListener("change", handler);
        motion.removeEventListener("change", handler);
    };
}
