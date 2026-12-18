/**
 * Right-hand inspection panel (§4).
 *
 * Nine real tab shells — Files, Changes, Editor, Terminal, Memory, Tasks,
 * Context, Environment, Browser. Tab switching, resizing, collapsing and
 * width persistence are fully functional; each tab's *content* is either real
 * data that exists in Phase 1 (Files listing, Memory counts, Environment
 * probes, Context budget, tool registry) or an explicit placeholder naming the
 * phase that will fill it.
 */

import type { Component, JSX } from "solid-js";
import { For, createMemo, createSignal, onCleanup } from "solid-js";
import {
    AlertTriangle, MessagesSquare,
    Boxes,
    Brain,
    Braces,
    FileDiff,
    FileText,
    Globe,
    ListChecks,
    PanelRightClose,
    SquareTerminal,
} from "lucide-solid";

import { IconButton, Placeholder, Spinner } from "~/ui/primitives";
import { SettingsPanelTabs } from "~/ui/inspection";
import { INSPECTION_TABS, type InspectionTab } from "~/stores/ui";
import {
    settings,
    updateSettings,
} from "~/stores/settings";

const TAB_ICONS: Record<InspectionTab, () => JSX.Element> = {
    team: () => <MessagesSquare size={14} />,
    files: () => <FileText size={13} stroke-width={1.75} />,
    changes: () => <FileDiff size={13} stroke-width={1.75} />,
    editor: () => <Braces size={13} stroke-width={1.75} />,
    terminal: () => <SquareTerminal size={13} stroke-width={1.75} />,
    memory: () => <Brain size={13} stroke-width={1.75} />,
    tasks: () => <ListChecks size={13} stroke-width={1.75} />,
    context: () => <Boxes size={13} stroke-width={1.75} />,
    environment: () => <Globe size={13} stroke-width={1.75} />,
    browser: () => <Globe size={13} stroke-width={1.75} />,
};

export const InspectionPanel: Component = () => {
    const [dragging, setDragging] = createSignal(false);
    const activeTab = createMemo(
        () => settings().inspectionPanelTab as InspectionTab,
    );
    const width = createMemo(() => settings().inspectionPanelWidth);

    let startX = 0;
    let startWidth = 0;

    const onPointerMove = (event: PointerEvent) => {
        if (!dragging()) return;
        // Dragging left grows the panel, so the delta is inverted.
        const delta = startX - event.clientX;
        const next = Math.min(720, Math.max(340, startWidth + delta));
        void updateSettings({ inspectionPanelWidth: next });
    };

    const onPointerUp = () => {
        setDragging(false);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
    };

    const onPointerDown = (event: PointerEvent) => {
        startX = event.clientX;
        startWidth = width();
        setDragging(true);
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
    };

    onCleanup(() => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
    });

    const activeMeta = createMemo(
        () => INSPECTION_TABS.find((tab) => tab.id === activeTab()) ?? INSPECTION_TABS[0],
    );

    return (
        <>
            {/* The resizer lives outside the panel so the grid stays simple. */}
            <div
                class="om-resizer"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize inspection panel"
                data-dragging={dragging() ? "true" : undefined}
                onPointerDown={onPointerDown}
            />

            <aside
                class="om-inspection"
                style={{ width: `${width()}px`, flex: `0 0 ${width()}px` }}
                aria-label="Inspection panel"
            >
                <div class="om-inspection__tabs" role="tablist" aria-label="Inspection tabs">
                    <For each={INSPECTION_TABS}>
                        {(tab) => (
                            <button
                                type="button"
                                role="tab"
                                class="om-inspection__tab"
                                title={tab.title}
                                aria-selected={tab.id === activeTab()}
                                data-active={tab.id === activeTab() ? "true" : undefined}
                                onClick={() => void updateSettings({ inspectionPanelTab: tab.id })}
                            >
                                {TAB_ICONS[tab.id]()}
                                {tab.label}
                            </button>
                        )}
                    </For>
                </div>

                <div class="om-inspection__header">
                    <span class="om-inspection__title">{activeMeta().title}</span>
                    <IconButton
                        label="Collapse panel"
                        size="sm"
                        onClick={() => void updateSettings({ inspectionPanelOpen: false })}
                    >
                        <PanelRightClose size={14} stroke-width={1.75} />
                    </IconButton>
                </div>

                <div class="om-inspection__content" role="tabpanel">
                    <SettingsPanelTabs tab={activeTab()} />
                </div>
            </aside>
        </>
    );
};

/* ---------------------------------------------------------------- helpers */

/** Shared "this lands in a later phase" block used by several tabs. */
export const LaterPhase: Component<{
    title: string;
    phase: string;
    detail: string;
    icon?: JSX.Element;
}> = (props) => (
    <Placeholder
        icon={props.icon ?? <AlertTriangle size={22} stroke-width={1.5} />}
        title={props.title}
        detail={props.detail}
        badge={`Planned: ${props.phase}`}
    />
);

export { Spinner };
