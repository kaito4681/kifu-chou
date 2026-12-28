# API 設計

ブラウザと、iPhone のショートカットなどから呼ぶ API の決まり。リクエストとレスポンスの細かい形は [`openapi.json`](./openapi.json)（OpenAPI 3.1）にある。

手元の Swagger UI で見るときは、リポジトリの一番上で次を動かし、<http://localhost:8080> を開く。

```sh
docker run --rm -p 8080:8080 -e SWAGGER_JSON=/spec/openapi.json -v "$PWD/docs:/spec:ro" swaggerapi/swagger-ui
```

## 方針

- API は `src/routes/api/` に置く。1 ファイルが 1 つのパスで、`GET`・`POST` などを export する
- ページの最初の表示（SSR）では API を通さない。ページの `loader` が `src/games/store.ts` などの関数を直接呼ぶ
- ブラウザからの書き込みと「続きを読む」は API を呼ぶ。`void/client` の型付きの `fetch` を使い、パスと型をそろえる
- API が返すのは JSON だけ。画面の文言や HTML は返さない（API トークンで呼んだときの短い `message` だけは例外。下の「API トークン」）

## 認証

- Better Auth の Cookie のセッションで見分ける（Google でログイン）。ショートカットなど Cookie を使えないところからは、API トークンで呼ぶ（下の「API トークン」）
- ログインしていないと `401 {"error":"unauthorized"}`。ログインなしで呼べるのは `GET /api/health` と `/api/auth/*`
- `GET` 以外で `/api/*` を呼ぶときは、`Origin` ヘッダーが同じオリジンでなければ断る（CSRF 対策）。`/api/auth/*` は Better Auth が自分で確かめるので除く
  - ログインしていて `Origin` がない・違うときは `403 {"error":"forbidden_origin"}`
  - 他のオリジンからの書き込みでは、Cookie が送られない・読まれないことが多く、そのときはログインしていないのと同じ 401 になる
- 先にログインを確かめるので、ログインしていなければ `Origin` に関係なく 401
- どの API も自分のデータだけを読み書きする。他人の対局や名前は、ないものと同じく 404 にする（あるかどうかを知らせない）

## API トークン

iPhone のショートカット（[`shortcut.md`](./shortcut.md)）や手元の解析ツールが、Cookie の代わりに使う。

- `Authorization: Bearer kc_…` を付けて `/api/*` を呼ぶ。`/api/auth/*` と `/api/health` とページでは見ない
- Bearer が付いていれば、トークンだけで見分ける。Cookie があっても見ない
- トークンはマイページ（または `/shortcut`）で作る。1 人 5 個まで。作ったときに 1 回だけ返し、データベースには SHA-256 だけを入れる
- 形は `kc_` のあとに 32 バイトの乱数を base64url で並べたもの（全部で 46 文字）
- トークンで呼んだときは、`Origin` を確かめない。Cookie を使わないので CSRF の心配がない。Cookie で呼んだときは今までどおり確かめる
- `/api/tokens`（トークンの一覧・作成・取り消し）は Cookie でだけ呼べる。トークンでトークンを扱えないようにする
- `lastUsedAt`（最後に使った日時）は、D1 の書き込みを減らすため 1 時間に 1 回までしか書き換えない

権限（scope）ごとに呼べる API。決まりは `src/tokens/scopes.ts` の `SCOPE_ROUTES` だけにあり、API を足すときはそこに 1 行足す。

| 権限          | 呼べる API                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `games:write` | `POST /api/games`                                                                                    |
| `analysis`    | `GET /api/games`、`GET /api/games/{id}`、`GET /api/analysis/pending`、`PUT /api/games/{id}/analysis` |

| status | `error`              | いつ                                         |
| ------ | -------------------- | -------------------------------------------- |
| 401    | `invalid_token`      | トークンがない・形が違う・取り消した         |
| 403    | `insufficient_scope` | トークンの権限にない API（`/api/tokens` も） |
| 429    | `rate_limited`       | 送る回数の上限（`Retry-After` に秒数）       |

401 と 403 には `WWW-Authenticate: Bearer error="…"` も付く。

### 送る回数の制限

トークンで `POST /api/games` を呼ぶときだけ数える。

- 1 人のユーザーで、10 分ごとの区切り（00〜10 分、10〜20 分…）の中で 10 回まで
- 1 人のユーザーで、日本時間の 1 日に 100 回まで
- トークンごとではなく、ユーザーのすべてのトークンを合わせて数える。トークンを作り直しても・取り消しても回数は戻らない
- 保存できなかった KIF（読めない・保存済み・形が違う）も 1 回と数える。上限で断った分は数えない
- 回数は `api_rate_limit` の行（1 人 1 行）に持ち、1 回の `INSERT … ON CONFLICT` で数えると同時に上限を確かめる（同時に送っても超えない）
- Cloudflare の rate limiter は数える長さが 10 秒か 60 秒しかなく、1 日の上限を作れないので使わない

