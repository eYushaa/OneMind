/**
 * Single source of truth for product branding.
 *
 * Everything user-visible that names the product, links to it, or shows its
 * mark comes from here — swapping this object rebrands the app without touching
 * components. The window title and the Tauri bundle name are configured in
 * `src-tauri/tauri.conf.json`; keep `name` and `APPLICATION_IDENTIFIER` aligned.
 */

export interface AccentDefinition {
    /** Light-mode accent. */
    light: string;
    /** Dark-mode accent (brighter for contrast on dark surfaces). */
    dark: string;
    /** Hover/pressed emphasis. */
    strong: string;
    label: string;
}

export interface Branding {
    /** Product name as shown in the titlebar and empty state. */
    name: string;
    /** Short name for tight spaces (icon rail, task switcher). */
    shortName: string;
    /** Two-to-four character mark used when the logo image is unavailable. */
    monogram: string;
    /** One-line description used in About and onboarding. */
    tagline: string;
    /** Longer description for the bundle/about panel. */
    description: string;
    /** Website shown in About; empty string hides the row. */
    website: string;
    /** Repository shown in About; empty string hides the row. */
    repository: string;
    /** Tauri identifier; mirrors `identifier` in tauri.conf.json. */
    APPLICATION_IDENTIFIER: string;
    /** localStorage namespace so a rebrand never reads another app's state. */
    storageNamespace: string;
    /** Accent palettes offered in Settings › Appearance. */
    accents: Record<string, AccentDefinition>;
    /** Default accent key. */
    defaultAccent: string;
}

export const BRANDING: Branding = {
    name: "OneMind",
    shortName: "OneMind",
    monogram: "OM",
    tagline: "A calm, local-first agentic workspace.",
    description:
        "OneMind is a local-first agentic desktop workspace for working with models, tools, files and terminals — organised around conversations rather than tabs.",
    website: "",
    repository: "",
    APPLICATION_IDENTIFIER: "com.onemind.desktop",
    storageNamespace: "onemind",

    defaultAccent: "terracotta",

    /**
     * Accents tuned to sit calmly on both the warm light canvas (#FAF9F6) and the
     * dark room (#1C1C1B). Terracotta is the shipped default from §3.1.
     */
    accents: {
        terracotta: {
            light: "#C66A46",
            dark: "#E18A63",
            strong: "#A9522F",
            label: "Terracotta",
        },
        clay: {
            light: "#A85E4A",
            dark: "#D98C74",
            strong: "#8E4835",
            label: "Clay",
        },
        amber: {
            light: "#B07A2B",
            dark: "#E0A85C",
            strong: "#8F6020",
            label: "Amber",
        },
        moss: {
            light: "#5F7A4F",
            dark: "#8FAE7C",
            strong: "#4C6340",
            label: "Moss",
        },
        slate: {
            light: "#5A6570",
            dark: "#9AA6B2",
            strong: "#464F58",
            label: "Slate",
        },
    },
};

/** The display title for a document: `Conversation — OneMind`. */
export function windowTitle(conversationTitle?: string | null): string {
    const base = BRANDING.name;
    const title = conversationTitle?.trim();
    return title ? `${title} — ${base}` : base;
}

/** Resolves the accent palette entry, falling back to the default accent. */
export function accentDefinition(key: string): AccentDefinition {
    return (
        BRANDING.accents[key] ??
        BRANDING.accents[BRANDING.defaultAccent] ??
        Object.values(BRANDING.accents)[0]
    );
}

export const PROJECT_NAME = BRANDING.name;
