# セキュリティの設定

## セキュリティのヘッダー

レスポンスに付けるヘッダーと CSP（Content Security Policy）。設定はすべて `void.config.ts` にある。

### すべてのレスポンス（`routing.headers` の `/*`）

ページ・API・静的ファイル（`public/`）のどれにも付ける。静的ファイルも Worker を通して配るので（`runWorkerFirst`）付く。

| ヘッダー                       | 値                                                             | 理由                                                                    |
| ------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `X-Content-Type-Options`       | `nosniff`                                                      | Content-Type と違う種類のファイルとして読ませない                       |
| `X-Frame-Options`              | `DENY`                                                         | ほかのサイトの iframe に入れさせない（CSP の `frame-ancestors` と同じ） |
| `Referrer-Policy`              | `same-origin`                                                  | ほかのサイトには参照元を送らない。送る必要のある相手がない              |
| `Permissions-Policy`           | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | 使わない機能を止める。クリップボードは棋譜の貼り付けで使うので止めない  |
| `Strict-Transport-Security`    | `max-age=63072000; includeSubDomains`                          | HTTPS だけで開かせる（2 年）。`preload` は付けない                      |
| `Cross-Origin-Opener-Policy`   | `same-origin`                                                  | ページを crossOriginIsolated にする（下の「COOP・COEP」）               |
| `Cross-Origin-Embedder-Policy` | `require-corp`                                                 | 同じ                                                                    |

Void がページに付ける `X-Powered-By: Void` は `src/middleware/00.headers.ts` で外す。

### COOP・COEP（crossOriginIsolated）

解析エンジンのスレッド版は SharedArrayBuffer を使うので、ページが crossOriginIsolated でないと動かない（[analysis.md](analysis.md) の「スレッド版と 1 スレッド版」）。
`Cross-Origin-Opener-Policy: same-origin` と `Cross-Origin-Embedder-Policy: require-corp` を、すべてのレスポンスに付けている。

- **`require-corp` にした理由**: `credentialless` のほうが緩いが、Safari（iPhone を含む）は対応していない。Safari は `require-corp` なら 15.2 から crossOriginIsolated になる。使う人の多くは iPhone の Safari なので `require-corp` にする
- **すべてのページに付ける理由**: crossOriginIsolated かどうかは、文書を読み込んだときのヘッダーで決まる。解析のページだけに付けると、ほかのページから画面の中で移ってきたときに外れてしまう。エンジンの Worker（`/engine/*`）にも同じヘッダーが要る
- **ほかのオリジンから読むもの**: CSP で許しているのは Google Fonts だけ（CSS は `fonts.googleapis.com`、フォントは `fonts.gstatic.com`）。どちらも `Cross-Origin-Resource-Policy: cross-origin` と `Access-Control-Allow-Origin: *` を返すので、`require-corp` でも止まらない。プロフィールの画像など、ほかのオリジンの画像は使っていない
- **Google でのログイン**: ポップアップではなく、ページごと Google に移って戻ってくる（リダイレクト）。COOP はほかのウィンドウとのつながり（`window.opener`）を切るだけなので、ログインには関係しない。外のサイトへのリンク（`target="_blank"`）は `rel="noreferrer"` で、もともと `window.opener` を使わない
- ヘッダーが付かないとき（古いブラウザなど）は、解析は 1 スレッド版で動く

外のサイトの画像・スクリプト・フォントを足すときは、相手が `Cross-Origin-Resource-Policy: cross-origin` を返すか、CORS（`crossorigin` の属性と `Access-Control-Allow-Origin`）で読めるかを確かめる。どちらもなければ `require-corp` で止まる（Google のプロフィールの画像 `lh3.googleusercontent.com` などを使うときも確かめる）。

### ページの CSP（`csp`）

Void の CSP を使う。リクエストごとに nonce を作り、Void が出すインラインのスクリプト（`head.script` の `themeInitScript` など）に付ける。報告だけでなく、**守らせる**（`Content-Security-Policy`）。

Void の既定の値から変えているのは次のところ。

| ディレクティブ    | 値                                      | 理由                                 |
| ----------------- | --------------------------------------- | ------------------------------------ |
| `style-src`       | `'self'` `https://fonts.googleapis.com` | Google Fonts の CSS                  |
| `font-src`        | `'self'` `https://fonts.gstatic.com`    | Google Fonts のフォント              |
| `worker-src`      | `'self'`                                | 解析エンジンの Worker                |
| `form-action`     | `'self'`                                | フォームの送り先はこのサイトだけ     |
| `frame-ancestors` | `'none'`                                | どのサイトの iframe にも入れさせない |

