import mark from "../onemind.png";

export const Mark = () => <img class="om-mark" src={mark} alt="" draggable={false} />;
export const ThinkingDots = () => <svg class="om-thinking-orbit" viewBox="0 0 24 24" aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) =>
        <circle cx="12" cy="3" r="1.75" transform={`rotate(${i * 36} 12 12)`}
            style={{ "animation-delay": `${(i - 10) * 120}ms` }} />
    )}
</svg>;
