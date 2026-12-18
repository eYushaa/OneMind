/**
 * Workspace store.
 *
 * Holds registered workspaces and the active one. The active workspace drives
 * the empty-state label, the status bar, the Files panel and the `@` menu's
 * root suggestion.
 */

import { createStore, produce } from "solid-js/store";
import { createSignal } from "solid-js";

import {
    addWorkspace as backendAdd,
    listWorkspaces as backendList,
    pickWorkspaceFolder as backendPick,
    removeWorkspace as backendRemove,
    setActiveWorkspace as backendSetActive,
} from "~/lib/backend";
import { BackendError } from "~/shared/types";
import type { Workspace, WorkspaceSummary } from "~/shared/types";

interface WorkspacesState {
    items: WorkspaceSummary[];
    loading: boolean;
    error: string | null;
}

const [state, setState] = createStore<WorkspacesState>({
    items: [],
    loading: false,
    error: null,
});

const [pickerOpen, setPickerOpen] = createSignal(false);

export { pickerOpen, setPickerOpen };

export function workspacesState(): WorkspacesState {
    return state;
}

export function activeWorkspace(): WorkspaceSummary | null {
    return state.items.find((w) => w.isActive) ?? null;
}

/** Workspaces the user can switch between (system workspaces are listed too). */
export function selectableWorkspaces(): WorkspaceSummary[] {
    return state.items;
}

function setError(error: unknown): void {
    setState(
        "error",
        error instanceof BackendError
            ? `${error.kind}: ${error.message}`
            : error instanceof Error
                ? error.message
                : String(error),
    );
}

export async function loadWorkspaces(): Promise<void> {
    setState("loading", true);
    try {
        const items = await backendList();
        setState(
            produce((draft) => {
                draft.items = items;
                draft.error = null;
            }),
        );
    } catch (error) {
        setError(error);
    } finally {
        setState("loading", false);
    }
}

/** Opens the native folder picker and registers the result. */
export async function addWorkspaceFromPicker(): Promise<Workspace | null> {
    try {
        const path = await backendPick();
        if (!path) return null;
        const workspace = await backendAdd(path);
        if (!workspace.isActive) await backendSetActive(workspace.id);
        await loadWorkspaces();
        return workspace;
    } catch (error) {
        setError(error);
        return null;
    }
}

export async function addWorkspace(rootPath: string, name?: string): Promise<Workspace | null> {
    try {
        const workspace = await backendAdd(rootPath, name);
        if (!workspace.isActive) await backendSetActive(workspace.id);
        await loadWorkspaces();
        return workspace;
    } catch (error) {
        setError(error);
        return null;
    }
}

export async function activateWorkspace(id: string): Promise<void> {
    try {
        await backendSetActive(id);
        await loadWorkspaces();
    } catch (error) {
        setError(error);
    }
}

export async function removeWorkspace(id: string): Promise<void> {
    try {
        await backendRemove(id);
        await loadWorkspaces();
    } catch (error) {
        setError(error);
    }
}
