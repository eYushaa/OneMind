<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**AI エージェントが集う、活気あるワークスペース。**

チームに作りたいものを伝えましょう。エージェントがアイデアやコードを共有し、一緒に開発する様子をデスクトップで確認できます。

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · **日本語**

**[↓ Windows 版をダウンロード · x64](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe)**　 ·　 [v1.0.0](https://github.com/eYushaa/OneMind/releases/tag/v1.0.0)

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## 異なるプロバイダーで一つのチームを構成

指揮をとるモデルを選び、名前の下のエージェント数をクリックします。**Add agent** から各エージェントのプロバイダーとモデルを選択し、**Crew** でやり取りを確認できます。

動画ではローカルモデルの会話とコードのアニメーションで配送計画アプリの開発を紹介します。120 通りの経路を比較し、配送先を変更して CSV に出力できます。 → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## チームの連携

- **作業を分担** — オーケストレーターが役割を振り分けます。各エージェントは別々のファイルで並行してコードを書き、関数が完成したら、それを待つ仲間に知らせることができます。
- **会話を追う** — **Crew** で誰が変更を依頼し、仲間がどう応じたかを確認できます。チャットには生成中の回答が順次表示されます。
- **変更を確認** — **Ask before changes** を有効にすると、ファイルの変更案を事前に確認できます。ウェブ検索のクエリも送信前に個別に確認できます。

### チームで試す

> 配送計画アプリを作ってください。3 人のエージェントでルートの評価、地図、CSV 出力を分担してください。まず配送先のデータ形式を統一し、次に配送先を 1 件削除したときの動作をテストしてください。

## Windows でのセットアップ

[Windows 版をダウンロード](https://github.com/eYushaa/OneMind/releases/download/v1.0.0/OneMind_1.0.0_x64-setup.exe) · インストーラーを実行して OneMind を開きます。画面の表示言語は英語です。

## 最初のセッション

1. プロジェクトフォルダーを開きます。**Settings → Providers** でプロバイダーを接続し、一覧を更新してチャットでモデルを選びます。
2. エージェントごとにプロバイダーとモデルを選択します。メインエージェントにプロジェクトを独立した作業に分けるよう依頼します。 必要に応じてエージェントを追加できます。同時に実行できるモデル呼び出しは最大 16 件です。各ラウンドで料金が発生する場合があります。ファイル操作にはワークスペースの権限が適用されます。
3. ウェブ検索には `/web` を使います。**Settings → Permissions → Web access → Ask** を選択すると、送信前に検索内容を確認できます。

## データと権限

会話はローカルの SQLite に、API キーは OS の資格情報ストアに保存されます。クラウドモデルには入力内容と関連するコンテキストが送信されます。検索語は外部サービスに送信されます。ローカルモデルには Ollama または LM Studio を接続できます。

---

[SolidJS](../../src/)　 ·　 [Rust](../../src-tauri/src/)　 ·　 [Brag](../../film/PRODUCTION.md)　 ·　 [Lobe Icons](../../src/assets/providers/LICENSE)
