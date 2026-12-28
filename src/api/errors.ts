import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * API が返すエラーの形。画面は `error` の値を見て、出す文言を決める。
 * 文言は画面側で持ち、API は決まった短い英語のコードだけを返す。
 */
export type ApiErrorBody = { error: string };

export function apiError(c: Context, status: ContentfulStatusCode, error: string) {
  return c.json({ error } satisfies ApiErrorBody, status);
}
