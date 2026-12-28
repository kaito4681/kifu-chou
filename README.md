# 棋譜帳

将棋ウォーズの棋譜を保存して、一覧で探し、盤で見返すための Web アプリ。

- 本番: https://kifu-chou.kaito4681.workers.dev
- Cloudflare Workers の上で Void（Vite + React）で動く。データは D1、ログインは Better Auth（Google）

## できること

- トップページの「クリップボードから読み込む」か、iPhone のショートカット「棋譜帳に送る」を背面タップに割り当てるなどして棋譜（KIF）を保存する（[docs/shortcut.md](./docs/shortcut.md)）
- 一覧で絞り込む（持ち時間・結果・手番・相手・期間）。自分の名前を登録すると勝ち負けが出る
- 盤で再生する。KIF・CSA でダウンロードする
- ブラウザの中の将棋エンジン（やねうら王 + つようら王11micro）で解析する。評価値のグラフ、悪手・疑問手、最善手と読み筋。盤で分岐を指す・盤面を編集する（[docs/analysis.md](./docs/analysis.md)）

エンジンは利用者のブラウザでだけ動かし、サーバー（Worker）では動かさない。

## 開発

[Nix](https://nixos.org) の開発環境（bun・node など）を使う。

```sh
nix develop          # または direnv
bun install
bun run dev          # http://localhost:5173
```

- ログインを試すには、リポジトリ直下の `.env` に `AUTH_GOOGLE_CLIENT_ID`・`AUTH_GOOGLE_CLIENT_SECRET` を入れる（`src/env.ts`）
- 解析を試すには、エンジンをビルドして `public/engine/` に置く: `nix shell nixpkgs#p7zip -c tools/engine-wasm/build.sh`（Docker を使う）

チェック（CI と同じ）:

```sh
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run build
```

## デプロイ

- main に入ると GitHub Actions が本番（`kifu-chou`）にデプロイする。PR はプレビュー（`kifu-chou-preview`）に出す
- Dependabot の PR は、必須のチェックが通れば自動でマージする（`.github/workflows/dependabot-merge.yml`）

## ドキュメント

| ファイル                                                               | 中身                                     |
| ---------------------------------------------------------------------- | ---------------------------------------- |
| [docs/api.md](./docs/api.md)・[docs/openapi.json](./docs/openapi.json) | API                                      |
| [docs/database.md](./docs/database.md)                                 | データベース                             |
| [docs/shortcut.md](./docs/shortcut.md)                                 | iPhone のショートカット                  |
| [docs/analysis.md](./docs/analysis.md)                                 | ブラウザでの解析、エンジンのビルドと更新 |

## ライセンス

- 棋譜帳のコードは [MIT License](./LICENSE)
- ただし、やねうら王に関わる部分は GPL-3.0（`usi-worker.js` は GPL-3.0-or-later）: `vendor/YaneuraOu`（submodule）、`tools/engine-wasm/single-thread.patch`、`tools/engine-wasm/usi-worker.js`、ビルドしたエンジン（`public/engine/` の `yaneuraou.js`・`yaneuraou.wasm`）
- 評価関数つようら王11micro は MIT（やねうら王プロジェクト）。告知はアプリの `/licenses`
- 棋譜帳は非公式の個人制作物です。「将棋ウォーズ」は HEROZ 株式会社の登録商標です
