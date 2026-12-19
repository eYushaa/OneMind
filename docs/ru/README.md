<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**Живое рабочее пространство для ИИ-агентов.**

Опишите задачу и наблюдайте на своём компьютере, как агенты обмениваются идеями, делятся кодом и вместе создают проект.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · **Русский** · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## Одна команда, разные провайдеры

Выберите модель-оркестратор и нажмите на число агентов под её названием. Через **Add agent** назначьте каждому агенту модель и провайдера. Следите за передачей задач в **Crew**.

В ролике показаны диалоги локальных моделей и анимация кода планировщика доставок. Сравните 120 маршрутов, измените остановки и выгрузите список в CSV. → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## Установка в Windows

Установите Git, Node.js с npm, стабильную версию Rust, Visual Studio C++ Build Tools и WebView2.

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### Сборка EXE

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## Первый запуск

1. Откройте папку проекта. В меню **Settings → Providers** подключите провайдера, обновите список моделей и выберите модель в чате.
2. Выберите для каждого агента провайдера и модель. Попросите ведущего агента разбить проект на независимые задачи. Можно добавлять агентов по мере необходимости. Одновременно выполняется до 16 запросов к моделям. Провайдер может брать плату за каждый раунд. Для файлов действуют разрешения рабочего пространства.
3. Для поиска используйте `/web`. Выберите **Settings → Permissions → Web access → Ask**, чтобы проверять запросы перед отправкой.

## Данные и разрешения

История чатов хранится в локальной базе SQLite, а ключи API — в системном хранилище учётных данных. Облачные модели получают запросы и контекст. Поиск передаёт запросы внешним сервисам. Для локальных моделей подключите Ollama или LM Studio.

## Разработка

Интерфейс на английском языке. `npm run dev` запускает только веб-интерфейс. Для настольных инструментов используйте `npm run tauri:dev`.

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
