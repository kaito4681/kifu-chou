# データベース設計

データベースには，Cloudflare D1（SQLite）を用いる。
本番は `kifu-chou-db`（東京）
PR のプレビューは `kifu-chou-preview-db`（大阪）

## ER 図

```mermaid
erDiagram
    user ||--o{ account : "ログイン方法"
    user ||--o{ session : "ログイン中の端末"
    user ||--o{ player_name : "自分の対局での名前"
    user ||--o{ game : "保存した対局"
    user ||--o{ api_token : "API トークン"
    user ||--o| api_rate_limit : "トークンで送った回数"
    user ||--o| web_save_rate_limit : "画面から保存した回数"

    user {
        text id PK "アプリ内で使うのはこれだけ"
        text name "Better Auth の必須列。常に空文字"
        text email UK "Better Auth の必須列。仮の値 sub@google.invalid"
        integer emailVerified "Better Auth の必須列。常に false"
        text image "常に null"
        integer createdAt
        integer updatedAt
    }
    account {
        text id PK
        text userId FK
        text providerId "google"
        text accountId "Google の sub（ログインの照合に使う）"
        text idToken "保存しない"
        text accessToken "保存しない"
        text refreshToken "保存しない"
        integer createdAt
        integer updatedAt
    }
    session {
        text id PK
        text userId FK
        text token UK
        integer expiresAt
        text ipAddress "保存しない"
        text userAgent "保存しない"
        integer createdAt
        integer updatedAt
    }
    player_name {
        text id PK
        text userId FK "UNIQUE(userId, name)"
        text name "例: 将棋ウォーズと棋桜で別の名前"
        integer createdAt
    }
    game {
        text id PK "推測できない乱数"
        text userId FK "UNIQUE(userId, startedAt, movesHash)"
        text source "shogiwars / other"
        integer startedAt "unix ミリ秒"
        integer endedAt "NULL 可"
        text timeControl "10m / 3m / 10s / other"
        text rule "normal / sprint / tsume"
        text handicap
        text senteName
        text senteRank "NULL 可"
        text goteName
        text goteRank "NULL 可"
        text mySide "sente / gote / none / null"
        integer mySideManual "手で選んだら 1"
        text winner "sente / gote / draw / null"
        text resultReason
        integer moveCount
        text movesHash "指し手（USI）の SHA-256"
        integer parserVersion
        integer createdAt
        text kif "原本。一覧では読まない"
    }
    api_token {
        text id PK
        text userId FK
        text name "例: iPhone のショートカット"
        text tokenHash UK "トークンの SHA-256。トークンそのものは持たない"
        text scopes "空白区切り。今は games:write だけ"
        integer createdAt
        integer lastUsedAt "NULL 可"
    }
    api_rate_limit {
        text userId PK, FK
        integer windowStart "10 分の区切りの始まり"
        integer windowCount
        integer dayStart "日本時間の今日の始まり"
        integer dayCount
    }
    web_save_rate_limit {
        text userId PK, FK
        integer windowStart "10 分の区切りの始まり"
        integer windowCount
        integer dayStart "日本時間の今日の始まり"
        integer dayCount
    }
```

`verification`（ログイン途中の一時データ）は省略。外部キーはすべて `ON DELETE CASCADE`。

## テーブル

### ログイン（`user`・`account`・`session`）

Better Auth が管理する。スキーマは Void が生成するので変えない。

- `user` は実質 ID だけ。`name`・`email` は Better Auth の必須列なので、空文字と仮の値を入れる
- Google には `openid` だけを求め、`sub` を `account.accountId` で照合する
- アプリ内でユーザーを指すのは `user.id`
- Google から受け取るトークン（アクセス・リフレッシュ・ID）と有効期限は `account` に保存しない。ログインに使うのは `sub` だけで、Google の API は呼ばない
- `session` の IP アドレスと User-Agent は保存しない
- 端末ごとに `session` の行ができる

### `player_name`

自分の対局での名前。どちらが自分かを決めるのに使う。

- サービスで分けず、名前だけを持つ
- 複数持てる。名前を変えたら新しい名前を足す
- マイページで追加・変更・削除でき、変えたら `mySide` を決め直す（手で選んだ対局は除く）

### `game`

1 局 1 行。KIF から読み取った情報と原本を持つ。

