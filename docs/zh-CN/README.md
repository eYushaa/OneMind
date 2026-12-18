<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

在桌面端与一组 AI 智能体协作编程。

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · **简体中文** · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![观看 36 秒演示](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ 观看 36 秒演示**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

## 从一个想法到可运行的计时器

主模型为同一服务商下的助手分配角色。在 Agent 模式下，各助手可以编写自己的文件，相互提问并交接工作。在右侧的 **Crew** 标签页中查看对话。

视频展示四个智能体合作制作计时器，回放本地模型生成的对话，并用最终代码片段呈现并行输入动画。运行示例时，请将 CSS 和 JavaScript 文件放在同一目录中 → [Still](../../film/index.html)

![OneMind](../../brag-output/composition/assets/run34.png)

## 在 Windows 上安装

安装 Git、含 npm 的 Node.js、稳定版 Rust、Visual Studio C++ Build Tools 和 WebView2。

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### 生成 EXE 文件

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## 首次使用

1. 打开项目文件夹。在 **Settings → Providers** 中连接服务商，刷新模型列表，然后在聊天中选择模型。
2. 在同一服务商下添加助手，分别选择模型。让主智能体将项目拆分为独立任务。 可按需添加智能体，最多同时发起 16 个模型请求。每轮可能产生费用。文件操作遵循工作区权限。
3. 使用 `/web` 发起搜索。选择 **Settings → Permissions → Web access → Ask**，即可在发送前确认搜索内容。

## 数据与权限

对话保存在本地 SQLite 数据库中，API 密钥保存在系统凭据库中。云端模型会收到你发送的提示和相关上下文。搜索请求会发送至外部服务。若要使用本地模型，可连接 Ollama 或 LM Studio。

## 开发

应用界面为英文。`npm run dev` 仅预览前端。要使用桌面工具，请运行 `npm run tauri:dev`。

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

[SolidJS](../../src/)　 ·　 [Rust](../../src-tauri/src/)　 ·　 [Brag](../../film/PRODUCTION.md)　 ·　 [Lobe Icons](../../src/assets/providers/LICENSE)
