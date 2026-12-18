/**
 * Small, dependency-free UI primitives.
 *
 * Deliberately unopinionated: each component maps to the class names in
 * [`src/styles/app.css`](src/styles/app.css:1) and nothing more, so the styling
 * stays reviewable in one place. Icons come from Lucide (`lucide-solid`); no
 * emoji are used anywhere in the UI.
 */

import type { Component, JSX } from "solid-js";
import { For, Show, createSignal, splitProps } from "solid-js";

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;

/* ---------------------------------------------------------------- Button */

export interface ButtonProps
    extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: "primary" | "secondary" | "ghost" | "danger" | "danger-solid";
    size?: "sm" | "md";
    icon?: JSX.Element;
    /** Rendered after the label. */
    trailing?: JSX.Element;
}

export const Button: Component<ButtonProps> = (props) => {
    const [local, rest] = splitProps(props, [
        "variant",
        "size",
        "icon",
        "trailing",
        "class",
        "children",
    ]);
    return (
        <button
            type="button"
            {...rest}
            class={`om-btn om-btn--${local.variant ?? "secondary"} ${local.class ?? ""}`}
            data-size={local.size ?? "md"}
        >
            {local.icon}
            {local.children}
            {local.trailing}
        </button>
    );
};

/* ------------------------------------------------------------ IconButton */

export interface IconButtonProps
    extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
    label: string;
    size?: "sm" | "md" | "xs";
    active?: boolean;
    /** Renders a styled tooltip instead of relying on `title`. */
    tooltip?: boolean;
}

export const IconButton: Component<IconButtonProps> = (props) => {
    const [local, rest] = splitProps(props, [
        "label",
        "size",
        "active",
        "tooltip",
        "class",
        "children",
    ]);
    const sizeClass =
        local.size === "sm"
            ? "om-icon-btn--sm"
            : local.size === "xs"
                ? "om-icon-btn--xs"
                : "";
    return (
        <button
            type="button"
            {...rest}
            aria-label={local.label}
            title={local.tooltip ? undefined : local.label}
            data-active={local.active ? "true" : undefined}
            class={`om-icon-btn ${sizeClass} ${local.class ?? ""}`}
        >
            {local.children}
            <Show when={local.tooltip}>
                <span class="om-tooltip" role="tooltip">
                    {local.label}
                </span>
            </Show>
        </button>
    );
};

/* ---------------------------------------------------------------- Toggle */

export interface ToggleProps {
    checked: boolean;
    onChange: (next: boolean) => void;
    label?: string;
    id?: string;
    disabled?: boolean;
}

export const Toggle: Component<ToggleProps> = (props) => (
    <label class="om-toggle" for={props.id}>
        <input
            id={props.id}
            type="checkbox"
            checked={props.checked}
            disabled={props.disabled}
            aria-label={props.label}
            onChange={(event) => props.onChange(event.currentTarget.checked)}
        />
        <span class="om-toggle__track" aria-hidden="true">
            <span class="om-toggle__thumb" />
        </span>
        <Show when={props.label}>
            <span class="type-body">{props.label}</span>
        </Show>
    </label>
);

/* ------------------------------------------------------------ Segmented */

export interface SegmentedOption<T extends string> {
    value: T;
    label: string;
    icon?: JSX.Element;
    title?: string;
}

export interface SegmentedProps<T extends string> {
    options: readonly SegmentedOption<T>[];
    value: T;
    onChange: (value: T) => void;
    ariaLabel?: string;
}

export function Segmented<T extends string>(
    props: SegmentedProps<T>,
): JSX.Element {
    return (
        <div class="om-segmented" role="group" aria-label={props.ariaLabel}>
            <For each={props.options}>
                {(option) => (
                    <button
                        type="button"
                        class="om-segmented__option"
                        data-active={option.value === props.value ? "true" : undefined}
                        title={option.title}
                        aria-pressed={option.value === props.value}
                        onClick={() => props.onChange(option.value)}
                    >
                        {option.icon}
                        {option.label}
                    </button>
                )}
            </For>
        </div>
    );
}

/* -------------------------------------------------------------- SearchInput */

export interface SearchInputProps {
    value: string;
    onInput: (value: string) => void;
    placeholder?: string;
    icon?: JSX.Element;
    onKeyDown?: (
        event: KeyboardEvent & { currentTarget: HTMLInputElement },
    ) => void;
    autofocus?: boolean;
    class?: string;
}

export const SearchInput: Component<SearchInputProps> = (props) => (
    <div class={`om-search ${props.class ?? ""}`}>
        <Show when={props.icon}>
            <span class="om-search__icon">{props.icon}</span>
        </Show>
        <input
            class="om-input"
            type="search"
            spellcheck={false}
            autocomplete="off"
            value={props.value}
            placeholder={props.placeholder}
            autofocus={props.autofocus}
            onInput={(event) => props.onInput(event.currentTarget.value)}
            onKeyDown={props.onKeyDown}
        />
    </div>
);

/* ------------------------------------------------------------------ Chip */

export interface ChipProps extends JSX.HTMLAttributes<HTMLSpanElement> {
    tone?: "default" | "accent" | "success" | "warning" | "error";
    icon?: JSX.Element;
}

