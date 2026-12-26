# ひきだし

気になった言葉を書きとめ、AIのクイズで知識を広げる、自分用のWebアプリ（PWA）。

- メモ、クイズの履歴、APIキーは端末の中（IndexedDB）だけに保存する。リポジトリには入れない。
- AIを使うときは、必要なメモを端末から直接 Claude API に送る。
- 画面やコードを変えたら `sw.js` の `VERSION` を上げる。

## 開発

    npm install
    npm test
    npm run vendor   # Anthropic SDK をブラウザ用にまとめ直す
    python -m http.server 8123

`js/parse.js` メモの読み取り ／ `js/plan.js` 出題の配分 ／ `js/ai.js` AIへの指示 ／ `js/app.js` 画面
