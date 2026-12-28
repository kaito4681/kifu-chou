import { defineMiddleware } from "void";
import { apiError, isValidatorError } from "../../api/errors";

// 入力の形が違うときに withValidator が返す 400 を、API のエラーの形 `{ error: "invalid_request" }` にそろえる
export default defineMiddleware(async (c, next) => {
  await next();
  if (c.res.status !== 400) return;
  const body: unknown = await c.res
    .clone()
    .json()
    .catch(() => null);
  if (isValidatorError(body)) c.res = apiError(c, 400, "invalid_request");
});
