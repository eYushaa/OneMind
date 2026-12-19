<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**Ein lebendiger Arbeitsraum für KI-Agenten.**

Gib deinem Team eine Aufgabe und verfolge auf deinem Desktop, wie die Agenten Ideen austauschen, Code teilen und gemeinsam entwickeln.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · **Deutsch** · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**[↓ Für Windows herunterladen · x64](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe)**　 ·　 [v1.0.0](https://github.com/eYushaa/OneMind/releases/tag/v1.0.0)

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## Ein Team mit mehreren Anbietern

Wähle das leitende Modell und klicke darunter auf die Anzahl der Agenten. Mit **Add agent** kannst du für jeden Agenten einen eigenen Anbieter und ein Modell wählen. Verfolge die Übergaben in **Crew**.

Die Demo zeigt lokale KI-Dialoge und animierten Code für einen Tourenplaner. Vergleiche 120 Routen, ändere die Stopps und exportiere die Liste als CSV. → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## So arbeitet das Team

- **Aufgaben verteilen** — Der Orchestrator verteilt die Rollen. Agenten können parallel an verschiedenen Dateien arbeiten und einander Bescheid geben, sobald eine benötigte Funktion bereitsteht.
- **Gespräche verfolgen** — In **Crew** siehst du, wer eine Änderung anfragt und wie das Team reagiert. Im Chat erscheinen Antworten schon beim Schreiben.
- **Änderungen prüfen** — Mit **Ask before changes** prüfst du geplante Dateiänderungen. Bei Websuchen kannst du die genaue Anfrage separat freigeben.

### Zum Ausprobieren

> Baut einen Lieferplaner. Verteilt Routenbewertung, Karte und CSV-Export auf drei Agenten. Einigt euch zuerst auf ein Datenformat für die Stopps. Testet dann, was beim Entfernen eines Stopps passiert.

## Installation unter Windows

[Für Windows herunterladen](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe) · Starte das Installationsprogramm und öffne OneMind. Die Benutzeroberfläche ist auf Englisch.

## Erste Schritte

1. Öffne einen Projektordner. Verbinde unter **Settings → Providers** einen Anbieter, aktualisiere die Modellliste und wähle im Chat ein Modell.
2. Wähle für jeden Agenten einen Anbieter und ein Modell. Bitte den leitenden Agenten, das Projekt in unabhängige Aufgaben aufzuteilen. Du kannst weitere Agenten hinzufügen. Bis zu 16 Modellaufrufe laufen parallel. Jede Runde kann Kosten verursachen. Für Dateien gelten die Berechtigungen des Arbeitsbereichs.
3. Mit `/web` startest du eine Recherche. Unter **Settings → Permissions → Web access → Ask** kannst du die Anfrage vor dem Versand prüfen.

## Daten und Berechtigungen

Chats liegen lokal in SQLite, API-Schlüssel im Anmeldedatenspeicher des Systems. Cloud-Modelle erhalten deine Eingaben und den zugehörigen Kontext. Suchanfragen gehen an externe Dienste. Für lokale Modelle kannst du Ollama oder LM Studio verbinden.

---

[SolidJS](../../src/)　 ·　 [Rust](../../src-tauri/src/)　 ·　 [Brag](../../film/PRODUCTION.md)　 ·　 [Lobe Icons](../../src/assets/providers/LICENSE)