export const Chip: Component<ChipProps> = (props) => {
    const [local, rest] = splitProps(props, ["tone", "icon", "class", "children"]);
    return (
        <span
            {...rest}
            class={`om-chip ${local.tone && local.tone !== "default" ? `om-chip--${local.tone}` : ""} ${local.class ?? ""}`}
        >
            {local.icon}
            {local.children}
        </span>
    );
};

/* --------------------------------------------------------------- Notice */

export interface NoticeProps extends DivProps {
    tone?: "default" | "info" | "warning" | "error";
    icon?: JSX.Element;
}

export const Notice: Component<NoticeProps> = (props) => {
    const [local, rest] = splitProps(props, ["tone", "icon", "class", "children"]);
    const toneClass =
        local.tone && local.tone !== "default" ? `om-notice--${local.tone}` : "";
    return (
        <div {...rest} class={`om-notice ${toneClass} ${local.class ?? ""}`}>
            <Show when={local.icon}>
                <span class="om-notice__icon">{local.icon}</span>
            </Show>
            <div>{local.children}</div>
        </div>
    );
};

/* ------------------------------------------------------------ Placeholder */

export interface PlaceholderProps {
    icon?: JSX.Element;
    title: string;
    detail?: string;
    /** Honest capability note, e.g. "Available in a later phase". */
    badge?: string;
    action?: JSX.Element;
}

export const Placeholder: Component<PlaceholderProps> = (props) => (
    <div class="om-placeholder">
        <Show when={props.icon}>
            <span class="om-placeholder__icon">{props.icon}</span>
        </Show>
        <span class="om-placeholder__title">{props.title}</span>
        <Show when={props.detail}>
            <span class="om-placeholder__detail">{props.detail}</span>
        </Show>
        <Show when={props.badge}>
            <span class="om-placeholder__badge">{props.badge}</span>
        </Show>
        {props.action}
    </div>
);

/* --------------------------------------------------------------- Spinner */

export const Spinner: Component<{ class?: string }> = (props) => (
    <span class={`om-spinner ${props.class ?? ""}`} aria-hidden="true" />
);

/* ----------------------------------------------------------- KeyValueRow */

export interface KeyValueRowProps {
    label: string;
    children: JSX.Element;
}

export const KeyValueRow: Component<KeyValueRowProps> = (props) => (
    <div class="om-kv__row">
        <span class="om-kv__key">{props.label}</span>
        <span class="om-kv__value">{props.children}</span>
    </div>
);

/* ------------------------------------------------------------------ Meter */

export interface MeterProps {
    label: string;
    value: string;
    /** 0 – 1. */
    utilization: number;
    over?: boolean;
}

export const Meter: Component<MeterProps> = (props) => (
    <div class="om-meter">
        <div class="om-meter__head">
            <span>{props.label}</span>
            <span class="type-mono">{props.value}</span>
        </div>
        <div
            class="om-meter__track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.utilization * 100)}
            aria-label={props.label}
        >
            <div
                class="om-meter__fill"
                data-over={props.over ? "true" : undefined}
                style={{ width: `${Math.min(100, Math.max(2, props.utilization * 100))}%` }}
            />
        </div>
    </div>
);

/* ---------------------------------------------------------------- Tooltip */

export interface TooltipProps {
    label: string;
    children: JSX.Element;
    class?: string;
}

export const Tooltip: Component<TooltipProps> = (props) => (
    <span class={`om-tooltip-host ${props.class ?? ""}`}>
        {props.children}
        <span class="om-tooltip" role="tooltip">
            {props.label}
        </span>
    </span>
);

/* ---------------------------------------------------- collapsible element */

/** `max-height`-based disclosure, used when an element should not unmount. */
export const Collapse: Component<{
    open: boolean;
    children: JSX.Element;
    class?: string;
}> = (props) => (
    <div
        class={props.class}
        hidden={!props.open}
        style={{ display: props.open ? "block" : "none" }}
    >
        {props.children}
    </div>
);

/* ------------------------------------------------------------ ConfirmHook */

/**
 * Two-step confirmation for destructive actions.
 *
 * Returns a reactive `confirming` flag and a `request()` that arms a second
 * call. Kept here (not in the store) because it is purely presentational.
 */
export function useConfirm(timeoutMs = 4000): {
    confirming: () => boolean;
    request: (action: () => void) => void;
    cancel: () => void;
} {
    const [confirming, setConfirming] = createSignal(false);
    let timer: number | undefined;

    const cancel = () => {
        setConfirming(false);
        if (timer !== undefined) {
            window.clearTimeout(timer);
            timer = undefined;
        }
    };

    const request = (action: () => void) => {
        if (confirming()) {
            cancel();
            action();
            return;
        }
        setConfirming(true);
        timer = window.setTimeout(cancel, timeoutMs);
    };

    return { confirming, request, cancel };
}

/* ------------------------------------------------------------------ Kbd */

export const Kbd: Component<{ keys: string[] }> = (props) => (
    <span class="om-shortcut-row__keys">
        <For each={props.keys}>
            {(key, index) => (
                <>
                    <Show when={index() > 0}>
                        <span class="type-caption">+</span>
                    </Show>
                    <kbd>{key}</kbd>
                </>
            )}
        </For>
    </span>
);
