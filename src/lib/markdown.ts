import DOMPurify from "dompurify";
import hljs from "highlight.js";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: true, async: false });

const renderer = new marked.Renderer();
renderer.code = ({ text, lang }) => {
    const language = lang && hljs.getLanguage(lang) ? lang : null;
    const highlighted = language
        ? hljs.highlight(text, { language }).value
        : hljs.highlightAuto(text).value;
    return `<pre><code class="hljs${language ? ` language-${language}` : ""}">${highlighted}</code></pre>`;
};
marked.use({ renderer });

/** Parses GFM and sanitizes the final HTML, including highlighted code. */
export function renderMarkdown(source: string): string {
    const html = marked.parse(source) as string;
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
        ADD_TAGS: ["details", "summary"],
        ADD_ATTR: ["target", "rel"],
        FORBID_TAGS: ["style", "iframe", "object", "embed", "form", "input"],
        FORBID_ATTR: ["style"],
    });
}
