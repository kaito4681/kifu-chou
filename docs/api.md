# API 設計

ブラウザから呼ぶ API の決まり。リクエストとレスポンスの細かい形は [`openapi.json`](./openapi.json)（OpenAPI 3.1）にある。

手元の Swagger UI で見るときは、リポジトリの一番上で次を動かし、<http://localhost:8080> を開く。

```sh
docker run --rm -p 8080:8080 -e SWAGGER_JSON=/spec/openapi.json -v "$PWD/docs:/spec:ro" swaggerapi/swagger-ui
```

## 方針

- API は `src/routes/api/` に置く。1 ファイルが 1 つのパスで、`GET`・`POST` などを export する
- ページの最初の表示（SSR）では API を通さない。ページの `loader` が `src/games/store.ts` などの関数を直接呼ぶ
- ブラウザからの書き込みと「続きを読む」は API を呼ぶ。`void/client` の型付きの `fetch` を使い、パスと型をそろえる
- API が返すのは JSON だけ。画面の文言や HTML は返さない

## 認証

- Better Auth の Cookie のセッションで見分ける（Google でログイン）。トークンを API に渡す仕組みは作らない
- ログインしていないと `401 {"error":"unauthorized"}`。ログインなしで呼べるのは `GET /api/health` と `/api/auth/*`
- `GET` 以外で `/api/*` を呼ぶときは、`Origin` ヘッダーが同じオリジンでなければ `403 {"error":"forbidden_origin"}`（CSRF 対策）。`/api/auth/*` は Better Auth が自分で確かめるので除く
- 先にログインを確かめるので、ログインしていなければ `Origin` に関係なく 401
- どの API も自分のデータだけを読み書きする。他人の対局や名前は、ないものと同じく 404 にする（あるかどうかを知らせない）

## エラーの形

```json
{ "error": "not_found" }
```

- `error` は短い英語のコード。画面はコードを見て日本語の文言を出す。文言は画面側で持つ
- 重複のときだけ、保存済みの対局の ID も返す（`{ "error": "duplicate", "gameId": "…" }`）

| status | `error`            | いつ                                                            |
| ------ | ------------------ | --------------------------------------------------------------- |
| 400    | `invalid_request`  | JSON が読めない、必須の項目がない、型が違う、`after` が読めない |
| 401    | `unauthorized`     | ログインしていない                                              |
| 403    | `forbidden_origin` | 書き込みで `Origin` が違う                                      |
| 404    | `not_found`        | 対局・名前がない（他人のものも含む）                            |
| 409    | `duplicate`        | 同じ対局が保存済み                                              |
| 409    | `name_duplicate`   | 同じ名前が登録済み                                              |
| 422    | `invalid_kif`      | KIF が読めない（64KB を超える、開始日時や名前がない など）      |
| 422    | `game_limit`       | 保存できる対局の数（1 人 10,000 局）を超える                    |
| 422    | `name_empty`       | 名前が空（前後の空白を除いたあと）                              |
| 422    | `name_too_long`    | 名前が 50 文字を超える                                          |
| 422    | `name_limit`       | 登録できる名前の数（20 個）を超える                             |

形の誤り（400）と、形は合っているが中身で断る（409・422）を分ける。

## エンドポイント一覧

| メソッド | パス                     | 中身                               | 成功                   |
| -------- | ------------------------ | ---------------------------------- | ---------------------- |
| GET      | `/api/health`            | 動いているか（ログイン不要）       | 200 `{"status":"ok"}`  |
| GET      | `/api/games`             | 対局の一覧（絞り込みとページ分け） | 200 `GameListPage`     |
| POST     | `/api/games`             | 貼り付けた KIF を保存する          | 201 `SavedGame`        |
| GET      | `/api/games/{id}`        | 対局の詳細（KIF の原本を含む）     | 200 `GameDetailResult` |
| DELETE   | `/api/games/{id}`        | 対局を消す                         | 204                    |
| PUT      | `/api/games/{id}/side`   | 「どちらがあなたですか？」の答え   | 204                    |
| GET      | `/api/player-names`      | 自分の名前の一覧（登録した順）     | 200 `{ names }`        |
| POST     | `/api/player-names`      | 名前を足す                         | 201 `PlayerName`       |
| PATCH    | `/api/player-names/{id}` | 名前を変える                       | 200 `PlayerName`       |
| DELETE   | `/api/player-names/{id}` | 名前を消す                         | 204                    |

日時はすべて unix ミリ秒。対局の列の意味は [`database.md`](./database.md) の `game` と同じ。

## 対局の一覧（`GET /api/games`）

- 絞り込みはクエリで渡す: `tc`（`10m`/`3m`/`10s`/`other`）、`result`（`win`/`loss`/`draw`/`unknown`）、`side`（`sente`/`gote`）、`opponent`（相手の名前の一部）、`from`・`to`（日本時間の `YYYY-MM-DD`、両端を含む）、`source`（`shogiwars`/`other`）。ページの URL と同じ名前にする
- 知らない値は「すべて」として扱う。URL を手で直しても 400 にしない
- 新しい順（`startedAt`、同じなら `id` の降順）に 20 局ずつ返す
- 続きは `nextCursor` を `after` に入れて呼ぶ。続きがなければ `nextCursor` は null。`after` は位置（`startedAt` と `id`）を指すので、あいだに保存・削除しても抜けや重なりが出ない
- `stats`（`total`・`win`・`loss`・`draw`）は最初のページだけ返す。続きのページ（`after` あり）では数え直さず `stats: null`。画面は最初のページの値を使い続ける
- 一覧には KIF の原本（`kif`）を入れない

## 棋譜の保存（`POST /api/games`）

- 本文は `{ "kif": "…" }`。読み取りはサーバーで行う
- 同じ対局（開始日時と指し手のハッシュが同じ）が保存済みなら、保存せず `409 {"error":"duplicate","gameId":"…"}`。画面はその対局へ案内する
- 保存できたら `201 { game, askSide }`
- 登録した名前でどちらが自分か決まらなければ、`mySide: null` で保存し、`askSide: { canRemember }` を返す。決まれば `askSide: null`
- `canRemember` が false なら「この名前を保存する」を出さない（先手・後手の両方の名前が登録済みのとき）

## どちらが自分か（`PUT /api/games/{id}/side`）

- 本文は `{ "answer": "sente" | "gote" | "none", "remember": boolean }`。何度答え直してもよいので `PUT`
- `remember: true` なら、選んだ側の名前を自分の名前に足し、ほかの対局の `mySide` も決め直す
- 名前を足せないとき（`canRemember` が false、名前の数が上限、前後に空白がある名前）は、エラーにせず「今回だけ」として保存する
- `remember: false` と `none` は手で選んだ答え（`mySideManual = 1`）として、決め直しで上書きしない
- `GET /api/games/{id}` も、まだ答えていなければ `askSide` を返す

## 自分の名前（`/api/player-names`）

- 名前は前後の空白だけを除いて保存する。大文字・小文字や全角・半角は変えない（KIF の名前とそのまま比べる）
- 1 人 20 個まで、1 つ 50 文字まで（絵文字なども見た目の 1 文字で数える）
- 足す・変える・消すたびに、手で選んでいない対局の `mySide` を決め直す
