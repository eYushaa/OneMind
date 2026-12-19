/**
 * Unit tests for the pure logic the shell depends on.
 *
 * These are DOM-free on purpose so they run fast and never need a Tauri
 * runtime. Run all tests with `npm test`; run one file with
 * `npm test -- src/lib/__tests__/core.test.ts`.
 */

import { describe, expect, it } from "vitest";

import { coerceSettings, DEFAULT_SETTINGS, SETTING_KEYS } from "~/shared/settings";
import { bucketFor, greetingForHour, relativeShortTime } from "~/lib/time";
import { budgetBreakdown, estimateTokens } from "~/lib/tokens";
import { accentDefinition, BRANDING, windowTitle } from "~/lib/branding";
import { comboFrom, shortcutFor } from "~/lib/shortcuts";
import { shortenPath } from "~/lib/util";
import { hexToRgbTriplet, resolveTheme } from "~/lib/theme";
import { filterMentions, filterSlashCommands } from "~/lib/composer-data";
import { activityFor, approvalArguments, buildActivityTimeline, diffStats, modelSelection } from "~/lib/activity";
import { appendTextPart, DeltaBatcher } from "~/lib/streaming";
import type { AgentEvent } from "~/shared/types";

describe("settings coercion", () => {
    it("keeps agent assignments independent of the concurrency limit", () => {
        const team = Array.from({length:24},(_,i) => ({id:String(i),providerId:"p",modelId:"m",name:"Agent "+i,enabled:i!==3}));
        const settings = coerceSettings({"agent.team":[...team,null,{}],"agent.maxParallelAgents":3});
        expect(settings.team).toEqual(team);
        expect(settings.maxParallelAgents).toBe(3);
    });
    it("returns defaults for an empty bag", () => {
        expect(coerceSettings({})).toEqual(DEFAULT_SETTINGS);
    });

    it("keeps valid values and rejects out-of-range ones", () => {
        const result = coerceSettings({
            [SETTING_KEYS.theme]: "true-black",
            [SETTING_KEYS.density]: "nonsense",
            [SETTING_KEYS.inspectionPanelWidth]: 9999,
            [SETTING_KEYS.sendOnEnter]: false,
            [SETTING_KEYS.memoryMaxDocuments]: 5,
        });
        expect(result.theme).toBe("true-black");
        expect(result.density).toBe(DEFAULT_SETTINGS.density);
        expect(result.inspectionPanelWidth).toBe(720); // clamped to the max
        expect(result.sendOnEnter).toBe(false);
        expect(result.memoryMaxDocuments).toBe(100); // clamped to the min
    });

    it("drops malformed provider configurations instead of trusting them", () => {
        const result = coerceSettings({
            [SETTING_KEYS.providerConfigurations]: [
                { id: "ok", kind: "ollama", displayName: "Ollama", models: ["a", 5, "b"] },
                { id: 12, kind: "bad" },
                "not-an-object",
                null,
            ],
        });
        expect(result.providerConfigurations).toHaveLength(1);
        // Model lists are filtered down to strings.
        expect(result.providerConfigurations[0].models).toEqual(["a", "b"]);
        expect(result.providerConfigurations[0].enabled).toBe(true);
    });

    it("treats onboarding decisions as opaque objects", () => {
        const result = coerceSettings({
            [SETTING_KEYS.onboardingAppearance]: { theme: "dark" },
            [SETTING_KEYS.onboardingProvider]: ["not", "an", "object"],
        });
        expect(result.onboardingAppearance).toEqual({ theme: "dark" });
        expect(result.onboardingProvider).toBeNull();
    });
});

