import { afterEach, describe, expect, it, vi } from "vitest";
import { editFile, editorFile, openFile, previewHome, saveFile } from "~/stores/workbench";

const env = vi.hoisted(() => ({
    id: "workspace",
    options: { editorTabSize: 2, editorAutoSave: false, editorFormatOnSave: true, networkAccess: "deny" },
    read: vi.fn().mockResolvedValue({text:"{}",hash:"before"}),
    write: vi.fn().mockResolvedValue("after"),
    preview: vi.fn(),
}));
vi.mock("~/lib/backend", () => ({
    editorDocument: env.read, saveEditorDocument: env.write, openHomePage: env.preview,
}));
vi.mock("~/stores/workspaces", () => ({ activeWorkspace: () => ({id:env.id}) }));
vi.mock("~/stores/settings", () => ({ settings: () => env.options }));
vi.mock("~/stores/ui", () => ({ updateInspectionTab: vi.fn() }));

describe("workbench settings", () => {
    afterEach(() => { vi.useRealTimers(); });
    it("formats JSON, saves against the original hash, and reuses the new hash", async () => {
        await openFile("test.json");
        editFile('{"x":1}');
        await saveFile();
        expect(env.write).toHaveBeenCalledWith("workspace","test.json",'{\n  "x": 1\n}\n',"before");
        expect(editorFile()?.dirty).toBe(false);
        env.options.editorFormatOnSave = false;
        editFile('{"x":2}');
        await saveFile();
        expect(env.write).toHaveBeenLastCalledWith("workspace","test.json",'{"x":2}',"after");
    });
    it("does not autosave into a different workspace", async () => {
        vi.useFakeTimers();
        env.write.mockClear();
        env.options.editorAutoSave = true;
        await openFile("file.txt");
        editFile("draft");
        env.id = "other";
        await vi.advanceTimersByTimeAsync(1100);
        expect(editorFile()).toBeUndefined();
        expect(env.write).not.toHaveBeenCalled();
        env.id = "workspace";
        editFile("changed");
        await vi.advanceTimersByTimeAsync(1100);
        expect(env.write).toHaveBeenCalledWith("workspace","file.txt","changed","before");
    });
    it("respects denied and allowed preview settings", async () => {
        await previewHome();
        expect(env.preview).not.toHaveBeenCalled();
        env.options.networkAccess="allow";
        await previewHome();
        expect(env.preview).toHaveBeenCalledOnce();
    });
});
