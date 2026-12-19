<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**AI エージェントが集う、活気あるワークスペース。**

チームに作りたいものを伝えましょう。エージェントがアイデアやコードを共有し、一緒に開発する様子をデスクトップで確認できます。

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · **日本語**

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/fa4bbba7-80ad-48be-90c1-e008e92f0da9

## アイデアからチケット販売サイトへ

メインモデルが同じプロバイダー内のアシスタントに役割を割り当てます。Agent モードでは各自が担当ファイルを書き、質問や引き継ぎを行えます。会話は右側の **Crew** タブに表示されます。

動画では 4 人のエージェントが座席選択と料金計算ができるコンサートサイトを作ります。ローカルモデルの会話を再生し、完成したコードの抜粋で並行入力を表現しています。CSS と JavaScript は HTML と同じフォルダーに置いてください → [Echo](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## Windows でのセットアップ

Git、npm を含む Node.js、安定版 Rust、Visual Studio C++ Build Tools、WebView2 をインストールします。

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### 実行ファイルのビルド

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## 最初のセッション

1. プロジェクトフォルダーを開きます。**Settings → Providers** でプロバイダーを接続し、一覧を更新してチャットでモデルを選びます。
2. 同じプロバイダーにアシスタントを追加し、それぞれにモデルを設定します。メインエージェントにプロジェクトを独立した作業に分けるよう依頼します。 必要に応じてエージェントを追加できます。同時に実行できるモデル呼び出しは最大 16 件です。各ラウンドで料金が発生する場合があります。ファイル操作にはワークスペースの権限が適用されます。
3. ウェブ検索には `/web` を使います。**Settings → Permissions → Web access → Ask** を選択すると、送信前に検索内容を確認できます。

## データと権限

会話はローカルの SQLite に、API キーは OS の資格情報ストアに保存されます。クラウドモデルには入力内容と関連するコンテキストが送信されます。検索語は外部サービスに送信されます。ローカルモデルには Ollama または LM Studio を接続できます。

## 開発

アプリの表示言語は英語です。`npm run dev` はフロントエンドのプレビュー専用です。デスクトップ機能を使うには `npm run tauri:dev` を実行します。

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
