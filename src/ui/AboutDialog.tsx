import { Mark } from "~/ui/Mark";
/**
 * About panel: version, resolved paths and schema version.
 *
 * Every value comes from `get_app_info`, so it reports the running build rather
 * than a hand-maintained constant.
 */

import type { Component } from "solid-js";
import { Show, createResource } from "solid-js";
import { ExternalLink, HardDrive, Info, X } from "lucide-solid";

import { IconButton, KeyValueRow, Spinner } from "~/ui/primitives";
import { getAppInfo } from "~/lib/backend";
import { BRANDING } from "~/lib/branding";
import { formatBytes } from "~/lib/util";
import { aboutOpen, setAboutOpen } from "~/stores/ui";

export const AboutDialog: Component = () => {
    const [info] = createResource(getAppInfo);

    const close = () => setAboutOpen(false);

    return (
        <Show when={aboutOpen()}>
            <div
                class="om-palette-backdrop"
                onClick={(event) => {
                    if (event.target === event.currentTarget) close();
                }}
            >
                <div
                    class="om-palette"
                    role="dialog"
                    aria-modal="true"
                    aria-label="About"
                    style={{ width: "min(30rem, calc(100vw - var(--space-8)))" }}
                >
                    <div class="om-palette__search">
                        <Info size={16} stroke-width={1.75} style={{ color: "var(--text-muted)" }} />
                        <span style={{ flex: 1, "font-size": "0.875rem" }}>
                            About {BRANDING.name}
                        </span>
                        <IconButton label="Close" size="sm" onClick={close}>
                            <X size={14} stroke-width={2} />
                        </IconButton>
                    </div>

                    <div style={{ padding: "var(--space-7)", display: "flex", "flex-direction": "column", gap: "var(--space-6)" }}>
                        <div class="om-about__head">
                            <span class="om-about__mark" aria-hidden="true">
                                <Mark />
                            </span>
                            <div style={{ display: "flex", "flex-direction": "column", gap: "2px" }}>
                                <span class="type-title">{BRANDING.name}</span>
                                <span class="type-caption">{BRANDING.tagline}</span>
                            </div>
                        </div>

                        <p class="type-caption" style={{ "line-height": "1.6" }}>
                            {BRANDING.description}
                        </p>

                        <Show when={!info.error && info()} fallback={info.error ? <span class="type-caption">{String(info.error)}</span> : <Spinner />}>
                            {(value) => (
                                <div class="om-kv">
                                    <KeyValueRow label="Version">{value().version}</KeyValueRow>
                                    <KeyValueRow label="Identifier">{value().identifier}</KeyValueRow>
                                    <KeyValueRow label="Tauri">{value().tauriVersion}</KeyValueRow>
                                    <KeyValueRow label="Platform">
                                        {value().platform} · {value().arch}
                                    </KeyValueRow>
                                    <KeyValueRow label="Schema">v{value().schemaVersion}</KeyValueRow>
                                    <KeyValueRow label="Data directory">
                                        {value().dataDir}
                                    </KeyValueRow>
                                    <KeyValueRow label="Database">
                                        {value().databasePath}
                                    </KeyValueRow>
                                </div>
                            )}
                        </Show>

                        <div style={{ display: "flex", gap: "var(--space-4)" }}>
                            <Show when={BRANDING.website}>
                                {(url) => (
                                    <a class="om-btn om-btn--ghost" href={url()} target="_blank" rel="noreferrer">
                                        <ExternalLink size={13} stroke-width={1.75} />
                                        Website
                                    </a>
                                )}
                            </Show>
                            <Show when={BRANDING.repository}>
                                {(url) => (
                                    <a class="om-btn om-btn--ghost" href={url()} target="_blank" rel="noreferrer">
                                        <ExternalLink size={13} stroke-width={1.75} />
                                        Repository
                                    </a>
                                )}
                            </Show>
                            <span class="om-composer__spacer" />
                            <span class="om-chip">
                                <HardDrive size={11} stroke-width={1.75} />
                                local-first
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </Show>
    );
};

export { formatBytes };
