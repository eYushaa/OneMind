import { Show } from "solid-js";
import { Cpu } from "lucide-solid";

// Lobe Icons, MIT. Only bundle the marks for providers supported by OneMind.
const marks = import.meta.glob<string>("../assets/providers/*.svg", { eager: true, import: "default" });
export function ProviderMark(props: { kind?: string }) {
    const url = () => marks[`../assets/providers/${props.kind}.svg`];
    return <Show when={url()} fallback={<Cpu size={15} stroke-width={1.7} />}>
        <img class="om-provider-mark" alt="" src={url()} data-kind={props.kind} />
    </Show>;
}
