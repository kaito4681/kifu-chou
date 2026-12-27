import { defineEnv, string } from "void/env";

// ローカルではリポジトリ直下の .env に、本番・プレビューでは各 Worker に
// `wrangler secret put` で設定する。BETTER_AUTH_SECRET はデプロイ時に Void が作る。
// .env.example は Void が受け付けないので置かない（要るキーはここに書いたものだけ）。
//
// AUTH_GOOGLE_*: Google Cloud Console で作った OAuth クライアント（ウェブ アプリケーション）の値。
// ローカルでログインするには、承認済みのリダイレクト URI に
// http://localhost:5173/api/auth/callback/google を登録し、開発用サーバーを 5173 番で動かす。
export default defineEnv({
  AUTH_GOOGLE_CLIENT_ID: string(),
  AUTH_GOOGLE_CLIENT_SECRET: string(),
});
