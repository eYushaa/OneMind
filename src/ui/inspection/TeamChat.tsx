import { For, Show, createEffect, createMemo, onCleanup } from "solid-js";
import { CheckCheck, MessagesSquare, FileCode2 } from "lucide-solid";
import { conversationsState, runIsActive } from "~/stores/conversations";

export function TeamChat() {
    const messages = createMemo(() => conversationsState().events.flatMap(event =>
        event.payload.type === "teamMessage" ? [{ ...event.payload, at:event.createdAt }] : []));
    const crew = createMemo(() => [...new Set(messages().filter(m=>m.kind==="assignment").map(m=>m.recipient))]);
    const hue = (name:string) => [258, 172, 336, 214, 34, 116][(crew().indexOf(name)+1)%6];
    let log!: HTMLDivElement;
    let follow = true;
    createEffect(() => {
        const size=messages().length;
        if (!size) follow=true;
        const id=requestAnimationFrame(()=>{ if (follow && log) log.scrollTop=log.scrollHeight; });
        onCleanup(()=>cancelAnimationFrame(id));
    });
    return <div class="om-crew">
        <Show when={messages().length} fallback={
            <div class="om-crew-empty"><MessagesSquare size={28}/><strong>Waiting for the team</strong>
            <p>Add agents in Settings → Providers. When OneMind assigns work, their messages and file handoffs appear here.</p></div>}>
            <div class="om-crew-roster">
                <For each={["OneMind",...crew()]}>{name=>
                    <span title={name}><b style={{"--h":hue(name)}}>{name.slice(0,1).toUpperCase()}</b>{name}</span>
                }</For>
            </div>
            <div class="om-crew-log type-select" ref={log} role="log" aria-label="Agent chat" onScroll={e=>{
                const el=e.currentTarget; follow=el.scrollHeight-el.scrollTop-el.clientHeight<50;
            }}>
                <For each={messages()}>{m=>
                    <Show when={m.kind!=="file"} fallback={
                        <div class="om-crew-file"><FileCode2 size={14}/>{m.sender} · {m.body}<CheckCheck size={15}/></div>}>
                        <article class="om-crew-msg" data-lead={m.kind==="assignment"} style={{"--h":hue(m.sender)}}>
                            <b>{m.sender.slice(0,1).toUpperCase()}</b>
                            <div><header><strong>{m.sender}</strong> → {m.recipient}
                                <time>{new Date(m.at).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})}</time>
                            </header><p>{m.body}</p></div>
                        </article>
                    </Show>
                }</For>
            </div>
            <small>{runIsActive()?"Live":"Latest run"} · AI-generated team conversation</small>
        </Show>
    </div>;
}
