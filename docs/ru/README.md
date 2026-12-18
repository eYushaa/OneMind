<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

Настольное приложение для разработки с командой ИИ-агентов.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · **Русский** · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![Смотреть демо · 36 секунд](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ Смотреть демо · 36 секунд**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

## От идеи до работающего таймера

Ведущая модель распределяет роли между помощниками одного провайдера. В режиме Agent каждый может писать свой файл. Вопросы и обсуждение интерфейсов видны на правой панели во вкладке **Crew**.

В ролике четыре агента создают таймер. Диалоги сгенерированы локальной моделью, а одновременный набор кода анимирован по готовым файлам. Оставьте CSS и JavaScript рядом с HTML → [Still](../../film/index.html)

![OneMind](../../brag-output/composition/assets/run34.png)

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
2. Добавьте помощников у того же провайдера и выберите для каждого модель. Попросите ведущего агента разбить проект на независимые задачи. Можно добавлять агентов по мере необходимости. Одновременно выполняется до 16 запросов к моделям. Провайдер может брать плату за каждый раунд. Для файлов действуют разрешения рабочего пространства.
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