### ショートカット向けの `message`

トークンで呼んだときだけ、エラーの本文と `POST /api/games` の 201 に短い日本語の `message` を足す。ショートカットはこれをそのまま出す。Cookie で呼んだときは足さない（文言は画面が持つ）。201 でどちらが自分か聞くとき（`askSide` があるとき）は、`message` の終わりに「。どちらが自分か登録してください」が続く。

`POST /api/games` の 201 と 409 `duplicate` には、対局のページの絶対 URL `url`（`<リクエストのオリジン>/games/<id>`）も足す。ショートカットは `message` を出すメニューに「ページを開く」（どちらか聞くときは「登録する」）を置き、この URL を開く。どちらが自分かまだ答えていなければ、対局のページはそのまま問いかけを出すので、URL にほかの指定は要らない。Cookie で呼んだときは足さない。

| いつ                     | `message`                                                                      |
| ------------------------ | ------------------------------------------------------------------------------ |
| 201                      | `保存しました（先手 対 後手）`（どちらか聞くときは続きあり）                   |
| 409 `duplicate`          | `保存済みです（先手 対 後手）`                                                 |
| 422 `invalid_kif`        | `棋譜を読めませんでした`                                                       |
| 422 `game_limit`         | `保存できる対局の数の上限です`                                                 |
| 429 `rate_limited`       | `送る回数の上限です。しばらくしてから送ってください`                           |
| 401 `invalid_token`      | `トークンが使えません。棋譜帳の『ショートカットで送る』で登録し直してください` |
| 403 `insufficient_scope` | `このトークンでは使えない操作です`                                             |
| 400 `invalid_request`    | `送った内容を読めませんでした`                                                 |

## エラーの形

```json
{ "error": "not_found" }
```

- `error` は短い英語のコード。画面はコードを見て日本語の文言を出す。文言は画面側で持つ
- 次のエラーだけ、画面が詳しく案内できるよう項目を足す
  - `duplicate`: 保存済みの対局の ID と、一覧と同じ形の対局（`{ "error": "duplicate", "gameId": "…", "game": GameSummary }`）
  - `invalid_kif`: 読めなかった理由と、関わる手数（`{ "error": "invalid_kif", "reason": "illegal_move", "ply": 12 }`）

| status | `error`              | いつ                                                            |
| ------ | -------------------- | --------------------------------------------------------------- |
| 400    | `invalid_request`    | JSON が読めない、必須の項目がない、型が違う、`after` が読めない |
| 401    | `unauthorized`       | ログインしていない                                              |
| 401    | `invalid_token`      | API トークンがない・取り消した（上の「API トークン」）          |
| 403    | `forbidden_origin`   | ログインしていて、書き込みで `Origin` がない・違う              |
| 403    | `insufficient_scope` | API トークンの権限にない API                                    |
| 404    | `not_found`          | 対局・名前がない（他人のものも含む）                            |
| 409    | `duplicate`          | 同じ対局が保存済み                                              |
| 409    | `name_duplicate`     | 同じ名前が登録済み                                              |
| 422    | `invalid_kif`        | KIF が読めない（理由は `reason`。下の「棋譜の保存」）           |
| 422    | `too_many_plies`     | 解析結果の局面の数が、対局の手数 + 1 を超える                   |
| 422    | `game_limit`         | 保存できる対局の数（1 人 10,000 局）を超える                    |
| 422    | `name_empty`         | 名前が空（前後の空白を除いたあと）                              |
| 422    | `name_too_long`      | 名前が 50 文字を超える                                          |
| 422    | `name_limit`         | 登録できる名前の数（20 個）を超える                             |
| 422    | `token_limit`        | 作れるトークンの数（5 個）を超える                              |
| 429    | `rate_limited`       | API トークンで送る回数の上限                                    |

形の誤り（400）と、形は合っているが中身で断る（409・422）を分ける。

## エンドポイント一覧