describe("conversation buckets", () => {
    const now = new Date("2026-06-15T15:00:00").getTime();
    const hours = (n: number) => n * 60 * 60 * 1000;

    it("classifies timestamps into the sidebar groups", () => {
        // `now` is 15:00, so 6 h back is still the same calendar day but 20 h back
        // is the previous one — the boundaries are local midnight, not 24 h windows.
        expect(bucketFor(now - hours(1), now)).toBe("today");
        expect(bucketFor(now - hours(6), now)).toBe("today");
        expect(bucketFor(now - hours(20), now)).toBe("yesterday");
        expect(bucketFor(now - hours(30), now)).toBe("yesterday");
        expect(bucketFor(now - hours(24 * 4), now)).toBe("previous-7-days");
        expect(bucketFor(now - hours(24 * 20), now)).toBe("previous-30-days");
        expect(bucketFor(now - hours(24 * 90), now)).toBe("older");
    });

    it("formats short relative times", () => {
        expect(relativeShortTime(now - 30_000, now)).toBe("now");
        expect(relativeShortTime(now - hours(2), now)).toBe("2h");
        expect(relativeShortTime(now - hours(24 * 3), now)).toBe("3d");
    });

    it("greets by local hour", () => {
        expect(greetingForHour(3)).toBe("Still up?");
        expect(greetingForHour(9)).toBe("Good morning.");
        expect(greetingForHour(14)).toBe("Good afternoon.");
        expect(greetingForHour(20)).toBe("Good evening.");
        expect(greetingForHour(23)).toBe("Good night.");
    });
});

describe("token budgeting", () => {
    it("estimates at roughly four bytes per token", () => {
        expect(estimateTokens("")).toBe(0);
        expect(estimateTokens("abcd")).toBe(1);
        expect(estimateTokens("a".repeat(400))).toBe(100);
    });

    it("mirrors the Rust budget arithmetic", () => {
        const budget = budgetBreakdown(60_000);
        expect(budget.available).toBe(118_000);
        expect(budget.utilization).toBeGreaterThan(0.5);
        expect(budget.utilization).toBeLessThan(0.55);
        expect(budget.overBudget).toBe(false);
        expect(budgetBreakdown(200_000).overBudget).toBe(true);
    });

    it("never divides by zero when the window is tiny", () => {
        const budget = budgetBreakdown(10, 100, 200, 300);
        expect(budget.available).toBe(0);
        expect(budget.utilization).toBe(1);
    });
});

describe("theme application helpers", () => {
    it("resolves system against the OS preference", () => {
        expect(resolveTheme("system", true)).toBe("dark");
        expect(resolveTheme("system", false)).toBe("light");
        expect(resolveTheme("true-black", false)).toBe("true-black");
        expect(resolveTheme("dark", false)).toBe("dark");
    });

    it("converts hex to an rgb triplet for alpha composition", () => {
        expect(hexToRgbTriplet("#C66A46")).toBe("198 106 70");
        expect(hexToRgbTriplet("#fff")).toBe("255 255 255");
        expect(hexToRgbTriplet("not-a-colour")).toBe("198 106 70");
    });

    it("falls back to the default accent for an unknown key", () => {
        expect(accentDefinition("terracotta").light).toBe("#C66A46");
        expect(accentDefinition("does-not-exist")).toBe(
            BRANDING.accents[BRANDING.defaultAccent],
        );
    });

    it("titles the window from the conversation", () => {
        expect(windowTitle(null)).toBe("OneMind");
        expect(windowTitle("  ")).toBe("OneMind");
        expect(windowTitle("Fix the build")).toBe("Fix the build — OneMind");
    });
});

describe("shortcut registry", () => {
    it("builds a canonical combo string from modifiers", () => {
        const event = { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, key: "K" } as KeyboardEvent;
        expect(comboFrom(event)).toBe("mod+k");
    });

    it("treats Cmd as mod so macOS and Windows share one table", () => {
        const event = { ctrlKey: false, metaKey: true, shiftKey: true, altKey: false, key: "P" } as KeyboardEvent;
        expect(comboFrom(event)).toBe("mod+shift+p");
    });

    it("resolves documented shortcuts", () => {
        expect(shortcutFor("mod+k")?.label).toBe("Command palette");
        expect(shortcutFor("mod+`")?.id).toBe("toggle-terminal-panel");
        expect(shortcutFor("nope+nope")).toBeUndefined();
    });
});

