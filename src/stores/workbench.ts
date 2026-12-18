import { createSignal } from "solid-js";
import { editorDocument, saveEditorDocument, memoryFiles, openHomePage } from "~/lib/backend";
import { settings } from "./settings";
import { activeWorkspace } from "./workspaces";
import { updateInspectionTab } from "./ui";

type Document = { workspaceId: string; path: string; text: string; hash: string; dirty: boolean };
const [document, setDocument] = createSignal<Document>();
const [saving, setSaving] = createSignal(false);
const [error, setError] = createSignal("");
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
export const editorFile = () => document()?.workspaceId === activeWorkspace()?.id ? document() : undefined;
export { saving, error as editorError };

export async function openFile(path: string) {
    const id = activeWorkspace()?.id;
    if (!id || saving()) return;
    if (document()?.dirty && !window.confirm("Discard unsaved edits to " + document()?.path + "?")) return;
    const token = ++version;
    clearTimeout(timer);
    setError("");
    updateInspectionTab("editor");
    try {
        const data = await editorDocument(id, path);
        if (token === version && id === activeWorkspace()?.id)
            setDocument({ ...data, workspaceId: id, path, dirty: false });
    } catch (e) { if (token === version) setError(String(e)); }
}

export function editFile(text: string) {
    const file = editorFile();
    if (!file) return;
    ++version;
    setDocument({ ...file, text, dirty: true });
    clearTimeout(timer);
    if (settings().editorAutoSave) timer = setTimeout(() => {
        if (settings().editorAutoSave && editorFile()?.dirty) void saveFile();
    }, 1000);
}

export async function saveFile() {
    const file = editorFile();
    if (!file?.dirty || saving()) return;
    clearTimeout(timer);
    setSaving(true);
    setError("");
    try {
        const text = settings().editorFormatOnSave && /\.json$/i.test(file.path)
            ? JSON.stringify(JSON.parse(file.text), null, settings().editorTabSize) + "\n" : file.text;
        const hash = await saveEditorDocument(file.workspaceId, file.path, text, file.hash);
        if (document() === file) setDocument({...file, text, hash, dirty: false});
        else if (document()?.path === file.path && document()?.workspaceId === file.workspaceId) {
            setDocument({...document()!, hash});
            if (settings().editorAutoSave && editorFile()) editFile(document()!.text);
        }
    } catch (e) { setError(String(e)); }
    finally { setSaving(false); }
}

const [indexError, setIndexError] = createSignal("");
const [indexVersion, setIndexVersion] = createSignal(0);
export { indexError, indexVersion };
export async function refreshIndex() {
    const id = activeWorkspace()?.id;
    if (!id || !settings().memoryEnabled || settings().memoryScope === "off") return;
    try {
        setIndexError("");
        await memoryFiles(id,true,"");
        setIndexVersion(n => n+1);
    } catch (e) { setIndexError(String(e)); }
}
export async function previewHome(address?:string) {
    if (settings().networkAccess === "deny") return;
    const ask = settings().networkAccess === "ask";
    if (ask && !window.confirm("Open " + (address ?? settings().browserHomeUrl) + "?")) return;
    await openHomePage(ask,address);
}
