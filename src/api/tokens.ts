import type { Context } from "hono";
import type { CloudEnv } from "void";
import { z } from "zod";
import { API_SCOPES } from "../tokens/scopes";
import type { ApiTokenError } from "../tokens/store";
import { throwApiError } from "./errors";
import { currentUserId } from "./user";

/** トークンを作れなかった理由ごとの状態コード（docs/api.md） */
export const API_TOKEN_ERROR_STATUS = {
  name_empty: 422,
  name_too_long: 422,
  token_limit: 422,
} as const satisfies Record<ApiTokenError, number>;

/** トークンを作るときの本文。名前の細かい確かめは checkTokenName が行う */
export const createTokenBody = z.strictObject({
  name: z.string().max(200),
  scopes: z.array(z.enum(API_SCOPES)).min(1).max(API_SCOPES.length),
});

/**
 * Cookie でログインしているユーザーの ID。トークンではトークンを扱えない。
 * トークンの権限（src/tokens/scopes.ts）に `/api/tokens` はないので 01.shared.ts で 403 になるが、念のためここでも断る。
 */
export function sessionUserId(c: Context<CloudEnv>): string {
  if (c.get("tokenRequest")) throwApiError(c, 403, "insufficient_scope");
  return currentUserId(c);
}
