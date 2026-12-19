import type { Component, JSX } from "solid-js";
import { For, Show, createSignal } from "solid-js";
import {
    Brain, Check, ChevronDown, ChevronRight, CircleAlert, FilePlus2, FileText,
    Globe, ListChecks, ShieldCheck, ArrowUpRight, Pause, Play, Search, Square, TerminalSquare, Wrench, X,
} from "lucide-solid";

import { updateInspectionTab } from "~/stores/ui";
import { diffStats, type ActivityItem } from "~/lib/activity";
import { approvalArguments } from "~/lib/activity";
import { Button, Chip, IconButton } from "~/ui/primitives";
import {
    cancelActiveRun, conversationsState, pauseActiveRun, resolveApproval, runIsActive, updatePlanStatus,
} from "~/stores/conversations";
import type { ApprovalRequest, ApprovalScope } from "~/shared/types";

const ICONS: Record<ActivityItem["kind"], () => JSX.Element> = {
    reading: () => <FileText size={14} />, creating: () => <FilePlus2 size={14} />,
    editing: () => <FileText size={14} />, terminal: () => <TerminalSquare size={14} />,
    search: () => <Search size={14} />, web: () => <Globe size={14} />,
    memory: () => <Brain size={14} />, generic: () => <Wrench size={14} />,
};

export const AgentActivity: Component = () => {
    const timeline = () => conversationsState().timeline;
    return (
        <Show when={timeline().items.length > 0 || timeline().notices.length > 0}>
            <section class="om-activity" aria-label="OneMind activity">
                <header class="om-activity__header">
                    <span class="om-activity__identity">OneMind activity</span>
                    <Show when={conversationsState().events.some(e=>e.payload.type==="teamMessage")}>
                        <button class="om-btn om-btn--ghost" onClick={()=>updateInspectionTab("team")}>Agent chat ↗</button>
                    </Show>
                    <Show when={conversationsState().activeRun}>
                        {(run) => <Chip tone={runIsActive() ? "accent" : run().status === "failed" ? "error" : "default"}>{run().state}</Chip>}
                    </Show>
                </header>
                <div class="om-activity__timeline">
                    <For each={timeline().items}>{(item) => <ActivityCard item={item} />}</For>
                </div>
                <For each={timeline().notices}>
                    {(notice) => <div class="om-activity__notice" data-level={notice.level}>{notice.message}</div>}
                </For>
            </section>
        </Show>
    );
};

const ActivityCard: Component<{ item: ActivityItem }> = (props) => {
    const [expanded, setExpanded] = createSignal(false);
    const stats = () => diffStats(props.item.output);
    return (
        <article class="om-activity-card" data-status={props.item.status}>
            <button type="button" class="om-activity-card__summary" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded()}>
                <span class="om-activity-card__icon">{ICONS[props.item.kind]()}</span>
                <span class="om-activity-card__title">{props.item.title}</span>
                <span class="om-activity-card__target" title={props.item.target}>{props.item.target || props.item.toolName.replaceAll("_", " ")}</span>
                <Show when={stats().added + stats().removed > 0}>
                    <span class="om-diff-stat om-diff-stat--add">+{stats().added}</span>
                    <span class="om-diff-stat om-diff-stat--remove">−{stats().removed}</span>
                </Show>
                <Show when={props.item.durationMs !== null}><span class="type-caption">{props.item.durationMs} ms</span></Show>
                <Chip tone={props.item.status === "error" ? "error" : props.item.status === "complete" ? "success" : "accent"}>{props.item.status}</Chip>
                <Show when={expanded()} fallback={<ChevronRight size={13} />}><ChevronDown size={13} /></Show>
            </button>
            <Show when={expanded()}>
                <div class="om-activity-card__detail">
                    <Show when={stats().diff}>
                        {(diff) => <pre class="om-diff"><For each={diff().split("\n")}>{(line) => <div data-diff={line.startsWith("+") ? "add" : line.startsWith("-") ? "remove" : "context"}>{line || " "}</div>}</For></pre>}
                    </Show>
                    <details>
                        <summary>Arguments</summary>
                        <pre>{JSON.stringify(props.item.arguments, null, 2)}</pre>
                    </details>
                    <Show when={props.item.output}>
                        {(output) => <details open={!stats().diff}><summary>Result</summary><pre>{JSON.stringify(output(), null, 2)}</pre></details>}
                    </Show>
                </div>
            </Show>
        </article>
    );
};

export const ApprovalCards: Component = () => (
    <For each={conversationsState().timeline.approvals}>
        {(approval) => approval.toolName === "web" ? <WebApproval approval={approval} /> : <ApprovalCard approval={approval} />}
    </For>
);

