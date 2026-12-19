<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**Un espace de travail vivant pour les agents IA.**

Confiez un projet à votre équipe et suivez sur votre ordinateur les échanges d’idées et de code qui lui donnent vie.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · **Français** · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**[↓ Télécharger pour Windows · x64](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe)**　 ·　 [v1.0.0](https://github.com/eYushaa/OneMind/releases/tag/v1.0.0)

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## Une équipe, plusieurs fournisseurs

Choisissez le modèle principal et cliquez sur le nombre d’agents sous son nom. Avec **Add agent**, choisissez un fournisseur et un modèle pour chaque agent. Suivez les échanges dans **Crew**.

La démo reprend des dialogues générés en local et anime le code d’un planificateur de tournées. Comparez 120 itinéraires, modifiez les arrêts et exportez la liste au format CSV. → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## Le travail en équipe

- **Répartir les tâches** — L’orchestrateur attribue les rôles. Les agents peuvent travailler en parallèle sur plusieurs fichiers et prévenir leurs collègues dès qu’une fonction est prête.
- **Suivre les échanges** — Dans **Crew**, voyez qui demande une modification et comment les autres agents répondent. Les réponses apparaissent au fil de la rédaction.
- **Vérifier les modifications** — Activez **Ask before changes** pour examiner les modifications de fichiers proposées. Vous pouvez aussi vérifier le texte exact des recherches web avant envoi.

### À essayer en équipe

> Créez un planificateur de livraisons. Confiez le calcul des itinéraires, la carte et l’export CSV à trois agents. Convenez du format des arrêts, puis testez la suppression d’un arrêt.

## Installation sous Windows

[Télécharger pour Windows](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe) · Lancez le programme d’installation et ouvrez OneMind. L’interface est en anglais.

## Première session

1. Ouvrez le dossier du projet. Dans **Settings → Providers**, connectez un fournisseur, actualisez la liste des modèles et choisissez un modèle dans le chat.
2. Choisissez un fournisseur et un modèle pour chaque agent. Demandez à l’agent principal de répartir les tâches indépendantes. Ajoutez autant d’agents que nécessaire. Jusqu’à 16 appels peuvent s’exécuter en parallèle. Chaque tour peut être facturé. Les autorisations du projet s’appliquent aux fichiers.
3. Utilisez `/web` pour vos recherches. Avec **Settings → Permissions → Web access → Ask**, vous pouvez vérifier chaque requête avant son envoi.

## Données et autorisations

Les conversations sont conservées dans une base SQLite locale et les clés API dans le coffre du système. Les modèles distants reçoivent vos demandes et leur contexte. La recherche envoie les requêtes à des services externes. Pour un modèle local, connectez Ollama ou LM Studio.

---

[SolidJS](../../src/)　 ·　 [Rust](../../src-tauri/src/)　 ·　 [Brag](../../film/PRODUCTION.md)　 ·　 [Lobe Icons](../../src/assets/providers/LICENSE)
