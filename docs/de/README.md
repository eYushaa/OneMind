<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**Ein lebendiger Arbeitsraum für KI-Agenten.**

Gib deinem Team eine Aufgabe und verfolge auf deinem Desktop, wie die Agenten Ideen austauschen, Code teilen und gemeinsam entwickeln.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · **Deutsch** · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## Ein Team mit mehreren Anbietern

Wähle das leitende Modell und klicke darunter auf die Anzahl der Agenten. Mit **Add agent** kannst du für jeden Agenten einen eigenen Anbieter und ein Modell wählen. Verfolge die Übergaben in **Crew**.

Die Demo zeigt lokale KI-Dialoge und animierten Code für einen Tourenplaner. Vergleiche 120 Routen, ändere die Stopps und exportiere die Liste als CSV. → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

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
2. Wähle für jeden Agenten einen Anbieter und ein Modell. Bitte den leitenden Agenten, das Projekt in unabhängige Aufgaben aufzuteilen. Du kannst weitere Agenten hinzufügen. Bis zu 16 Modellaufrufe laufen parallel. Jede Runde kann Kosten verursachen. Für Dateien gelten die Berechtigungen des Arbeitsbereichs.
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
