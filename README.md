<div align="center">

<img src="src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

A desktop workspace for coding with a team of AI agents.

**English** · [Türkçe](docs/tr/README.md) · [Deutsch](docs/de/README.md) · [Français](docs/fr/README.md) · [Русский](docs/ru/README.md) · [العربية](docs/ar/README.md) · [简体中文](docs/zh-CN/README.md) · [עברית](docs/he/README.md) · [日本語](docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![Watch the 25-second demo](brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ Watch the 25-second demo**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](brag-output/brag.mp4)

</div>

## From a prompt to a working timer

Pick a model and describe the project. The lead agent can assign roles to assistants on the same provider. Each assistant returns a draft or review. The lead combines their work and requests permission for changes.

In the film, four assistants split the markup, styles, countdown and controls. The demo uses a scripted local provider and the real OneMind engine. Try the resulting timer → [Still](film/index.html)

![OneMind](brag-output/composition/assets/run23.png)

## Set up OneMind on Windows

Install Git, Node.js with npm, stable Rust, Visual Studio C++ Build Tools and WebView2.

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### Build the executable

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## Your first session

1. Choose a project folder. In **Settings → Providers**, connect a provider and refresh its models. Select a model in chat.
2. Add assistants under that provider and choose a model for each. Ask the lead to divide a project into independent tasks.
3. Use `/web` to research a topic. **Settings → Permissions → Web access → Ask** lets you review the query before sending it.

## Data and permissions

Conversations stay in local SQLite storage. API keys use the system credential vault. Cloud models receive the prompts and context you send. Web search sends queries to external services. For local inference, connect Ollama or LM Studio.

## Development

The interface is in English. `npm run dev` previews the frontend only. Use `npm run tauri:dev` for desktop tools.

```powershell
npm run build
npm test
cd src-tauri
cargo check --all-targets
cargo clippy --all-targets -- -D warnings
cargo test --lib
cargo test --test provider_discovery
```

---

[SolidJS](src/)　 ·　 [Rust](src-tauri/src/)　 ·　 [Brag](film/PRODUCTION.md)　 ·　 [Lobe Icons](src/assets/providers/LICENSE)
