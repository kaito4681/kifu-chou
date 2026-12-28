import type { Context } from "hono";
import { z } from "zod";
import type { PlayerNameResult } from "../players/store";
import { throwApiError } from "./errors";

type PlayerNameFailure = Extract<PlayerNameResult, { ok: false }>["error"];

/** 名前を書き込めなかった理由ごとの状態コード（docs/api.md）。形は合っているが中身で断るものは 409・422 */
export const PLAYER_NAME_ERROR_STATUS = {
  name_duplicate: 409,
  name_empty: 422,
  name_too_long: 422,
  name_limit: 422,
  not_found: 404,
} as const satisfies Record<PlayerNameFailure, number>;

/** 名前の本文。長さなどの細かい確かめは checkPlayerName が行い、ここでは極端に長い入力だけを 400 にする */
export const playerNameBody = z.strictObject({ name: z.string().max(200) });

/** 名前の書き込みの結果を、返す名前にする。できなかったらエラーを投げる */
export function nameOrThrow(c: Context, result: PlayerNameResult) {
  if (!result.ok) throwApiError(c, PLAYER_NAME_ERROR_STATUS[result.error], result.error);
  return result.name;
}
