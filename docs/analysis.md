# 対局の解析

対局のページの「解析する」で、将棋エンジンを**利用者のブラウザの中で**動かし、評価値のグラフ・悪手・最善手と読み筋を出す。
エンジンはサーバー（Cloudflare Worker）では動かさない。結果もサーバーに送らず、ブラウザ（IndexedDB）に保存する。

## 前提と方針

- エンジンは [やねうら王](https://github.com/yaneurao/YaneuraOu)（GPL-3.0）を自分たちで WebAssembly にビルドしたもの。評価関数は [つようら王11micro](https://yaneurao.fanbox.cc/posts/12761272)（MIT、約 4.9MB）
- エンジンは **スレッド版** と **1 スレッド版** の 2 つをビルドして配り、ブラウザで選ぶ（下の「スレッド版と 1 スレッド版」）
  - スレッド版は SharedArrayBuffer を使うので、ページが crossOriginIsolated（COOP・COEP のヘッダーが付いている）でないと動かない。すべてのページに付けている（[security.md](security.md)）
  - 1 スレッド版は SharedArrayBuffer を使わないので、どのブラウザでも動く（Emscripten 7 の既定で Safari 15.4 以上）。スレッド版を使えないときと、起動できなかったときに使う
- エンジンと評価関数は「解析する」を押したときに初めて読み込む（`src/analysis/engine.ts` も、そのときに読み込む）。ページを開いただけでは読み込まない
- エンジンは専用の Web Worker で動かし、ページとは USI の文字の行だけでやりとりする
  - Worker には通信をさせない CSP を付けている（`connect-src 'none'`。[security.md](security.md)）。wasm と評価関数はページが取ってきて渡す

## 画面

- **解析する**: 開始局面から最後の局面まで、1 局面 1 秒ずつ順に読む。読んだそばからグラフに出す
  - 全部の局面を読み終えたら、3 秒・5 秒・10 秒と時間をのばして初めから読み直す（`PASS_MOVETIMES`）。読み直した局面から、グラフの値を長く読んだ結果に置き換えていくので、グラフは欠けずにだんだん正確になる
  - 読み直しは、前の時間の探索の続きからではなく、初めから読む（USI の `go movetime` は前の探索を引き継がない。置換表は残るが、測ると深さはほとんど変わらなかった）
  - どこまでの時間で読み直すか（全体の解析の深さ）は 1・3・5・10 秒から選ぶ（既定は 10 秒。`PASS_MAX_MS`）。選んだ時間はブラウザ（localStorage）に覚えておく。1 秒を選ぶと読み直さない
  - 解析の途中で深さを変えると、すぐ合わせる。のばしたら続けて読み直し、短くしたら、それより長い時間で読んでいる局面を止める（それまでに長く読んだ結果は残す）
  - 局面ごとに何秒で読んだかを保存するので、ページを開き直しても続きから読み直す
  - ページが見えないあいだ（ほかのタブ・ほかのアプリ）も止めずに読む。選んだ時間まで読み直し終えたら止まる
  - 時間の目安は、選んだ時間まで読み直し終えるまで（1 局面 1+3+5+10 秒 × 局面の数）。見ている局面を読む時間が間に入るので、実際はもう少しかかる
  - グラフは先手から見た値（上が先手よし）。±3000 で切り、詰みは端に描く。押すとその手に移る
  - 評価値の欄は `+123` のように出し、詰みは `詰み 7 手（先手勝ち）` と書く
- **悪手・疑問手**: 棋譜の欄とグラフに印を付ける（決め方は下の「悪手・疑問手の決め方」）
  - 悪手は赤の地に白い文字で `?? 悪手`、疑問手は黄色の地に濃い文字で `? 疑問手`。グラフの点も同じ色で、グラフの下に凡例を出す
  - 色だけに頼らないよう記号（`??`・`?`）も付ける。文字と地の差は 4.5:1 以上（色は `src/styles/colors.css` の `--color-blunder`・`--color-dubious`）
  - 確かめている間は、凡例の横に `悪手を確かめています（3/7）` と出す
- **今の局面**: 手数を動かすと、150 ミリ秒待ってから、その局面を読み続ける。最善手と読み筋を日本語の符号（`☗７六歩`）で出す（分岐・編集した局面も読む。下の「盤で指す・読み筋・盤面の編集」）
  - 1 秒・2 秒・4 秒・4 秒…と区切って読み、区切りごとに一番深く読めた結果を出す（区切っても置換表が残るので、続けるほど深くなる）
  - 同じ局面は、合わせて 30 秒（`CURRENT_LIMIT_MS`）読んだら止める。全体の解析もしていなければ、解析のボタンは「停止中」になる。別の局面に移ると、また読む
  - 途中で別の局面に移っても、それまでに読んだ時間と結果は覚えておき、戻ったら続きから読む
  - ページが見えないあいだ（ほかのタブ・ほかのアプリ）も止めずに読む。30 秒の上限があるので、読み続けることはない
  - 全体の解析の最初の 1 周（全部の局面を 1 秒で読む）のあいだは、今の局面は最初の 1 区切り（1 秒）だけ読み、グラフを先にそろえる。その結果は全体の解析にも使い、同じ局面を 2 度読まない
  - 最初の 1 周のあとは、今の局面の 1 区切りと全体の解析の 1 局面を交互に読む（別の局面に移ったら、今読んでいる 1 回のあとですぐ読む）
  - スレッド版は、手数を続けて動かしたとき、読んでいる局面を `stop` で止めてすぐ次へ移る。1 スレッド版は探索を途中で止められない（`stop` が効かない）ので、読んでいる区切りか全体の解析の 1 局面を時間まで読んでから次へ移る

## スレッド版と 1 スレッド版

`src/analysis/engine-config.ts` が、ブラウザの値から版と設定を決める。

| 条件                                                                        | 使う版             | Threads                                     |
| --------------------------------------------------------------------------- | ------------------ | ------------------------------------------- |
| `crossOriginIsolated` が true で、`navigator.hardwareConcurrency` が 2 以上 | スレッド版         | `hardwareConcurrency - 1`（2 以上、4 以下） |
| `crossOriginIsolated` が false（ヘッダーがない・古いブラウザ）、CPU が 1 つ | 1 スレッド版       | 1                                           |
| スレッド版を起動できなかった（`usi`・`isready` までにエラーか時間切れ）     | 1 スレッド版に戻す | 1                                           |

- CPU を 1 つ残すのは、ページの描画（盤・グラフ）を止めないため。4 より多くは使わない（電池と発熱。数秒の探索では伸びも小さい）
- スレッド版を起動できなかったら、そのページを開いている間は 1 スレッド版だけを使う。Safari 15.2〜16.3 は crossOriginIsolated になるが、Worker の中で Worker を作れない（スレッド版はエンジンの Worker の中でスレッドの Worker を作る）ので、ここで 1 スレッド版に戻る
- 解析の欄のエンジンの名前に、スレッド版のときは `（3 スレッド）` のようにスレッドの数を付ける（保存する結果の名前には付けない）
- engineId は 2 つの版で同じ（同じソース・同じビルドの入力から作る）。読む深さは違うが、保存した結果はどちらの版でも使う
- スレッド版は探索を別のスレッドで行うので、エンジンの Worker は探索中も `stop` を受け取れる（`UsiEngine.stopsEarly` は Threads が 2 以上のとき true）

### 置換表（USI_Hash）

`navigator.deviceMemory`（Chrome 系だけ。GB）から決める。Safari・Firefox はこの値を出さないので 64MB にする。

| deviceMemory | USI_Hash |
| ------------ | -------- |
| わからない   | 64MB     |
| 1 以下       | 16MB     |
| 2            | 32MB     |
| 4            | 64MB     |
| 8 以上       | 128MB    |

### wasm のメモリー

| 版           | 最初  | 上限               | スタック                                   |
| ------------ | ----- | ------------------ | ------------------------------------------ |
| 1 スレッド版 | 64MiB | 4GiB（上流のまま） | 16MiB                                      |
| スレッド版   | 64MiB | 512MiB             | 16MiB ＋ 探索のスレッドごとに 8MiB（上流） |

- どちらも足りなければ上限まで増やす（`ALLOW_MEMORY_GROWTH`）。置換表 128MB ＋ 探索のスレッド 4 つでも 512MiB に収まる
- スレッド版の上限を小さくしているのは、Safari が共有メモリー（`shared: true` の `WebAssembly.Memory`）の上限の分を作るときに先に確保し、上限が大きいと `RangeError: Out of memory` で作れないため（iOS 16.4 から。[emscripten#19144](https://github.com/emscripten-core/emscripten/issues/19144)）。作れなければ 1 スレッド版に戻る
- スレッド版のスレッドの Worker は、起動のときに `MAX_THREADS + 4`（8 つ）作っておく（`PTHREAD_POOL_SIZE`）。足りないときに作るスレッドは、作った側のスレッドが手を離すまで動かないので、探索のスレッドと、少しのあいだだけ使うスレッド（keep-alive・NUMA の設定）の分を用意する。`MAX_THREADS` は `build.sh` にあり、`manifest.json` の `builds.threaded.maxThreads` にも書く

### ファイルの読み込み

- `usi-worker.js` は 2 つの版で同じ。ページが `init` で読む JS（`yaneuraou.js` か `yaneuraou-threads.js`）を渡し、Worker は同じ場所のエンジンの JS だけを読む
- スレッド版のスレッドの Worker は `yaneuraou-threads.js` を読む（`mainScriptUrlOrBlob`）。`/engine/*` の CSP（通信をさせない）と COEP はこの Worker にも付く
- ページは選んだ版の wasm だけを読む。1 スレッド版に戻したときは、その wasm（約 1.3MB）をあとから読む

## 盤で指す・読み筋・盤面の編集

対局のページの盤は、見るだけでなく自分で駒を動かせる。決まり（指せる手・二歩・打ち歩詰め・王手放置・行き所のない駒・成れる段）はすべて tsshogi に任せる。

- **盤で指す**: 駒を押してから行き先を押すか、ドラッグする（Pointer Events。指でも動く。つかめる駒だけ `touch-action: none` にして、盤の上をなぞってもページは動かさない）。持ち駒も同じように押して打つ
  - 行けるマスに印を付ける。指せない手は盤を小さく揺らして「そこには動かせません」と出し、盤は変えない
  - 成るかどうか選べるときは、行き先のマスの近くに「成る・成らない」を出す。成らないと行き所がない手は自動で成る
- **分岐**: 本譜の次の手と同じ手なら本譜を進める。違う手なら、その手数から分岐を作る
  - 分岐は 1 つだけ覚えておく。本譜に戻っても消さず、「分岐に戻る」で続きから見られる。別の分岐を始めたとき・「消す」を押したときに捨てる
  - 分岐の途中で違う手を指すと、そこから後ろを置き換える。同じ手なら続きを残したまま進める
  - 分岐の中では ← → と再生のボタンが分岐の中を動く。スライダー・グラフ・棋譜の欄を押すと本譜に戻る
- **読み筋を見る**: 解析の欄の「▶ 読み筋を見る」か、読み筋の手を押すと、読んだ局面から読み筋を盤に並べる（開いたときの読み筋を覚えておき、読み直しても変えない）。← → で 1 手ずつ、「本譜に戻る」（分岐の中なら「分岐に戻る」）で閉じる。読み筋の途中で駒を動かすと、そこまでの読み筋を含めた分岐になる
- **盤面の編集**（鉛筆のボタン）: 駒を自由に動かす・駒箱に入れる・駒箱から置く・持ち駒を増減する・手番を決める・平手／詰将棋用（後手の玉だけ）／盤面クリアに並べ直す・元に戻す。選んだ駒をもう一度押すと「成る → 相手の駒 → 相手の成り駒」の順に変わる
  - 駒の数は本物の数（歩 18・香桂銀金 4・角飛 2・玉 2）を超えない。置く先に駒があれば、その駒は駒箱に入る
  - 「完了」で確かめる: 後手の玉がちょうど 1 枚・先手の玉は 0 か 1 枚・二歩がない・行き所のない駒がない・手番でない側が王手をかけられていない。通れば、その局面から分岐を始める（先手の玉がない詰将棋の局面は指せるが、解析はしない）
  - 編集中は今の局面の解析を止める。「キャンセル」か Esc で編集を捨てる
- **キーボード**: ← → で 1 手ずつ、Home・End で最初・最後、Esc で成りの問い合わせ → 選んだ駒 → 編集 → 読み筋 の順に閉じる。Tab で盤に入ったときは、矢印キーでマスを動き、Enter で押す

分岐・編集した局面も、今の局面の解析と同じく、最大 30 秒まで読み続ける。エンジンには `position startpos moves …`（編集した局面は `position sfen … moves …`）で最初からの手順を渡す。
結果は局面の SFEN（手数の欄を除く）をキーにメモリーに覚えておき（500 局面まで）、IndexedDB には保存しない（対局の結果と混ぜない）。グラフは本譜だけを描き、分岐を見ているときは分岐した手数に印を付ける。

| 場所                                  | 中身                                                               |
| ------------------------------------- | ------------------------------------------------------------------ |
| `src/shogi/play.ts`                   | 行けるマス・成りの決め方・指し手づくり（tsshogi）                  |
| `src/shogi/line.ts`                   | 手順（最初の SFEN と USI の指し手）・日本語の符号・USI の position |
| `src/shogi/board-view.ts`             | 本譜・分岐・読み筋の状態と移り方（React の状態にそのまま入れる）   |
| `src/shogi/editor.ts`                 | 盤面の編集と、完了するときの確かめ                                 |
| `src/components/game/useGameBoard.ts` | 上をつなぐ React の状態（押す・ドラッグ・成り・編集）              |

## 悪手・疑問手の決め方

1 局面 200 ミリ秒の全体の解析は浅く、点数が 1 手ごとに 150 点以上揺れることがある（手番の側によって偏ることもある。今の既定は 1 秒だが、前に保存した 200 ミリ秒の結果もそのまま使う）。
点数の差だけで決めると、最善手にまで印が付くので、次のように決める（`src/analysis/score.ts`・`src/analysis/verify.ts`）。

1. **勝率で比べる**: 点数を、指した側から見た勝率 `1 / (1 + exp(-点数 / 600))` に直し、指す前と後の差（損）を見る。詰ます側は 1、詰まされる側は 0
   - 損が 0.20 以上なら悪手、0.10 以上なら疑問手。互角からなら、およそ -508 点で悪手、-243 点で疑問手
   - 大差の局面では点数が動いても勝率はほとんど動かないので、勝負がついた局面の揺れには印が付かない（勝ちの局面から負けの局面にした手には付く）
2. **最善手には付けない**: 指した手が、指す前の局面の最善手（読み筋の最初の手。USI で比べる）と同じなら、損が出ても付けない
3. **長く読んで確かめる**: 全体の解析を読み終えたら、印の候補の手の指す前と後の局面を 1000 ミリ秒読み直し、もう一度 1・2 で決める
   - 読み直して候補が消えたり、新しい候補が出たりしたら、それに合わせて読む局面を決め直す
   - 印を見せるのは、指す前と後の局面をどちらも 1000 ミリ秒以上読んだ手だけ（確かめる前の候補は見せない）
   - 今の局面の解析で 1000 ミリ秒以上読んだ局面は読み直さない（結果を共有する）
   - 全体の解析を 1000 ミリ秒以上で読んだときは、その結果をそのまま長く読んだ結果にするので、確かめは要らない（今の既定の 1 秒以上ではいつもそうなる）
4. 長く読んだ結果がある局面は、グラフも評価値の欄も印もその値を使う（どこでも同じ値を見せる）。同じ局面を何度か読んだときは、合わせて一番長く読んだものを使う

| 定数                    | 値                      | 場所        |
| ----------------------- | ----------------------- | ----------- |
| `WIN_RATE_SCALE`        | 600                     | `score.ts`  |
| `BLUNDER_WIN_RATE_LOSS` | 0.20                    | `score.ts`  |
| `DUBIOUS_WIN_RATE_LOSS` | 0.10                    | `score.ts`  |
| `PASS_MAX_MS`           | 10000                   | `runner.ts` |
| `PASS_MOVETIMES`        | 1000・3000・5000・10000 | `runner.ts` |
| `CURRENT_MOVETIME_MS`   | 1000                    | `runner.ts` |
| `CURRENT_LIMIT_MS`      | 30000                   | `runner.ts` |

## 点数の向き

- USI の点数は手番の側から見た値。手番は局面（`b`・`w`）から決めて、先手から見た値に直す。駒落ち（後手から指す）でも向きを間違えない
- `score mate N` は詰みまでの手数。`-0`（もう詰んでいる）と `+`・`-` は 1 手として読む
- 時間で打ち切った最後の行は `lowerbound`・`upperbound` の付いた値のことが多いが、そのまま使う（将棋所・ShogiGUI と同じ）

## ブラウザへの保存

IndexedDB の `kifu-analysis` データベースの `analyses` に、全体の解析の結果と長く読んだ結果（`deep`。今の局面の解析と悪手の確かめ）と、それぞれを 1 局面何ミリ秒で読んだか（`evalMs`・`deepMs`）を、1 局面読むたびに保存する。キーは次の 4 つの組。

| 項目     | 例                                |
| -------- | --------------------------------- |
| format   | `3`（保存の形式。`CACHE_FORMAT`） |
| gameId   | 対局の ID                         |
| engineId | `yaneuraou-40e267631e-1719cab5`   |
| evalId   | `tsuyouraou-11micro-20261001`     |

- engineId は、やねうら王のコミットとビルドの入力（パッチ・Dockerfile・スクリプト・eval.json）のハッシュから作る。エンジンを更新すると別のキーになり、読み直す
- 悪手の決め方や保存する中身を変えたら `CACHE_FORMAT` を上げる。古い形式の結果は使わない（データベースの版も上げ、古いストアは消して作り直す）
- 形式 2（データベースの版 2。1 局面の時間 `movetimeMs` もキーに入れていた）の結果は、版 3 に上げるときに形式 3 に直して残す。どの局面も、その時間で読んだものとし、続きを読み直せるよう `complete` は false にする
- 指し手のハッシュ（`movesHash`）と局面の数が違う結果は使わない
- `complete` は、選んだ時間まで全体の解析を読み直し、悪手の確かめも終えたとき true になる
- ページを開いたときは、エンジンを読み込まずに、その対局の結果を見せる（エンジンの版が違うなどで複数あれば、読み終えたもの・新しいものの順に選ぶ）
- `deepMs` がない古い結果は、`deep` をどれも 1000 ミリ秒読んだものとして扱う
- 途中で止めた解析は、次に「解析する」を押すと続きから読む（同じエンジンのとき）。確かめの途中なら確かめの続きから、読み直しの途中なら読み直しの続きから読む

## ファイル

| 場所                                     | 中身                                                         |
| ---------------------------------------- | ------------------------------------------------------------ |
| `vendor/YaneuraOu`                       | やねうら王のソース（git submodule。コミットで固定）          |
| `tools/engine-wasm/Dockerfile`           | Emscripten（`emscripten/emsdk:7.0.5`）                       |
| `tools/engine-wasm/yaneuraou-wasm.patch` | 1 スレッド版にするパッチ・メモリーとスレッドの設定           |
| `tools/engine-wasm/compile.sh`           | パッチを当てて `make`（Docker の中で動く）                   |
| `tools/engine-wasm/finish.mjs`           | 評価関数を取ってきて sha256 を確かめ、`manifest.json` を書く |
| `tools/engine-wasm/eval.json`            | 評価関数の URL と sha256                                     |
| `tools/engine-wasm/usi-worker.js`        | エンジンを動かす Web Worker（GPL-3.0）                       |
| `tools/engine-wasm/smoke-test.mjs`       | ビルドしたエンジンを Node で動かして確かめる                 |
| `tools/engine-wasm/build.sh`             | 上をまとめて動かし、`public/engine/` に置く                  |
| `src/analysis/`                          | USI の読み取り・点数・悪手・保存・解析の順番・画面の状態     |
| `public/licenses/`                       | GPL-3.0 と つようら王11micro（MIT）の全文                    |

`public/engine/` はビルドの出力なので Git に入れない（`.gitignore`）。静的ファイルとして配る。

| ファイル                                             | 大きさ   |
| ---------------------------------------------------- | -------- |
| `yaneuraou.wasm`                                     | 約 1.3MB |
| `yaneuraou.js`                                       | 約 34KB  |
| `yaneuraou-threads.wasm`                             | 約 1.3MB |
| `yaneuraou-threads.js`                               | 約 40KB  |
| `nn.bin`                                             | 約 3.7MB |
| `progress.bin`                                       | 約 1.0MB |
| `usi-worker.js`・`eval_options.txt`・`manifest.json` | 数 KB    |

Cloudflare の静的ファイルは 1 つ 25MiB までなので、CI で大きさを確かめる。
ブラウザは `manifest.json` を毎回確かめ、各ファイルはハッシュをクエリに付けた URL で読む（新しい版を配ったら古いキャッシュを使わない）。

## ビルドのしかた（手元）

```sh
git submodule update --init
nix shell nixpkgs#p7zip -c tools/engine-wasm/build.sh   # Docker でビルドして public/engine/ に置く
node tools/engine-wasm/smoke-test.mjs                   # 2 つの版で usi・isready・go movetime 200 を、スレッド版は stop も確かめる
nix develop -c bun run dev
```

- Docker の代わりに手元の emsdk を使うときは `tools/engine-wasm/build.sh --local`。Emscripten の版が Dockerfile と違うと止まる
- 評価関数の 7z を開くのに `7z` が要る（GitHub の ubuntu のランナーには入っている）
- ビルドしていないときは「解析する」がエラーを出すだけで、ほかの画面は動く

## CI

- `.github/actions/engine-wasm` がエンジンの 2 つの版をビルドして `public/engine/` に置き、2 つの版のスモークテストを動かす
- `deploy.yml`・`preview.yml` では、ビルドを `engine-build` ジョブで行い、`public/engine/` を artifact にしてデプロイのジョブに渡す。`engine-build` ジョブには environment も Secrets もない。ビルドは submodule や emsdk のイメージのコードを動かすので、Cloudflare のトークンを持つジョブでは動かさない。デプロイのジョブは artifact を置くだけで、エンジンの JS も動かさない
- emsdk のイメージは Dockerfile でタグと digest（複数プラットフォームの index のもの）の両方で固定する。Dependabot は両方をいっしょに上げる
- ビルドの結果は actions/cache に置く。キーは `build.sh --hash`（submodule のコミット・Dockerfile・パッチ・スクリプト・eval.json のハッシュ）。どれかが変われば作り直す
- `engine.yml` は Dependabot を含むすべての PR でビルドとスモークテストを動かす（Dependabot の PR にはシークレットがないので、プレビューへのデプロイは動かない）

## 更新

### やねうら王と Emscripten（Dependabot）

`.github/dependabot.yml` で週に 1 回確かめる。どの更新も、出てから 7 日以上たった版だけを PR にする（`cooldown`）。

- `gitsubmodule`: `vendor/YaneuraOu` を上流の既定のブランチの新しいコミットに上げる PR
- `docker`: `tools/engine-wasm/Dockerfile` の `emscripten/emsdk` を新しい版に上げる PR

どちらも `engine.yml` がエンジンを作り直してスモークテストを動かす。パッチが当たらない・ビルドできない・評価関数を読めないときは落ちるので、パッチを直すか PR を閉じる。

マージは `.github/workflows/dependabot-merge.yml` が 6 時間ごとに行う（main の必須チェック `format`・`lint`・`typecheck`・`test`・`app-build`・`engine` がすべて通った PR だけ）。

- `bun`（package.json）・`docker`（emsdk）・`github-actions`: メジャーの更新も含めて、チェックが通ればマージする
- `gitsubmodule`（やねうら王）: 7 日以上前の上流のコミットだけが PR になる。やねうら王のコードは利用者のブラウザでアプリと同じオリジンで動くので、新しすぎる変更は入れない。PR はチェックが通ればすぐマージする
- マージには Secrets の `DEPENDABOT_MERGE_TOKEN` を使う。このリポジトリだけの fine-grained token で、Contents・Pull requests・Workflows を読み書きできるもの。`github-actions` の更新は `.github/workflows/*.yml` を書き換えるので、Workflows の権限が要る。このトークンでマージすると main への push で `deploy.yml` も動く
- トークンがないとき・使えないとき（取り消した・期限が切れた）は、最初に確かめて GITHUB_TOKEN でマージする。そのときは `github-actions` の更新を飛ばし（ワークフローを書き換えられない）、マージしたあとに `deploy.yml` を手動実行の形（workflow_dispatch）で動かす（GITHUB_TOKEN の push では workflow が動かない）

やねうら王・emsdk の更新をマージすると engineId が変わるので、保存してあった結果は使われず、次の「解析する」で読み直す。

上流の Makefile は emsdk 3.1.43 を前提にしている（上流の README の版）。こちらは 7.0.5 でビルドし、パッチで次の 1 点を足して動かしている。新しい emsdk の PR が落ちたら、ChangeLog を見てパッチを直すか、急がずに閉じる。

- **受け取る設定を明示する**: 上流は `-s STRICT=1` でリンクする。Emscripten 3.1.46 から STRICT は `INCOMING_MODULE_JS_API` を空にするので、`YaneuraOu({...})` に渡した設定も、`wasm_pre.js` が `Module` に置く `print`・`postRun` も読まれない（wasm をもう一度取りに行き、USI の返事も来ない）。パッチで `print`・`printErr`・`postRun`・`onAbort`・`locateFile`・`wasmBinary`・`mainScriptUrlOrBlob` を `INCOMING_MODULE_JS_API` に並べる。この一覧はスレッド版にも効く（`mainScriptUrlOrBlob` はスレッド版の Worker の起動で読む。1 スレッド版では使わない）。`usi-worker.js`・`smoke-test.mjs` で渡す設定を増やすときは、ここにも足す（`onUsiLine` は `wasm_pre.js` が `Module` から直接読むので要らない）
- 3.1.43 と比べて（同じやねうら王のコミット）: `go nodes` の結果（最善手・点数・深さ）は同じ、`go movetime 1000` の nps はほぼ同じ（±3%）。`yaneuraou.wasm` は約 1.0MB → 1.3MB（brotli で 247KB → 273KB）、`yaneuraou.js` は約 42KB → 34KB

### 評価関数（手で更新）

評価関数はやねうら王のサーバー（`storage.yaneu.com`）の 7z で配られていて、Git のリポジトリではないので、Dependabot では追えない。URL と sha256 を `tools/engine-wasm/eval.json` に書いて固定し、手で更新する。

1. 配布元（[やねうら王の FANBOX](https://yaneurao.fanbox.cc/)）で新しい 7z の URL を確かめる。ライセンスが MIT のままか、arch がビルドの設定（`compile.sh` の `edition`）と同じかも見る
2. 7z を落として sha256 を取る。中の `nn.bin`・`progress.bin`・`eval_options.txt` の sha256 も取る
3. `eval.json` の `id`・`url`・`sha256`・`files` を書き換える（`id` は保存した結果のキーになるので、版ごとに変える）
4. `tools/engine-wasm/build.sh` と `smoke-test.mjs` で確かめる
5. arch が変わったら `compile.sh` の `edition` も変える。ライセンスの文が変わったら `public/licenses/` と `/licenses` のページも直す

## ライセンス

- やねうら王（GPL-3.0）: 配っている `yaneuraou.wasm`・`yaneuraou.js`・`yaneuraou-threads.wasm`・`yaneuraou-threads.js` は GPL-3.0 のオブジェクトコード。`usi-worker.js` も GPL-3.0 にしている
  - `/licenses` のページに、GPL-3.0 の全文、元のソースのコミット（`manifest.json` から読む）、このリポジトリのパッチとビルドの手順へのリンクを載せる
  - フッターから `/licenses` へリンクする
- つようら王11micro（MIT）: `nn.bin`・`progress.bin` を変えずに配る。著作権表示と許諾文を `public/licenses/tsuyouraou-11micro.txt` と `/licenses` に載せる
- エンジンは Web Worker に分け、アプリとは USI の文字の行だけでやりとりする

1 スレッド版のパッチの考え方は [ShogiAnalyzer-Wasm](https://github.com/retroaegx/ShogiAnalyzer-Wasm) を参考にした。
