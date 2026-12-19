<div align="center">

<img src="src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**A living workspace for AI agents.**

Give your team a brief. Watch agents trade ideas, share code and build together on your desktop.

**English** · [Türkçe](docs/tr/README.md) · [Deutsch](docs/de/README.md) · [Français](docs/fr/README.md) · [Русский](docs/ru/README.md) · [العربية](docs/ar/README.md) · [简体中文](docs/zh-CN/README.md) · [עברית](docs/he/README.md) · [日本語](docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## One team across providers

Choose the orchestrator, click the agent count under its name and use **Add agent**. Each teammate can use a different provider and model. Follow handoffs in **Crew**.

The demo replays local AI messages and animates code from a delivery planner. Compare 120 possible routes, change the stops and export a CSV manifest. → [Relay](film/index.html)

![OneMind](brag-output/composition/assets/room4.png)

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
2. Click the agent count beneath the selected orchestrator and choose a model for each. Ask the lead to divide a project into independent tasks. You can add agents as needed. Up to 16 model calls can run in parallel. Each round may incur provider charges. File actions use the workspace permission settings.
3. Use `/web` to research a topic. **Settings → Permissions → Web access → Ask** lets you review the query before sending it.

## Data and permissions

Conversations stay in local SQLite storage. API keys use the system credential vault. Each selected provider can receive delegated tasks, file contents and peer replies. Usage is billed separately by provider. Web search sends queries to external services. For local inference, connect Ollama or LM Studio.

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
