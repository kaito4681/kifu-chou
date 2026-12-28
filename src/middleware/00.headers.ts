import { defineMiddleware } from "void";

// Void がページのレスポンスに付ける X-Powered-By を外す（使っているフレームワークを外に知らせない）。
// ほかのセキュリティのヘッダーは void.config.ts の routing.headers と csp で付ける。docs/security.md
export default defineMiddleware(async (c, next) => {
  await next();
  if (c.res.headers.has("x-powered-by")) c.res.headers.delete("x-powered-by");
});
