# 棋譜の解析

対局の各局面を将棋エンジンで読み、評価値と最善手・読み筋を対局の詳細ページに出す。

**エンジンは自分のパソコンだけで動かす。** アプリ（Cloudflare Worker）ではエンジンも評価関数も動かさない。Worker は送られてきた結果を D1 に保存し、ページに出すだけ。

```
自分のパソコン                                       アプリ（Worker）
  tools/analyze ── GET /api/analysis/pending ──▶  まだ解析していない対局
       │        ── GET /api/games/{id} ─────────▶  KIF
       │ やねうら王 + 評価関数で読む
       └──────── PUT /api/games/{id}/analysis ─▶  D1 の game_analysis に保存 → 詳細ページのグラフ
```

## 使うエンジン

| もの     | 中身                                                                                                                              | ライセンス |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| エンジン | [やねうら王](https://github.com/yaneurao/YaneuraOu) V9.00（標準 NNUE 版）。ソースからビルドする（約 1MB）                         | GPL-3.0    |
| 評価関数 | [tanuki-](https://github.com/nodchip/tanuki-) の『Háo』（halfkp_256x2-32-32）。ダウンロード 24MB、展開して 64MB。`FV_SCALE` は 20 | GPL-3.0    |

選んだ理由:

- CPU だけで動き、GPU は要らない。Linux（x86_64・arm64）と macOS（Apple シリコン・Intel）でビルドできる
- 評価関数が小さい（深層学習系のエンジンは数百 MB〜数 GB）
- 1 手 0.3〜1 秒でもアマチュアの対局を見るには十分に強い
- どちらも GPL-3.0 で、自分のパソコンで使うのに制限がない。ダウンロードに同意の画面などもない

エンジンも評価関数も Git には入れない（`.engine/` は `.gitignore` 済み）。版とハッシュは固定している（`tools/engine/*.nix`・`tools/engine/setup.sh`）。

## 準備

```sh
tools/engine/setup.sh
```

- nix があれば `nix build .#yaneuraou .#eval-hao` でビルドし、`.engine/` にリンクを置く
- nix がなければ（macOS など）`USE_NIX=0 tools/engine/setup.sh`。curl・make・clang++・7zz（または 7z）を使う。macOS は Xcode のコマンドラインツールと `brew install sevenzip`
- AVX2 のない古い x86_64 の CPU は、nix では自動で `yaneuraou-sse42` を使う。nix を使わないときは `TARGET_CPU=SSE42` を付ける
- 別の場所のエンジンを使うときは `ENGINE_PATH`（実行ファイル）と `EVAL_DIR`（評価関数のディレクトリ）を指定する。USI のエンジンならやねうら王でなくても動く

確かめる:

```sh
bun tools/analyze/cli.ts check
# YaneuraOu NNUE 9.00git 64AVX2 / Hao (tanuki- 2023-05-08)
```

## 使い方

手元の KIF を解析して JSON を出す（ネットにつながなくてよい）:

```sh
bun tools/analyze/cli.ts file game.kif > analysis.json
```

アプリの対局を解析して送るには、API トークンが要る。マイページの「API トークン」で、権限「解析ツール」（`analysis`）にチェックを入れて作り、表示されたトークンを `KIFU_TOKEN` に入れる（トークンは作ったときにしか見えない）。

- このトークンで呼べるのは、解析に使う API だけ（`GET /api/analysis/pending`・`GET /api/games`・`GET /api/games/{id}`・`PUT /api/games/{id}/analysis`）。対局を消したり、棋譜を送ったりはできない
- 送る回数の制限（[`api.md`](./api.md) の「送る回数の制限」）は棋譜を送る `POST /api/games` だけで、解析にはかからない
- Cookie では使えない。トークンを取り消すと、すぐに 401 で止まる

アプリの対局を解析して送る:

```sh
export KIFU_APP_URL=https://kifu-chou.example.workers.dev   # 手元の開発サーバーなら http://localhost:5231
export KIFU_TOKEN=kc_...                                    # 権限「解析ツール」（analysis）の API トークン
bun tools/analyze/cli.ts upload --limit 10          # まだ解析していない対局を新しい順に 10 局
bun tools/analyze/cli.ts upload --game <対局の ID>   # この対局を解析し直す（何度でも指定できる）
bun tools/analyze/cli.ts upload --dry-run --limit 1  # 送らずに結果を出す
```

- 読みの量: `--byoyomi 1000`（1 手のミリ秒、既定）か `--nodes 1000000`（1 手の局面の数。同じ結果になりやすい）
- そのほか: `--threads`（既定 4 まで）、`--hash`（MB、既定 256）、`--pv`（残す読み筋の手の数、既定 5）、`--option 名前=値`（USI の option）、`--timeout`
- 1 局 120 手・1 手 1 秒なら 2 分ほど
- エンジンが落ちた・答えなくなったときは、その対局を失敗として次の対局に進む（エンジンは起動し直す）。ログインの誤り（401・403）ではすぐ止める

## 結果の形

`plies[n]` は n 手指したあとの局面（`plies[0]` は開始局面）。

```json
{
  "engine": "YaneuraOu NNUE 9.00git 64AVX2 / Hao (tanuki- 2023-05-08)",
  "settings": { "byoyomiMs": 1000, "nodes": null },
  "plies": [
    { "cp": 64, "mate": null, "pv": ["2g2f", "8c8d", "7g7f"] },
    { "cp": null, "mate": -3, "pv": ["5a4b", "G*4c", "4b5a"] }
  ]
}
```

- 点数は先手から見た値（エンジンは手番の側から見た値を返すので、後手の番では符号を変える）
- `cp` は評価値、`mate` は詰みまでの手数（正なら先手が詰ます）。どちらかだけが入る
- `pv` の最初が最善手。投了の局面では空
- `file` の出力はこの形のまま `PUT /api/games/{id}/analysis` に送れる

## 画面

対局の詳細ページの盤の下に出す。

- 今の手数の評価値・最善手・読み筋（`☗２六歩` のような書き方）
- 評価値のグラフ。先手から見た値で、±3000 で切る。詰みは端に描く。押す・なぞるとその手に移る
- 読み上げではグラフの代わりに、先手と後手それぞれが最もよかった手数と点数を読む
- 解析していない対局では、このページへの短い案内だけを出す

## コード

| 場所                   | 中身                                                          |
| ---------------------- | ------------------------------------------------------------- |
| `tools/engine/`        | エンジンと評価関数のビルド（nix とスクリプト）                |
| `tools/analyze/`       | USI のやり取り・解析・アプリとの読み書き・CLI（bun で動かす） |
| `src/analysis/`        | 結果の型・検証（zod）・D1 への保存・画面の計算                |
| `src/components/game/` | `AnalysisPanel`・`EvalGraph`                                  |

`tools/` は `src/` から読み込まないので、Worker のバンドルには入らない。
