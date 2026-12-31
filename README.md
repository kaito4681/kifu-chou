# 棋譜帳

将棋ウォーズの棋譜を保存し、一覧で探して、盤で見返すための Web アプリ。

本番は <https://kifu-chou.kaito4681.workers.dev> で動いている。使い方は[アプリの「使い方」のページ](https://kifu-chou.kaito4681.workers.dev/usage)にある。

Cloudflare Workers で動く。フレームワークは Void（Vite + React）、データベースは D1、ログインは Better Auth（Google）を使う。

## できること

<img src="./docs/images/howto.gif" alt="iPhone で、将棋ウォーズの棋譜をコピーし、背面タップ（トリプルタップ）で棋譜帳に保存して、解析するまでの動画" width="280">

iPhone で、棋譜を保存して解析するまでの流れ（18 秒）。

1. 将棋ウォーズの棋譜解析で、棋譜をコピーする。
2. 背面タップ（トリプルタップ）で、ショートカット「棋譜帳に送る」を動かす。
3. 「保存しました」と出たら、「ページを開く」で棋譜帳を開く。
4. 保存した対局が、棋譜帳で開く。
5. 「解析する」を押すと、評価値のグラフと悪手・疑問手が出る。
6. 最善手の読み筋を、盤で 1 手ずつ動かす。

この動画は、iPhone の画面収録から `tools/howto-video/build.sh` で作る。

棋譜帳でできることは、次のとおり。

- トップページの「クリップボードから読み込む」を押すか、iPhone のショートカット「棋譜帳に送る」を背面タップに割り当てるなどして、棋譜（KIF）を保存する。ショートカットの仕組みは [docs/shortcut.md](./docs/shortcut.md) にある。
- 一覧を持ち時間・結果・手番・相手・期間などで絞り込む。自分の名前を登録しておくと、勝ち負けが出る。
- 盤で再生し、KIF・CSA 形式でダウンロードする。
- ブラウザの中で動く将棋エンジン（やねうら王。評価関数はつようら王11micro）で解析し、評価値のグラフ、悪手・疑問手、最善手と読み筋を出す。
- 盤で駒を動かして分岐を作り、盤面を編集する。

エンジンは利用者のブラウザの中だけで動かし、サーバー（Cloudflare Workers）では動かさない。解析の結果もサーバーに送らない。詳しくは [docs/analysis.md](./docs/analysis.md) にある。

## 開発

[Nix](https://nixos.org) の開発環境（Bun・Node.js など）を使う。依存パッケージは、開発環境に入るときに自動で入る。

```sh
git clone --recurse-submodules https://github.com/kaito4681/kifu-chou.git
cd kifu-chou
nix develop    # direnv を使うなら direnv allow
bun run dev    # http://localhost:5173
```

ログインを試すには、リポジトリ直下の `.env` に `AUTH_GOOGLE_CLIENT_ID` と `AUTH_GOOGLE_CLIENT_SECRET` を書く。Google 側の設定（リダイレクト URI）は `src/env.ts` のコメントにある。

解析を試すには、エンジンをビルドする。Docker が要る。ビルドしていなくても、「解析する」がエラーを出すだけで、ほかの画面は動く。

```sh
git submodule update --init    # clone のときに submodule を取っていない場合
nix shell nixpkgs#p7zip -c tools/engine-wasm/build.sh    # public/engine/ に置く
```

PR を出す前に、次のチェックを動かす。CI でも同じものを動かす。

```sh
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run build
```

## デプロイ

- main にマージすると、GitHub Actions が本番の Worker（`kifu-chou`）にデプロイする。
- PR はプレビュー用の Worker（`kifu-chou-preview`）にデプロイする。フォークと Dependabot の PR はデプロイしない。
- Dependabot の PR は、必須のチェックが通れば自動でマージする（`.github/workflows/dependabot-merge.yml`）。

## ドキュメント

| ファイル                                                               | 内容                                     |
| ---------------------------------------------------------------------- | ---------------------------------------- |
| [docs/api.md](./docs/api.md)・[docs/openapi.json](./docs/openapi.json) | API の設計                               |
| [docs/database.md](./docs/database.md)                                 | データベースの設計                       |
| [docs/shortcut.md](./docs/shortcut.md)                                 | iPhone のショートカット                  |
| [docs/analysis.md](./docs/analysis.md)                                 | ブラウザでの解析、エンジンのビルドと更新 |
| [docs/security.md](./docs/security.md)                                 | セキュリティのヘッダーと CSP             |

## ライセンス

棋譜帳のコードは [MIT License](./LICENSE) で公開する。ただし、次のものは別のライセンスに従う。

| 対象                                                                                                                         | ライセンス                                  |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `vendor/YaneuraOu`（submodule）                                                                                              | GPL-3.0                                     |
| `tools/engine-wasm/yaneuraou-wasm.patch`                                                                                     | GPL-3.0                                     |
| `tools/engine-wasm/usi-worker.js`                                                                                            | GPL-3.0-or-later                            |
| ビルドしたエンジン（`public/engine/` の `yaneuraou.js`・`yaneuraou.wasm`・`yaneuraou-threads.js`・`yaneuraou-threads.wasm`） | GPL-3.0                                     |
| 評価関数 つようら王11micro（`nn.bin`・`progress.bin`、ビルドのときに取得）                                                   | MIT（Copyright (c) 2026 YaneuraOu project） |
| `public/licenses/` のライセンス文（`GPL-3.0.txt`・`tsuyouraou-11micro.txt`）                                                 | それぞれの著作者の条件                      |

ライセンスの表記と全文は、アプリの `/licenses` にある。

棋譜帳は個人が作った非公式のアプリで、HEROZ 株式会社・将棋ウォーズとは関係ない。「将棋ウォーズ」は HEROZ 株式会社の商標または登録商標である。