| 列                       | 中身                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `source`                 | `場所：将棋ウォーズ` があれば `shogiwars`、なければ `other`                                                          |
| `startedAt`・`endedAt`   | 開始・終了日時（unix ミリ秒、日本時間として読む）                                                                    |
| `timeControl`            | 10 分・3 分・10 秒・それ以外                                                                                         |
| `rule`                   | 通常 `normal`・スプリント `sprint`・詰めバト `tsume`。KIF の `初期局面：スプリント`・`初期局面：詰めバト` で見分ける |
| `handicap`               | 平手か標準的な駒落ち。盤面図から始まる棋譜（将棋ウォーズのスプリントなど）は `その他`                                |
| `mySide`                 | 自分の側。他人の対局なら `none`、まだ答えていなければ null                                                           |
| `mySideManual`           | 「今回だけ」などで手で選んだら 1。決め直しの対象から外す                                                             |
| `winner`・`resultReason` | 勝った側と終局の理由                                                                                                 |
| `movesHash`              | 指し手（USI）の SHA-256。重複の判定に使う                                                                            |
| `parserVersion`          | パーサーの版。直したときに読み直す行を探す                                                                           |
| `kif`                    | KIF の原本                                                                                                           |

自分から見た勝ち負けは列に持たず、`winner` と `mySide` から求める。

### `api_token`

iPhone のショートカットが、Cookie の代わりに使うトークン（docs/api.md の「API トークン」）。

- 1 人 5 個まで。トークンそのものは作ったときに 1 回だけ返し、ここには SHA-256 だけを入れる。認証では `tokenHash` で探す
- `scopes` は許す操作。どの API を呼べるかは `src/tokens/scopes.ts` で決める
- なくした権限 `analysis` は、マイグレーション `20261228185353_strip_analysis_scope` で保存済みの `scopes` から消した。ショートカット用のトークンを置き換えるときは名前と `scopes` の文字列が同じものを探すので、`analysis` が残っていると古いトークンが取り消されずに残るため。`analysis` だけだったトークンは `scopes` が空のまま残る（どの API も呼べず、マイページから取り消せる）
- `lastUsedAt` は書き込みを減らすため、1 時間に 1 回までしか書き換えない

### `api_rate_limit`

トークンで送った回数（docs/api.md の「送る回数の制限」）。1 人 1 行で、初めて送ったときに作る。

- 10 分に 10 回、1 日に 100 回まで。トークンごとではなくユーザーごとに数えるので、トークンを作り直しても・消しても回数は戻らない
- 1 回の `INSERT … ON CONFLICT DO UPDATE … WHERE` で数えると同時に上限を確かめる。上限なら書き換えない
- `user` の表は Better Auth のものなので、列を足さずに別の表にする

### `web_save_rate_limit`

画面（Cookie）から棋譜を保存した回数（docs/api.md の「送る回数の制限」）。列と数え方は `api_rate_limit` と同じ。

- 10 分に 30 回、1 日に 300 回まで
- トークンで送った回数とは別に数える。どちらかが上限でも、もう一方は使える
- 列が同じなので、`src/db/schema.ts` の `rateLimitTable` で両方の表を作る。数えるのは `src/api/rate-limit.ts`

## 設計の理由

- **重複の判定は指し手のハッシュで行う**：`UNIQUE(userId, startedAt, movesHash)`。名前を使うと、名前を変えたときに二重に保存してしまう。この索引は一覧の並び替えにも使う。開始日時がない KIF（詰めバト）は送るたびに開始日時が変わるので、同じユーザーの指し手のハッシュ（開始局面を含む）だけで探す。開始日時が違うので同時に送ると UNIQUE ではぶつからず、`INSERT … SELECT … WHERE NOT EXISTS` で同じハッシュの行がないことを INSERT の中で確かめて二重に入らないようにする
- **どちらが自分かは、名前で決まらないときに聞く**：先手・後手の片方だけが登録した名前なら自動で決める。どちらも当てはまらない、または両方当てはまるときは、対局を `mySide = null` で先に保存し、そのあと「どちらがあなたですか？」と聞く。名前を保存するか、今回だけにするかを選べる。「どちらでもない」を選ぶと `mySide = none` にし、これも手で選んだ答えとして扱う。両方の名前が当てはまるときは、名前を保存しても意味がないので「今回だけ」として扱う。手で選んだ対局は `mySideManual = 1` にし、名前を変えたときの決め直しで上書きしない
- **KIF の原本は D1 に入れる**：1 局 5〜10KB で無料枠に十分収まり、1 回の書き込みで保存できる。R2 は支払い方法の登録が要る
- **指し手は分解して保存しない**：再生や書き出しのたびに原本を読む
- **保存に上限を設ける**：KIF は 64KB まで。読めない KIF、名前がない KIF は保存しない。開始日時がない KIF（詰めバト）は、保存した時刻を開始日時にする。1 人あたりの件数にも上限を設ける
- **日時は unix ミリ秒**：範囲の絞り込みと並び替えが簡単
- **CHECK 制約は値が増えない列だけ**：`mySide` と `winner` は取りうる値が決まっているので CHECK で縛る。`source`・`timeControl`・`rule`・`handicap`・`resultReason` は対応を広げると値が増え、SQLite では CHECK を変えるたびに表の作り直しになるので、型（`src/shogi/types.ts`）だけで縛る

## 将来

- 解析結果は `game` を参照する別のテーブルに置く
- 退会とバックアップは、あとで足す
