<div align="center">

<img src="src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

A desktop workspace for coding with a team of AI agents.

**English** · [Türkçe](docs/tr/README.md) · [Deutsch](docs/de/README.md) · [Français](docs/fr/README.md) · [Русский](docs/ru/README.md) · [العربية](docs/ar/README.md) · [简体中文](docs/zh-CN/README.md) · [עברית](docs/he/README.md) · [日本語](docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![Watch the 36-second demo](brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ Watch the 36-second demo**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](brag-output/brag.mp4)

</div>

## From a prompt to a working timer

The lead model assigns roles to assistants on the same provider. In Agent mode each can write its own file. Assistants can ask one another questions, share interfaces and hand off work. Follow the conversation in the right panel under **Crew**.

The demo replays local AI messages and shows four agents building a focus timer. The parallel typing scene animates excerpts from the final code. Open the sample with its CSS and JavaScript files in the same folder → [Still](film/index.html)

![OneMind](brag-output/composition/assets/run34.png)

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
2. Add assistants under that provider and choose a model for each. Ask the lead to divide a project into independent tasks. You can add agents as needed. Up to 16 model calls can run in parallel. Each round may incur provider charges. File actions use the workspace permission settings.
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
