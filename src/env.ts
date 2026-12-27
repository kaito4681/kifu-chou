import { defineEnv, string } from "void/env";

// ローカルではリポジトリ直下の .env に、本番・プレビューでは各 Worker に
// `wrangler secret put` で設定する。BETTER_AUTH_SECRET はデプロイ時に Void が作る。
export default defineEnv({
  AUTH_GOOGLE_CLIENT_ID: string(),
  AUTH_GOOGLE_CLIENT_SECRET: string(),
});
