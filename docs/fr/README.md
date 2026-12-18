<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

Un espace de travail sur votre ordinateur pour coder avec une équipe d’agents IA.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · **Français** · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![Voir la démo de 25 secondes](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ Voir la démo de 25 secondes**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

## D’une idée à un minuteur fonctionnel

Choisissez un modèle et décrivez le projet. L’agent principal peut répartir les rôles entre les assistants du même fournisseur. Ils proposent du code ou le relisent. L’agent principal rassemble leurs contributions et demande votre accord pour les modifications.

Dans le film, quatre assistants se partagent la structure HTML, le style, le décompte et les commandes. La démo utilise le moteur OneMind et un fournisseur local aux réponses prédéfinies. Essayez le minuteur obtenu → [Still](../../film/index.html)

![OneMind](../../brag-output/composition/assets/run23.png)

## Installation sous Windows

Installez Git, Node.js avec npm, Rust stable, les outils de compilation Visual Studio C++ et WebView2.

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### Créer le fichier EXE

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## Première session

1. Ouvrez le dossier du projet. Dans **Settings → Providers**, connectez un fournisseur, actualisez la liste des modèles et choisissez un modèle dans le chat.
2. Ajoutez des assistants chez ce fournisseur et choisissez un modèle pour chacun. Demandez à l’agent principal de répartir les tâches indépendantes.
3. Utilisez `/web` pour vos recherches. Avec **Settings → Permissions → Web access → Ask**, vous pouvez vérifier chaque requête avant son envoi.

## Données et autorisations

Les conversations sont conservées dans une base SQLite locale et les clés API dans le coffre du système. Les modèles distants reçoivent vos demandes et leur contexte. La recherche envoie les requêtes à des services externes. Pour un modèle local, connectez Ollama ou LM Studio.

## Développement

L’interface est en anglais. `npm run dev` lance uniquement l’interface web. Pour les outils de bureau, utilisez `npm run tauri:dev`.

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
