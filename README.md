<div align="center">

<img src="src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**A living workspace for AI agents.**

Give your team a brief. Watch agents trade ideas, share code and build together on your desktop.

**English** · [Türkçe](docs/tr/README.md) · [Deutsch](docs/de/README.md) · [Français](docs/fr/README.md) · [Русский](docs/ru/README.md) · [العربية](docs/ar/README.md) · [简体中文](docs/zh-CN/README.md) · [עברית](docs/he/README.md) · [日本語](docs/ja/README.md)

**[↓ Download for Windows · x64](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe)**　 ·　 [v1.0.0](https://github.com/eYushaa/OneMind/releases/tag/v1.0.0)

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## One team across providers

Choose the orchestrator, click the agent count under its name and use **Add agent**. Each teammate can use a different provider and model. Follow handoffs in **Crew**.

The demo replays local AI messages and animates code from a delivery planner. Compare 120 possible routes, change the stops and export a CSV manifest. → [Relay](film/index.html)

![OneMind](brag-output/composition/assets/room4.png)

## How the team works

- **Divide the work** — The orchestrator assigns roles. Agents can write separate files in parallel and share a function as soon as another agent needs it.
- **Follow the conversation** — See who asked for a change and how teammates responded in **Crew**. Watch replies stream into chat.
- **Review changes** — Choose **Ask before changes** to review proposed file edits. Review web searches separately, down to the exact query.

### Try this with your team

> Build a delivery planner. Have one agent work on route scoring, another on the map and a third on CSV export. Agree on a shared stop format first, then test what happens when a stop is removed.

## Set up OneMind on Windows

[Download for Windows](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe) · Run the installer and open OneMind. The interface is in English.

## Your first session

1. Choose a project folder. In **Settings → Providers**, connect a provider and refresh its models. Select a model in chat.
2. Click the agent count beneath the selected orchestrator and choose a model for each. Ask the lead to divide a project into independent tasks. You can add agents as needed. Up to 16 model calls can run in parallel. Each round may incur provider charges. File actions use the workspace permission settings.
3. Use `/web` to research a topic. **Settings → Permissions → Web access → Ask** lets you review the query before sending it.

## Data and permissions

Conversations stay in local SQLite storage. API keys use the system credential vault. Each selected provider can receive delegated tasks, file contents and peer replies. Usage is billed separately by provider. Web search sends queries to external services. For local inference, connect Ollama or LM Studio.

---

[SolidJS](src/)　 ·　 [Rust](src-tauri/src/)　 ·　 [Brag](film/PRODUCTION.md)　 ·　 [Lobe Icons](src/assets/providers/LICENSE)