- スクリプトは `'self'`・nonce・`'strict-dynamic'` だけ。`'unsafe-inline'`・`'unsafe-eval'` はない
- Google でのログインは、`fetch` で URL を受け取ってページを移るので、CSP に Google を足さなくてよい
- `shortcuts://` のリンク・棋譜の保存（`blob:` の URL に移る）は CSP の対象ではない
- zod は eval が使えるか試し、そのたびに違反として報告されるので、`src/analysis/manifest.ts` で `z.config({ jitless: true })` にしている
- `void dev` では Vite の HMR のために、Void が `ws://localhost:*` と `worker-src blob:` を足す（ビルドには入らない）
- 違反はブラウザが `/_void/csp-report` に送り、Workers Logs に `CSP report` と出る

### 解析エンジンの Worker の CSP（`routing.headers` の `/engine/*`）

```
default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

Worker の CSP は、ページではなく Worker のスクリプト（`/engine/usi-worker.js`）のレスポンスのヘッダーで決まる。

- エンジン（やねうら王）は上流のコードで、アプリと同じオリジンで動く。乗っ取られても、利用者の Cookie で `/api/*` を叩いたり、外にデータを送ったりできないよう、通信を一切させない（`fetch`・WebSocket・ほかのサイトの `importScripts` が止まる）
- `yaneuraou.js`（スレッド版は `yaneuraou-threads.js`）は `importScripts` で同じオリジンから読む（`script-src 'self'`）。wasm と評価関数はページが取ってきて `postMessage` で渡すので、Worker は通信しなくてよい
- スレッド版は、エンジンの Worker の中でスレッドごとの Worker を作り、`yaneuraou-threads.js` を読ませる。`worker-src` を書いていないので `script-src 'self'` が使われ、同じオリジンの Worker だけ作れる。スレッドの Worker のスクリプトも `/engine/*` なので、同じ CSP が付く
- wasm を動かすのに `'wasm-unsafe-eval'` が要る。ページは wasm を動かさないので、ページの CSP には足さない

### 変えるとき

- 外のサイトの画像・スクリプト・通信を足したら、`csp.directives` の該当するディレクティブに足す（足したディレクティブは既定の値を置き換えるので、`'self'` も書く）
- Worker で通信が要るようになったら（たとえばエンジンが自分でファイルを取る）、`/engine/*` の `connect-src` に必要な URL だけ足す
- 試すときは `csp` に `reportOnly: true` を付けると、止めずに報告だけになる
- 確かめ方: `vite build` してから `vite preview` で開き、`curl -I` でヘッダーを見る。ブラウザの開発者ツールのコンソールに CSP の違反が出ていないか、解析が動くかを見る
- 確かめ方（COOP・COEP）: 開発者ツールのコンソールで `crossOriginIsolated` が `true` か、COEP で止まったファイルがないかを見る
- 決めた値は `src/security-headers.test.ts` でも確かめている

## 古いバージョンを公開しない

`void.config.ts` で `preview_urls: false` にしている（本番もプレビューも）。

`preview_urls` が有効だと、デプロイしたバージョンごとに `https://<バージョン>-kifu-chou.kaito4681.workers.dev` が作られ、
古いバージョンも本番の D1 とシークレットにつながったまま開ける。
直したはずのバグを、古いバージョンの URL から突けてしまう。

- デプロイの確認（`/__void/ready`）は、新しいバージョンを 0% で置いたうえで Worker の workers.dev の URL に対して行われる。
  そのため、デプロイのワークフローでは `CLOUDFLARE_WORKERS_SUBDOMAIN` が必要
- `/__void/ready` はバージョン ID を返すが、`preview_urls` が無効なら ID から古いバージョンを開く方法はない

## ログインの Cookie に `__Host-` を付ける

本番とプレビューの Worker は、どちらも `kaito4681.workers.dev` の下にあり、同じサイトになる。
別の Worker から `Domain=kaito4681.workers.dev` の Cookie を書けるので、ログインの Cookie を上書きされるおそれがある。

HTTPS のときは、Better Auth の Cookie の名前を `__Host-better-auth.*` にしている（`src/auth/cookies.ts`）。
`__Host-` の Cookie は Secure・`Path=/`・Domain なしでないとブラウザが受け付けず、別のサブドメインからは書けない。

- `http://localhost` の開発では Secure の Cookie を使えないので、これまでどおり `better-auth.*` を使う
- Cookie の名前を変えたので、この変更をデプロイすると全員が一度ログアウトされる
