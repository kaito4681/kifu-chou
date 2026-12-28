/**
 * トークンで送る回数の制限（docs/api.md の「送る回数の制限」）。
 *
 * - 1 人のユーザーで、10 分ごとの区切りの中で 10 回まで
 * - 1 人のユーザーで、日本時間の 1 日に 100 回まで
 *
 * トークンごとではなくユーザーごとに数える。トークンを作り直しても・消しても回数は戻らない。
 * 回数は `api_rate_limit` の行に持つ（数え方は src/api/rate-limit.ts）。
 * 断った分は数えない。保存できなかった KIF（読めない・保存済み）も 1 回と数える。
 */
import { apiRateLimit } from "@schema";
import {
  consumeRateLimit,
  RATE_WINDOW_MS,
  retryAfterSeconds as retryAfter,
  type RateCounts,
  type RateLimitResult,
} from "../api/rate-limit";
import { UPLOADS_PER_DAY, UPLOADS_PER_WINDOW } from "./limits";

export { dayStart, windowStart, type RateLimitResult } from "../api/rate-limit";
export { UPLOADS_PER_DAY, UPLOADS_PER_WINDOW };
export const UPLOAD_WINDOW_MS = RATE_WINDOW_MS;

/** 上限に当たったとき、何秒後に送れるか */
export function retryAfterSeconds(now: number, counts: RateCounts): number {
  return retryAfter(now, counts, UPLOADS_PER_DAY);
}

/**
 * userId のユーザーが 1 回送ったと数える。上限に当たっていれば数えずに、何秒後に送れるかを返す。
 */
export function consumeUpload(userId: string, now: number): Promise<RateLimitResult> {
  return consumeRateLimit(
    apiRateLimit,
    { perWindow: UPLOADS_PER_WINDOW, perDay: UPLOADS_PER_DAY },
    userId,
    now,
  );
}
