<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

Eine Desktop-App zum Programmieren mit einem Team aus KI-Agenten.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · **Deutsch** · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![25 Sekunden ansehen](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ 25 Sekunden ansehen**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

## Von der Idee zum funktionierenden Timer

Wähle ein Modell und beschreibe dein Projekt. Der leitende Agent kann Assistenten desselben Anbieters Rollen zuweisen. Sie liefern Entwürfe oder prüfen Code. Der leitende Agent führt die Ergebnisse zusammen und bittet um Freigabe für Änderungen.

Im Film übernehmen vier Assistenten HTML, Gestaltung, Zeitmessung und Bedienelemente. Die Demo läuft mit der OneMind-Engine und einem lokalen Anbieter mit vorgegebenen Antworten. Probiere den Timer aus → [Still](../../film/index.html)

![OneMind](../../brag-output/composition/assets/run23.png)

## Installation unter Windows

Installiere Git, Node.js mit npm, Rust Stable, die Visual Studio C++ Build Tools und WebView2.

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### EXE erstellen

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## Erste Schritte

1. Öffne einen Projektordner. Verbinde unter **Settings → Providers** einen Anbieter, aktualisiere die Modellliste und wähle im Chat ein Modell.
2. Füge diesem Anbieter Assistenten hinzu und wähle für jeden ein Modell. Bitte den leitenden Agenten, das Projekt in unabhängige Aufgaben aufzuteilen.
3. Mit `/web` startest du eine Recherche. Unter **Settings → Permissions → Web access → Ask** kannst du die Anfrage vor dem Versand prüfen.

## Daten und Berechtigungen

Chats liegen lokal in SQLite, API-Schlüssel im Anmeldedatenspeicher des Systems. Cloud-Modelle erhalten deine Eingaben und den zugehörigen Kontext. Suchanfragen gehen an externe Dienste. Für lokale Modelle kannst du Ollama oder LM Studio verbinden.

## Entwicklung

Die Oberfläche ist auf Englisch. `npm run dev` startet nur die Weboberfläche. Für die Desktop-Werkzeuge verwende `npm run tauri:dev`.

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
