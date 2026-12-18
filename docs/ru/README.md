<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

Настольное приложение для разработки с командой ИИ-агентов.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · **Русский** · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![Смотреть демо · 25 секунд](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ Смотреть демо · 25 секунд**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

## От идеи до работающего таймера

Выберите модель и опишите проект. Ведущий агент может назначать роли помощникам одного провайдера. Они предлагают код или проверяют его. Ведущий агент объединяет результаты и запрашивает разрешение на изменения.

В ролике четыре помощника отвечают за разметку, стили, обратный отсчёт и кнопки. В демонстрации используется движок OneMind и локальный провайдер с подготовленными ответами. Попробуйте готовый таймер → [Still](../../film/index.html)

![OneMind](../../brag-output/composition/assets/run23.png)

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
2. Добавьте помощников у того же провайдера и выберите для каждого модель. Попросите ведущего агента разбить проект на независимые задачи.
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