| メソッド | パス                       | 中身                               | 成功                      |
| -------- | -------------------------- | ---------------------------------- | ------------------------- |
| GET      | `/api/health`              | 動いているか（ログイン不要）       | 200 `{"status":"ok"}`     |
| GET      | `/api/games`               | 対局の一覧（絞り込みとページ分け） | 200 `GameListPage`        |
| POST     | `/api/games`               | 貼り付けた KIF を保存する          | 201 `SavedGame`           |
| GET      | `/api/games/{id}`          | 対局の詳細（KIF の原本を含む）     | 200 `GameDetailResult`    |
| DELETE   | `/api/games/{id}`          | 対局を消す                         | 204                       |
| PUT      | `/api/games/{id}/side`     | 「どちらがあなたですか？」の答え   | 204                       |
| PUT      | `/api/games/{id}/analysis` | 解析結果を保存する（置き換え）     | 204                       |
| GET      | `/api/analysis/pending`    | まだ解析結果のない対局             | 200 `{ games }`           |
| GET      | `/api/player-names`        | 自分の名前の一覧（登録した順）     | 200 `{ names }`           |
| POST     | `/api/player-names`        | 名前を足す                         | 201 `PlayerName`          |
| PATCH    | `/api/player-names/{id}`   | 名前を変える                       | 200 `PlayerName`          |
| DELETE   | `/api/player-names/{id}`   | 名前を消す                         | 204                       |
| GET      | `/api/tokens`              | 自分の API トークンの一覧          | 200 `{ tokens }`          |
| POST     | `/api/tokens`              | API トークンを作る                 | 201 `{ token, apiToken }` |
| POST     | `/api/tokens/shortcut`     | ショートカットのトークンを作る     | 201 `{ token, apiToken }` |
| DELETE   | `/api/tokens/{id}`         | API トークンを取り消す             | 204                       |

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
- 同じ対局（開始日時と指し手のハッシュが同じ）が保存済みなら、保存せず `409 {"error":"duplicate","gameId":"…","game":{…}}`。画面は対局者と日時を見せて、その対局へ案内する
- KIF が読めなければ `422 {"error":"invalid_kif","reason":"…"}`。手数に関わる理由では `ply`（何手目か）も付く。文言は画面が持つ
- 保存できたら `201 { game, askSide }`
- 登録した名前でどちらが自分か決まらなければ、`mySide: null` で保存し、`askSide: { canRemember }` を返す。決まれば `askSide: null`
- `canRemember` が false なら「この名前を保存する」を出さない（先手・後手の両方の名前が登録済みのとき）

`invalid_kif` の `reason`:

| `reason`             | いつ                     | `ply`            |
| -------------------- | ------------------------ | ---------------- |
| `too_large`          | UTF-8 で 64KB を超える   | なし             |
| `unreadable`         | KIF として読めない       | 途中の手なら付く |
| `no_moves`           | 指し手がない             | なし             |
| `illegal_move`       | 指せない手がある         | 付く             |
| `missing_started_at` | 開始日時がない・読めない | なし             |
| `missing_player`     | 先手か後手の名前がない   | なし             |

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

## API トークン（`/api/tokens`）

- Cookie でログインしているときだけ呼べる（トークンでは 403 `insufficient_scope`）
- 作るときの本文は `{ "name": "…", "scopes": ["games:write"] }`。名前は前後の空白を除いて 1〜30 文字、権限は 1 つ以上
- 作ったら `201 { token, apiToken }`。`token` はこのときしか返さない
- 一覧の `apiToken` は `{ id, name, scopes, createdAt, lastUsedAt }`（トークンそのものは入れない）
- 取り消したトークンは、すぐに 401 `invalid_token` になる
- `POST /api/tokens/shortcut` は `/shortcut` の「トークンを作る」が使う。本文はいらず、名前「iPhone のショートカット」・権限 `games:write` のトークンを作る。名前と権限が同じ古いトークンは、同じ `db.batch`（トランザクション）で取り消す。上限の 5 個には取り消すトークンを数えず、作れなかったときは古いトークンを残す
- `POST /api/tokens` は同じ名前があっても置き換えない（マイページから作るとき）

## 解析結果（`/api/games/{id}/analysis`・`/api/analysis/pending`）

- 解析は利用者のパソコンで `tools/analyze` が行う。サーバー（Worker）ではエンジンを動かさず、結果を保存して見せるだけ。くわしくは [`analysis.md`](./analysis.md)
- `PUT /api/games/{id}/analysis` の本文は `{ engine, settings: { byoyomiMs, nodes }, plies }`。前の結果は置き換える
  - `plies[n]` は n 手指したあとの局面の `{ cp, mate, pv }`。点数は先手から見た値。`mate` は正なら先手が詰ます
  - `pv` は USI の指し手で 8 手まで。最初の手が最善手
  - 局面の数は 1 以上、対局の手数 + 1 以下（途中までの解析も受け付ける）。超えると `422 too_many_plies`
- `GET /api/games/{id}` は `analysis`（なければ null）も返す
- `GET /api/analysis/pending?limit=20` は、まだ解析結果のない対局を新しい順に返す（`limit` は 100 まで）
- `tools/analyze` は、権限 `analysis` の API トークンを `Authorization: Bearer <トークン>` に付けて呼ぶ（上の「API トークン」）。送る回数の制限はかからない
