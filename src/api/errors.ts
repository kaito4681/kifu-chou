import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * API が返すエラーの形。画面は `error` の値を見て、出す文言を決める。
 * 文言は画面側で持ち、API は決まった短い英語のコードだけを返す。
 */
export type ApiErrorBody = { error: string };

export function apiError(c: Context, status: ContentfulStatusCode, error: string) {
  return c.json({ error } satisfies ApiErrorBody, status);
}

/**
 * エラーを返してハンドラーを抜ける。
 * ハンドラーが Response を返すと、型付きの fetch（void/client）が返り値の型を読めなくなるので、
 * 成功のときはオブジェクトを返し、エラーはこれで投げる。extra は本文に足す項目（重複した対局の ID など）。
 */
export function throwApiError(
  c: Context,
  status: ContentfulStatusCode,
  error: string,
  extra: Record<string, unknown> = {},
): never {
  throw new HTTPException(status, { res: c.json({ ...extra, error }, status) });
}

/** Void の withValidator が、入力の形が違うときに返す `error` の値 */
const VALIDATOR_ERRORS: ReadonlySet<string> = new Set([
  "Validation failed",
  "Invalid JSON body",
  "Invalid form body",
]);

/**
 * withValidator が返した 400 か。API のエラーの形（`invalid_request`）にそろえるために見分ける。
 * ハンドラーが自分で返した 400 は、決まったコードを持つのでそのままにする。
 */
export function isValidatorError(body: unknown): boolean {
  if (typeof body !== "object" || body === null || !("error" in body)) return false;
  return typeof body.error === "string" && VALIDATOR_ERRORS.has(body.error);
}