describe("composer menus", () => {
    it("filters slash commands by keyword", () => {
        expect(filterSlashCommands("term").map((c) => c.id)).toContain("terminal");
        expect(filterSlashCommands("doesnotexist")).toHaveLength(0);
        // An empty query matches everything, so the menu is never mysteriously blank.
        expect(filterSlashCommands("").length).toBeGreaterThan(10);
    });

    it("marks the commands that need an agent", () => {
        const agent = filterSlashCommands("agent").find((c) => c.id === "agent");
        expect(agent?.requiresAgent).toBe(true);
        const files = filterSlashCommands("files").find((c) => c.id === "files");
        expect(files?.action).toEqual({ kind: "panel", tab: "files" });
    });

    it("filters mentions", () => {
        expect(filterMentions("cargo").map((m) => m.id)).toContain("cargo-toml");
    });
});

describe("agent streaming and activity", () => {
    it("coalesces deltas without losing text and appends to one text part", async () => {
        const batches: string[][] = [];
        const batcher = new DeltaBatcher((deltas) => batches.push(deltas.map((delta) => delta.text)), 1);
        batcher.push("message", "Hello");
        batcher.push("message", " world");
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(batches).toEqual([["Hello world"]]);
        const parts = appendTextPart(appendTextPart([], "message", "Hello"), "message", " world");
        expect(JSON.parse(parts[0].contentJson).text).toBe("Hello world");
        batcher.dispose();
    });

    it("builds expandable real activity and approval state from events", () => {
        const base = { runId: "run", createdAt: 1 };
        const events: AgentEvent[] = [
            { ...base, sequence: 1, payload: { type: "toolCallRequested", toolCallId: "call", toolName: "replace_text", arguments: { path: "a.ts" } } },
            { ...base, sequence: 2, payload: { type: "toolCallCompleted", toolCallId: "call", toolName: "replace_text", ok: true, output: { diff: "--- a/a.ts\n+++ b/a.ts\n-old\n+new\n" }, durationMs: 12 } },
            { ...base, sequence: 3, payload: { type: "approvalRequested", approval: { id: "approval", runId: "run", toolCallId: "call", toolName: "replace_text", arguments: {}, risk: "write", createdAt: 1 } } },
            { ...base, sequence: 4, payload: { type: "approvalResolved", approvalId: "approval", allow: true, scope: "once" } },
        ];
        const timeline = buildActivityTimeline(events);
        expect(timeline.items[0].status).toBe("complete");
        expect(timeline.items[0].durationMs).toBe(12);
        expect(diffStats(timeline.items[0].output)).toEqual({ added: 1, removed: 1, diff: "--- a/a.ts\n+++ b/a.ts\n-old\n+new\n" });
        expect(timeline.resolvedApprovals.approval.allow).toBe(true);
        expect(activityFor("execute_command", { command: "npm test" }).kind).toBe("terminal");
    });

    it("validates modified approval arguments and switches only enabled models", () => {
        expect(approvalArguments('{"path":"safe.ts"}')).toEqual({ path: "safe.ts" });
        expect(approvalArguments("not-json")).toBeNull();
        expect(approvalArguments("[]")).toBeNull();
        expect(approvalArguments("null")).toBeNull();
        const models = [
            { id: "disabled", providerId: "p", enabled: false },
            { id: "enabled", providerId: "p", enabled: true },
        ];
        expect(modelSelection(models, "disabled")?.id).toBe("enabled");
        expect(modelSelection(models, "enabled")?.id).toBe("enabled");
    });
});

describe("path shortening", () => {
    it("keeps short paths untouched", () => {
        expect(shortenPath("src/App.tsx", 40)).toBe("src/App.tsx");
    });

    it("keeps the leaf visible for long paths with spaces", () => {
        const long = "C:\\Users\\Some Person\\Documents\\Very Deep\\Project Name\\src\\components\\Deep\\File.tsx";
        const short = shortenPath(long, 40);
        expect(short.length).toBeLessThanOrEqual(42);
        expect(short).toContain("File.tsx");
    });
});
