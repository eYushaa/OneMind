# OneMind implementation status

Honest, phase-by-phase record of what is built, what is verified, and what is
deliberately absent. "Done" below always means *verified by the commands listed in
[Verification](#verification)* — never "scaffolded but never run".

Last updated for: Phases 2+3 (providers, local agent runtime, tools, checkpoints and live conversation UI).

---

## Phase 1 — Desktop foundation

**Status: complete and verified.**

### Delivered

**Application scaffold.** Tauri 2 + SolidJS + TypeScript + Vite, app name `OneMind`,
Windows-first. Frameless window at 1440×920 with a 900×600 minimum, custom titlebar with
an explicit drag region, min/max/close wired to the Tauri window API, sidebar toggle, and
project/branch context in the titlebar from live store state (empty-safe).
No Electron anywhere in the tree.

**Branding is a single replaceable module.** [`src/lib/branding.ts`](../src/lib/branding.ts)
owns the product name, monogram, tagline, identifier and the accent palette. The bundle
name and window title stay in `tauri.conf.json`; nothing else hard-codes "OneMind".

**Design system.** Four stylesheets implement §3.1 exactly:
[`tokens.css`](../src/styles/tokens.css) (spacing, radii, shadows, z-index, motion,
semantic colour names), [`themes.css`](../src/styles/themes.css) (light
`#FAF9F6`/`#F2F1ED`/`#C66A46`, dark `#1C1C1B`/`#171716`/`#E18A63`, plus a distinct
true-black palette), [`typography.css`](../src/styles/typography.css) (scale driven by
`--font-scale`) and [`animations.css`](../src/styles/animations.css) (one global
reduced-motion switch).
Functional and persisted: theme (light / dark / system / true-black), custom accent
(including a colour picker), density, font size, reduced motion, sidebar grouping.
No gradients-as-decoration, no glassmorphism. Fonts are bundled via `@fontsource-variable`
with system fallbacks, so the UI is correct offline and under the strict CSP.

**Layout (§4).** Left sidebar 250–270 px collapsing to a 56 px icon rail; New chat;
conversation search; workspace switcher; conversations grouped Today / Yesterday /
Previous 7 days / Previous 30 days / Older with working rename, pin, archive, unarchive,
delete, duplicate and export — every one of them operating on the real SQLite store.
Central conversation view with an empty state (greeting, workspace name, centred composer,
§25 suggestion buttons that insert their real prompt) and a persisted thread view.
Right inspection panel 380–460 px (draggable 340–720) with nine working tab shells.
Bottom status bar with clickable items bound to real data. Sidebar, panel, tab and width
state persist.

**Composer (§6 shell).** Floating multiline textarea with auto-expansion; Enter sends and
Shift+Enter inserts a newline (configurable); Escape requests cancellation; `@` and `/`
floating menus with full ↑↓/Enter/Esc keyboard navigation; `/` commands that either insert
text or drive real shell state (open a panel tab, open Settings, toggle the sidebar, the
command palette, create a conversation); model / mode / permission selectors bound to
typed stores and persisted per conversation; attachments through the real Tauri dialog.
Global shortcuts registered: Ctrl+K, Ctrl+N, Ctrl+P, Ctrl+B, Ctrl+L, Ctrl+`, Ctrl+, .
Ctrl+K opens a real command palette.

**Rust backend (§27 layout).** Modules: `agent`, `agents`, `commands`, `config`, `context`,
`diagnostics`, `environment`, `error`, `mcp`, `memory`, `orchestration`, `providers`,
`security`, `skills`, `state`, `storage`, `terminal`, `tools`, `workspace`.
SQLite via `rusqlite` with the `bundled` feature (no system library on Windows), WAL mode,
`synchronous = NORMAL`, and `foreign_keys = ON` per connection.
Two migrations create all core §22 tables plus the §32.22 orchestration tables
(`agent_profiles` … `orchestration_checkpoints`) in a transaction, recorded in
`schema_migrations`, with indexes.
Commands: conversations CRUD + duplicate + soft delete + search + export (native save
dialog) + messages; settings get/set/batch/reset/defaults; workspace list/add/set-active/
remove/list-entries/native folder picker; app info, diagnostics, usage summary; environment,
terminal profiles, memory status; agent status, tool registry, cancel.
Strict capability list (explicit window/event/dialog permissions only) and a restrictive
CSP with no remote origins.

**Settings (§24).** Left navigation with live search across 16 sections. Appearance is
fully functional. Behaviour, Layout, Providers, Models, Permissions, Memory, Context,
Tools, Editor, Terminal, Browser, Shortcuts and Advanced persist real controls whose
labels state plainly what each setting does and when its subsystem arrives. Diagnostics
reads live row counts, schema version, WAL state and database size. "Reset everything"
and per-area resets work.

**Onboarding (§25).** Five steps with Back/Continue/Skip, persisted completion, and each
choice stored as its own object (`onboarding.appearance`, `.provider`, `.workspace`,
`.permissions`, `.memory`) while also applying the live settings. The workspace step
genuinely registers and activates the folder. The provider step stores **configuration
shape only** — kind, base URL and model names.

**Icons and fonts.** Lucide via `lucide-solid` throughout; no emoji anywhere in the UI.

### Deliberately not implemented (and honest about it)

| Area | Phase 1 behaviour |
|---|---|
| Model execution | No provider transport. `UnavailableAgentEngine::start` returns `NotImplemented`. Sending a message stores the user's text and states that no reply is generated. |
| Tools | Ten tools are registered with real names, categories, risk levels and JSON argument schemas. `tools::dispatch` refuses; every descriptor has `implemented: false`. |
| Terminal | Shell detection is real (reads `PATH`). `spawn_unsupported` refuses; no PTY. |
| MCP | Server definitions persist and list. `connect` refuses; no handshake, no process spawn. |
| Memory | Flags and counts are real (read from the database). Nothing is indexed and no embeddings exist. |
| Editor / Browser / Changes | Tab shells with real settings and explicit placeholders naming their phase. |
| Multi-agent orchestration | Types, budget arithmetic and a dependency-gated scheduler exist and are unit-tested. `Orchestrator::start` refuses; no scheduler loop. |
| Credentials | `UnavailableSecretStore` reports that no OS vault is wired up. No key is requested, accepted or stored anywhere. |
| Auto-update, telemetry | Persisted toggles with labels saying they have no effect yet. |

### Verification

All commands run from the workspace root unless a working directory is shown.

| Command | Directory | Result |
|---|---|---|
| `node --version` / `npm --version` | `.` | Node v24.20.0, npm 11.19.0 |
| `cargo --version` / `rustc --version` | `.` | cargo 1.100.1, rustc 1.100.1 |
| `npm install` | `.` | 119 packages installed, exit 0 |
| `node scripts/generate-icons.mjs` | `.` | 5 icon files written |
| `npm run typecheck` (`tsc --noEmit`) | `.` | clean, exit 0 |
| `npm run build` | `.` | clean build, **no warnings**, exit 0 |
| `npm test` | `.` | **22 passed**, 1 file |
| `cargo check --all-targets` | `src-tauri` | clean, exit 0 |
| `cargo clippy --all-targets -- -D warnings` | `src-tauri` | **clean** (no warnings), exit 0 |
| `cargo test --lib` | `src-tauri` | **12 passed**, 0 failed |

One bug was found by these runs and fixed rather than worked around:
`security::resolve_within` canonicalised only the immediate parent, so a valid path into a
not-yet-created directory was rejected. It now resolves the nearest existing ancestor and
then re-appends the remaining components.

### Not verified in this environment

- `npm run tauri:dev` / `npm run tauri:build` were **not** run: they need an interactive
  desktop session and a full bundler toolchain. The frontend is verified by `vite build`,
  the backend by `cargo check`/`clippy`/`test`.
- The native folder and save dialogs therefore compile and are capability-granted, but
  their interactive behaviour has not been exercised.
- No end-to-end launch of the app window has been performed.

### Known limitations

- Token counts shown in the Context panel are byte-based estimates (≈4 bytes/token) and
  are labelled as estimates. The budget arithmetic around them is exact and mirrors
  `context::budget` in Rust.
- The About panel and Settings › Diagnostics reflect the running schema and paths; on a
  first run the database is created during `setup`, so these are populated from launch.
- `duplicate_conversation` copies conversation metadata and message rows, not message
  parts beyond the text part (Phase 1 messages are single-part by construction).
- The `openai-compatible` provider preset accepts free-text model names; nothing validates
  them against a live endpoint, because no endpoint is contacted.

---

## Phases 2+3 — Providers, agent runtime and tools

**Status: implemented and headlessly verified. Live third-party provider calls and the
interactive desktop window were not exercised in this environment.**

### Providers and credentials

[`src-tauri/src/providers/mod.rs`](../src-tauri/src/providers/mod.rs) implements real
`reqwest` transports for OpenAI, Anthropic, Google Gemini, OpenRouter, Ollama, LM Studio
and OpenAI-compatible/custom endpoints. It includes SSE/NDJSON streaming, streamed tool
calls, provider-specific tool-result round trips, usage, cancellation, bounded retries
with backoff, typed authentication/rate-limit/timeout errors, model discovery and
capability/pricing metadata. Azure OpenAI and Bedrock remain explicit unsupported
transports rather than silently using the wrong API shape.

Provider/model CRUD, connection testing, discovery, favorites, enable/disable, manual
capability and pricing controls, role assignments and the composer selector are wired
through [`src-tauri/src/commands/provider_commands.rs`](../src-tauri/src/commands/provider_commands.rs),
[`src/stores/providers.ts`](../src/stores/providers.ts) and
[`src/ui/settings/providers.tsx`](../src/ui/settings/providers.tsx). Multiple named
credential profiles per provider use the OS keyring. SQLite and frontend objects contain
only profile IDs/labels and key-presence flags; there is no plaintext fallback. Token
usage is persisted per completion step and cost is always labelled estimated because it
is calculated from configurable pricing, not provider billing.

### Agent, permissions and checkpoints

[`src-tauri/src/agent/mod.rs`](../src-tauri/src/agent/mod.rs) provides the iterative
provider/tool loop, the requested state vocabulary, independent-read parallelism,
sequential dependent calls, repetition detection, configurable step/token/time budgets,
pause/cancel, durable events/run state, queued messages and recovery notes. Ask, Plan and
Review expose only read-risk tools and Rust denies mutations regardless of model output.
Main/planning/review role overrides fall back to the selected model.

[`src-tauri/src/security/permissions.rs`](../src-tauri/src/security/permissions.rs) is the
central policy for all five profiles. Approval cards support once/session/workspace,
deny and JSON modification; modified calls are revalidated by dispatch and workspace
containment. Pre-edit content-addressed snapshots and restore commands preserve later
user edits through hash checks. Multi-edit run restore validates the latest state per
path and rolls back newest-first.

### Tools and frontend

The registry contains real bounded filesystem, search/symbol and non-PTY process tools.
File operations use workspace containment, 1-based inclusive lines, hashes, truncation
metadata, encoding/BOM/newline preservation and atomic writes. Unified patches validate
all files before writing and attempt rollback on write failure. Search uses ripgrep when
available and an ignore-aware bounded Rust walker otherwise. Symbol results are clearly
labelled approximate text analysis, not semantic/tree-sitter analysis. Processes have
workspace-local cwd, configurable shell, timeout/cancellation and bounded output.

The conversation renders sanitized GFM with local syntax highlighting, batches streamed
text, preserves scroll position with Jump to latest, and wires message actions. Activity
and approval cards, diffs, task plans, queue state and run controls consume persisted
agent events. Sending starts a real run or returns an actionable typed error; no mock
provider or synthetic assistant response exists.

### Verification for Phases 2+3

| Command | Directory | Result |
|---|---|---|
| `npm run build` | `.` | clean TypeScript and Vite build, exit 0; Vite reports a large main chunk warning |
| `npm test` | `.` | **25 passed**, 1 file, Vitest 3.2.4 |
| `cargo check --all-targets` | `src-tauri` | clean, exit 0 |
| `cargo clippy --all-targets -- -D warnings` | `src-tauri` | clean, exit 0 |
| `cargo test --lib` | `src-tauri` | **27 passed**, 0 failed |

The interrupted baseline initially failed TypeScript and Rust compilation; those errors
were repaired in place. Vitest 5.1.2 failed even on a one-line smoke test in this host,
so the dev dependency was pinned to Vitest 3.2.4 and the suite then passed. `npm install`
reported dependency audit findings (1 moderate, 2 critical); no unreviewed `npm audit fix`
was applied.

### Not verified / remaining limitations

- No hosted provider credentials were available, so live HTTP behavior was not tested.
  Wire-format parsers and provider-specific tool round trips are covered by fixtures.
- No interactive Tauri launch, native keychain round trip, approval click-through or
  end-to-end provider/tool run was performed. Verification is build/unit/headless only.
- Tree-sitter semantic analysis is not included; the allowed clearly-labelled text
  fallback is used. KaTeX is not included. Interactive PTY remains Phase 4.
- The main frontend chunk exceeds Vite's 500 kB advisory threshold; this is a bundle-size
  warning, not a build failure.

---

## Later phases

Multi-agent orchestration, MCP transport, memory indexing, interactive PTY, editor and
browser surfaces remain later-phase work with explicit `NotImplemented` behavior where
applicable.

---

## Agent guidance files

The root `AGENTS.md` is present and contains the project-specific build, test, settings,
Tauri, SolidJS and honesty rules. Mode-specific `.roo/rules-*/AGENTS.md` files are
**omitted**: their content would duplicate the root guidance, and the attempted creation
was rejected during this phase. No mode-specific rule files are required for the current
scaffold.
