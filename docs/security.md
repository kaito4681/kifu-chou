# セキュリティのヘッダー

レスポンスに付けるヘッダーと CSP（Content Security Policy）。設定はすべて `void.config.ts` にある。

## すべてのレスポンス（`routing.headers` の `/*`）

ページ・API・静的ファイル（`public/`）のどれにも付ける。静的ファイルも Worker を通して配るので（`runWorkerFirst`）付く。

| ヘッダー                    | 値                                                             | 理由                                                                    |
| --------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `X-Content-Type-Options`    | `nosniff`                                                      | Content-Type と違う種類のファイルとして読ませない                       |
| `X-Frame-Options`           | `DENY`                                                         | ほかのサイトの iframe に入れさせない（CSP の `frame-ancestors` と同じ） |
| `Referrer-Policy`           | `same-origin`                                                  | ほかのサイトには参照元を送らない。送る必要のある相手がない              |
| `Permissions-Policy`        | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | 使わない機能を止める。クリップボードは棋譜の貼り付けで使うので止めない  |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains`                          | HTTPS だけで開かせる（2 年）。`preload` は付けない                      |

Void がページに付ける `X-Powered-By: Void` は `src/middleware/00.headers.ts` で外す。

## ページの CSP（`csp`）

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

## 解析エンジンの Worker の CSP（`routing.headers` の `/engine/*`）

```
default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

Worker の CSP は、ページではなく Worker のスクリプト（`/engine/usi-worker.js`）のレスポンスのヘッダーで決まる。

- エンジン（やねうら王）は上流のコードで、アプリと同じオリジンで動く。乗っ取られても、利用者の Cookie で `/api/*` を叩いたり、外にデータを送ったりできないよう、通信を一切させない（`fetch`・WebSocket・ほかのサイトの `importScripts` が止まる）
- `yaneuraou.js` は `importScripts` で同じオリジンから読む（`script-src 'self'`）。wasm と評価関数はページが取ってきて `postMessage` で渡すので、Worker は通信しなくてよい
- wasm を動かすのに `'wasm-unsafe-eval'` が要る。ページは wasm を動かさないので、ページの CSP には足さない

## 変えるとき

- 外のサイトの画像・スクリプト・通信を足したら、`csp.directives` の該当するディレクティブに足す（足したディレクティブは既定の値を置き換えるので、`'self'` も書く）
- Worker で通信が要るようになったら（たとえばエンジンが自分でファイルを取る）、`/engine/*` の `connect-src` に必要な URL だけ足す
- 試すときは `csp` に `reportOnly: true` を付けると、止めずに報告だけになる
- 確かめ方: `vite build` してから `vite preview` で開き、`curl -I` でヘッダーを見る。ブラウザの開発者ツールのコンソールに CSP の違反が出ていないか、解析が動くかを見る
- 決めた値は `src/security-headers.test.ts` でも確かめている
