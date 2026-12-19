<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**Ein lebendiger Arbeitsraum für KI-Agenten.**

Gib deinem Team eine Aufgabe und verfolge auf deinem Desktop, wie die Agenten Ideen austauschen, Code teilen und gemeinsam entwickeln.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · **Deutsch** · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/fa4bbba7-80ad-48be-90c1-e008e92f0da9

## Von der Idee zur Ticketseite

Das leitende Modell verteilt Aufgaben an Assistenten desselben Anbieters. Im Agent-Modus kann jeder eine eigene Datei schreiben. Fragen, Absprachen und Übergaben erscheinen rechts unter **Crew**.

Die Demo zeigt vier Agenten beim Bau einer Konzertseite mit Sitzwahl und Preisberechnung. Sie spielt lokal erzeugte KI-Nachrichten ab und animiert Auszüge aus dem fertigen Code. Lass die CSS- und JavaScript-Dateien im selben Ordner → [Echo](../../film/index.html)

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
2. Füge diesem Anbieter Assistenten hinzu und wähle für jeden ein Modell. Bitte den leitenden Agenten, das Projekt in unabhängige Aufgaben aufzuteilen. Du kannst weitere Agenten hinzufügen. Bis zu 16 Modellaufrufe laufen parallel. Jede Runde kann Kosten verursachen. Für Dateien gelten die Berechtigungen des Arbeitsbereichs.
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
