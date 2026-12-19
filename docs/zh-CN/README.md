<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**为 AI 智能体打造的活力工作空间。**

告诉团队你想做什么，在桌面上看智能体交流想法、共享代码，一起完成项目。

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · **简体中文** · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**[↓ 下载 Windows 版 · x64](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe)**　 ·　 [v1.0.0](https://github.com/eYushaa/OneMind/releases/tag/v1.0.0)

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## 跨服务商组建团队

选择主控模型，点击名称下方的智能体数量。通过 **Add agent** 为每个智能体选择不同的服务商和模型，在 **Crew** 中查看协作过程。

演示使用本地模型生成的对话和代码动画，展示配送路线规划器的开发过程。你可以比较 120 条路线，更改站点并导出 CSV 清单。 → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## 团队如何协作

- **分工并行** — 协调者分配角色。多个智能体可以同时编写不同文件，并在函数完成后通知需要调用它的队友。
- **跟进讨论** — 在 **Crew** 面板中查看谁提出了修改请求，以及其他成员如何回应。聊天回复会逐步显示。
- **审核更改** — 开启 **Ask before changes** 即可预览拟议的文件修改。还可以在发送前单独确认网页搜索的具体内容。

### 和团队一起试试

> 开发一个配送规划工具。让三个智能体分别负责路线评分、地图和 CSV 导出。先约定统一的站点数据格式，再测试删除一个站点后会发生什么。

## 在 Windows 上安装

[下载 Windows 版](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe) · 运行安装程序，然后打开 OneMind。界面语言为英语。

## 首次使用

1. 打开项目文件夹。在 **Settings → Providers** 中连接服务商，刷新模型列表，然后在聊天中选择模型。
2. 为每个智能体选择服务商和模型。让主智能体将项目拆分为独立任务。 可按需添加智能体，最多同时发起 16 个模型请求。每轮可能产生费用。文件操作遵循工作区权限。
3. 使用 `/web` 发起搜索。选择 **Settings → Permissions → Web access → Ask**，即可在发送前确认搜索内容。

## 数据与权限

对话保存在本地 SQLite 数据库中，API 密钥保存在系统凭据库中。云端模型会收到你发送的提示和相关上下文。搜索请求会发送至外部服务。若要使用本地模型，可连接 Ollama 或 LM Studio。

---

[SolidJS](../../src/)　 ·　 [Rust](../../src-tauri/src/)　 ·　 [Brag](../../film/PRODUCTION.md)　 ·　 [Lobe Icons](../../src/assets/providers/LICENSE)