const WebApproval: Component<{ approval: ApprovalRequest }> = (props) => {
    const [busy, setBusy] = createSignal(false);
    const args = () => props.approval.arguments;
    const reading = () => args().action === "read";
    const news = () => args().action === "news";
    const value = () => String(args().url ?? args().query ?? "");
    const destination = () => {
        if (!reading()) return news() ? "Google News · Last 24 hours" : "DuckDuckGo · Bing if needed";
        try { return new URL(value()).hostname; } catch { return "HTTPS"; }
    };
    const resolution = () => conversationsState().timeline.resolvedApprovals[props.approval.id];
    const pending = () => !resolution() && runIsActive();
    const decide = async (allow: boolean) => {
        if (busy() || !pending()) return;
        setBusy(true);
        try { await resolveApproval(props.approval.id, allow, "once"); }
        finally { setBusy(false); }
    };
    return <Show when={pending()} fallback={
        <div class="om-web-decision" title={value()}>
            <Show when={resolution()?.allow} fallback={<X size={14} />}><Check size={15} /></Show>
            <span>{resolution()?.allow ? "Allowed" : resolution() ? "Denied" : "Request closed"}</span>
            <span class="truncate">{value()}</span>
        </div>
    }>
        <section class="om-web-ask" aria-labelledby={"web-" + props.approval.id}>
            <header>
                <span class="om-web-ask__icon"><Globe size={21} stroke-width={1.65} /></span>
                <div>
                    <h3 id={"web-" + props.approval.id}>{reading() ? "Read this page?" : news() ? "Search recent news?" : "Search the web?"}</h3>
                    <span>{destination()}</span>
                </div>
            </header>
            <div class="om-web-ask__query type-select">
                <Show when={reading()} fallback={<Search size={16} />}><ArrowUpRight size={16} /></Show>
                <bdi>{value()}</bdi>
            </div>
            <footer>
                <small><ShieldCheck size={14} /> Allow once</small>
                <div>
                    <button type="button" disabled={busy()} onClick={() => void decide(false)}>Deny</button>
                    <button type="button" class="om-web-ask__allow" disabled={busy()} onClick={() => void decide(true)}>
                        {reading() ? "Allow and read" : "Allow and search"} <ArrowUpRight size={15} />
                    </button>
                </div>
            </footer>
        </section>
    </Show>;
};

const ApprovalCard: Component<{ approval: ApprovalRequest }> = (props) => {
    const [modifying, setModifying] = createSignal(false);
    const [argumentsText, setArgumentsText] = createSignal(JSON.stringify(props.approval.arguments, null, 2));
    const [error, setError] = createSignal<string | null>(null);
    const resolution = () => conversationsState().timeline.resolvedApprovals[props.approval.id];
    const allow = (scope: ApprovalScope) => void resolveApproval(props.approval.id, true, scope);
    const modify = () => {
        const parsed = approvalArguments(argumentsText(), props.approval.arguments);
        if (!parsed) { setError("Modified arguments must be a valid JSON object."); return; }
        setError(null);
        void resolveApproval(props.approval.id, true, "once", parsed);
    };
    return (
        <article class="om-approval">
            <header class="om-approval__head">
                <CircleAlert size={15} />
                <strong>Approval required</strong>
                <Chip tone="warning">{props.approval.risk}</Chip>
            </header>
            <Show when={props.approval.toolName === "create_file"} fallback={
                <p>Allow OneMind to run <strong>{props.approval.toolName.replaceAll("_", " ")}</strong>?</p>
            }>
                <p>Allow OneMind to create <strong>{String(props.approval.arguments.path ?? "this file")}</strong>?</p>
            </Show>
            <pre class="om-approval__arguments">{JSON.stringify(props.approval.arguments, null, 2)}</pre>
            <Show when={resolution()} fallback={
                <>
                    <Show when={modifying()}>
                        <textarea class="om-input om-approval__editor" rows={7} value={argumentsText()} onInput={(event) => setArgumentsText(event.currentTarget.value)} aria-label="Modified tool arguments" />
                    </Show>
                    <Show when={error()}>{(message) => <p class="om-approval__error">{message()}</p>}</Show>
                    <div class="om-approval__actions">
                        <Button size="sm" variant="primary" onClick={() => allow("once")}>Allow once</Button>
                        <Button size="sm" onClick={() => allow("session")}>Allow session</Button>
                        <Button size="sm" onClick={() => allow("workspace")}>Allow workspace</Button>
                        <Button size="sm" variant="ghost" onClick={() => modifying() ? modify() : setModifying(true)}>{modifying() ? "Apply & allow" : "Modify"}</Button>
                        <Button size="sm" variant="danger" icon={<X size={12} />} onClick={() => void resolveApproval(props.approval.id, false, "once")}>Deny</Button>
                    </div>
                </>
            }>
                {(value) => <div class="om-approval__resolved">{value().allow ? <Check size={13} /> : <X size={13} />} {value().allow ? "Allowed" : "Denied"} · {value().scope}</div>}
            </Show>
        </article>
    );
};

export const TaskPlanCard: Component = () => {
    const plan = () => conversationsState().plan;
    const paused = () => conversationsState().activeRun?.status === "paused";
    return (
        <Show when={plan()}>
            {(value) => <section class="om-plan">
                <header class="om-plan__head">
                    <ListChecks size={15} /><strong>{value().title}</strong><Chip>{value().status}</Chip>
                    <span class="om-plan__spacer" />
                    <Show when={runIsActive()}>
                        <IconButton label={paused() ? "Resume run" : "Pause run"} size="sm" onClick={() => void pauseActiveRun(!paused())}>{paused() ? <Play size={13} /> : <Pause size={13} />}</IconButton>
                        <IconButton label="Cancel run" size="sm" onClick={() => void cancelActiveRun()}><Square size={12} /></IconButton>
                    </Show>
                </header>
                <ol class="om-plan__items">
                    <For each={[...value().items].sort((a, b) => a.ordinal - b.ordinal)}>
                        {(item) => <li data-status={item.status}><span class="om-plan__status">{item.status === "done" ? <Check size={12} /> : item.status.replaceAll("_", " ")}</span><div><strong>{item.title}</strong><Show when={item.detail}><p>{item.detail}</p></Show></div></li>}
                    </For>
                </ol>
                <Show when={value().status === "pending" || value().status === "draft"}>
                    <Button size="sm" onClick={() => void updatePlanStatus("approved")}>Approve plan</Button>
                </Show>
            </section>}
        </Show>
    );
};
