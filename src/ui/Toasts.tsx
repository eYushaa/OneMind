/** Transient notifications, anchored above the status bar. */

import type { Component, JSX } from "solid-js";
import { For, Match, Switch } from "solid-js";
import { AlertTriangle, Check, Info, X, XCircle } from "lucide-solid";

import { IconButton } from "~/ui/primitives";
import { dismissToast, toasts, type Toast } from "~/stores/ui";

const ICONS: Record<Toast["level"], () => JSX.Element> = {
    info: () => <Info size={14} stroke-width={1.75} />,
    success: () => <Check size={14} stroke-width={2} />,
    warning: () => <AlertTriangle size={14} stroke-width={1.75} />,
    error: () => <XCircle size={14} stroke-width={1.75} />,
};

const LEVEL_COLOR: Record<Toast["level"], string> = {
    info: "var(--info-text)",
    success: "var(--success-text)",
    warning: "var(--warning-text)",
    error: "var(--error-text)",
};

export const Toasts: Component = () => (
    <div class="om-toasts" aria-live="polite" aria-relevant="additions">
        <For each={toasts()}>
            {(toast) => (
                <div class="om-toast" data-level={toast.level} role="status">
                    <span
                        class="om-toast__icon"
                        style={{ color: LEVEL_COLOR[toast.level] }}
                    >
                        <Switch>
                            <Match when={toast.level === "success"}>{ICONS.success()}</Match>
                            <Match when={toast.level === "warning"}>{ICONS.warning()}</Match>
                            <Match when={toast.level === "error"}>{ICONS.error()}</Match>
                            <Match when={true}>{ICONS.info()}</Match>
                        </Switch>
                    </span>
                    <div class="om-toast__body">
                        <span>{toast.message}</span>
                        {toast.detail ? (
                            <span class="om-toast__detail">{toast.detail}</span>
                        ) : null}
                    </div>
                    <IconButton
                        label="Dismiss notification"
                        size="xs"
                        onClick={() => dismissToast(toast.id)}
                    >
                        <X size={12} stroke-width={2} />
                    </IconButton>
                </div>
            )}
        </For>
    </div>
);
