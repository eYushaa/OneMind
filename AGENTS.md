# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Commands

Frontend and backend have **separate** toolchains; run each from its own directory.

```bash
# Frontend (repo root)
npm install                 # first run
npm run typecheck           # tsc --noEmit — must be clean; noUnusedLocals is ON
npm run build               # typecheck + vite build (what tauri build runs)
npm test                    # vitest, all tests
npm test -- src/lib/__tests__/core.test.ts            # ONE test file
npm test -- src/lib/__tests__/core.test.ts -t "buckets"  # ONE test by name

# Backend (src-tauri/)
cargo check --all-targets
cargo clippy --all-targets -- -D warnings   # CI-level strictness; keep it clean
cargo test --lib                            # all backend tests
cargo test --lib storage::database::tests::conversation_roundtrip   # ONE test

# App
npm run tauri:dev
npm run icons               # regenerate src-tauri/icons/* from scripts/generate-icons.mjs
```

There is no separate lint script; `tsc` + `clippy -D warnings` are the gates.

## Non-obvious gotchas

**`tauri.conf.json` is rewritten by the Tauri CLI.** Running `npm run tauri:dev` or any
`cargo` command that triggers `tauri-build` reformats the file. After that, do not trust
line numbers or a previous read — re-read before editing, or apply a full-file rewrite.

**`assetProtocol` requires a cargo feature.** Enabling `security.assetProtocol` in
`tauri.conf.json` fails the build with *"add the `protocol-asset` feature"* unless the
`tauri` dependency also enables `protocol-asset`. Phase 1 serves no files into the
webview, so the asset protocol is deliberately **off**; turn both on together if needed.

**Clippy strictness implies two library habits.** With `-D warnings`, `clippy` rejects
hand-written `impl Default` on fieldless enums (use `#[derive(Default)]` + `#[default]`)
and `sort_by(|a, b| b.x.cmp(&a.x))` (use `sort_by_key(|t| Reverse(t.x))`).

**Two files must change together for any setting.** Adding or renaming a setting means
editing both:
- `src-tauri/src/config/defaults.rs` — `DEFAULTS` (`("dotted.key", "json")`)
- `src/shared/settings.ts` — `SETTING_KEYS`, `SettingsDocument`, `DEFAULT_SETTINGS`,
  and `coerceSettings`

`src/stores/settings.ts` also needs its `KEY_TO_PATH` entry. The store calls
`coerceSettings` on load, so a missing default degrades silently instead of throwing —
which is why the three-way parity matters.

**Rust commands are registered by hand.** Adding a `#[tauri::command]` has no effect
until it is listed in `commands::handlers()` in `src-tauri/src/commands/mod.rs`. Missing
that step produces a runtime "command not found", not a compile error.

**Invoke argument names are part of the contract.** Commands taking several related
fields use one `args` struct (`{ args: { ... } }` on the JS side); simple commands take
flat named parameters (`{ id }`, `{ conversationId }`). Check
`src-tauri/src/commands/*.rs` before assuming which shape applies.

**Errors are typed, not strings.** Every command returns `AppError`, serialized as
`{ kind, message }`. `invokeCommand` in `src/lib/backend.ts` converts that into
`BackendError`, which callers branch on via `error.kind`
(`not_implemented` | `not_found` | `invalid_input` | `unavailable` | …) — never by
matching on message text.

**Phase 1 refuses rather than fakes.** `agent::UnavailableAgentEngine`,
`tools::dispatch`, `mcp::connect`, `terminal::spawn_unsupported` and
`security::UnavailableSecretStore` all return `NotImplemented`. Do not add placeholder
progress events or synthesised assistant messages; the UI relies on these refusals to
render honest states. There are no agent runs to cancel, and
`commands::agent_commands::cancel_run` intentionally errors.

**Browser dev mode is real and degraded, not mocked.** `npm run dev` without Tauri has
no backend: `isTauriRuntime()` returns `false`, settings persist to `localStorage`, and
any backend call throws `BackendError{kind:"unavailable"}`. Keep new code on that path
working (never assume `window.__TAURI_INTERNALS__` exists).

**The shell CSS is deliberately not scoped.** Global stylesheets in `src/styles/` use
`om-`-prefixed classes driven by `data-*` attributes on `documentElement`
(`data-theme`, `data-accent`, `data-density`, `data-font-size`, `data-reduced-motion`).
`src/lib/theme.ts` is the only writer of those attributes; components must not set them
directly, and reduced motion must be handled there (not per component).

**Fonts are bundled, not fetched.** `@fontsource-variable/inter` and
`@fontsource-variable/jetbrains-mono` are imported in `src/main.tsx`; the CSP has no
remote origins. Do not add a CDN font link.

**Stores are the only writers of persisted state.** UI components call store actions
(`updateSettings`, `createConversation`, …) which handle optimistic updates plus
rollback. Calling `invokeCommand` directly from a component bypasses that and leaves
the store stale.

**Windows paths with spaces are a supported case, and are tested.** Path validation and
containment live in `security::resolve_within`, which resolves the nearest *existing*
ancestor (so a not-yet-created file still validates) and compares against the
canonicalised workspace root. Prefer it over ad-hoc `join` + `starts_with`.

**Never run `tauri dev`/`tauri build` in CI-style verification.** They need a display and
a full bundle toolchain; `npm run build` + `cargo check` + `cargo clippy` + the two test
suites cover everything that can be verified headlessly.
