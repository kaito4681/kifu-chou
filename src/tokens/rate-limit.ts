/**
 * トークンで送る回数の制限（docs/api.md の「送る回数の制限」）。
 *
 * - 1 人のユーザーで、10 分ごとの区切りの中で 10 回まで
 * - 1 人のユーザーで、日本時間の 1 日に 100 回まで
 *
 * トークンごとではなくユーザーごとに数える。トークンを作り直しても・消しても回数は戻らない。
 * Cloudflare の rate limiter は数える長さが 10 秒か 60 秒だけで、1 日の上限を作れないので、
 * 回数は `api_rate_limit` の行に持つ。数えるのと上限を確かめるのは 1 回の INSERT … ON CONFLICT で行い、
 * 同時に送っても上限を超えない。
 * 断った分は数えない。保存できなかった KIF（読めない・保存済み）も 1 回と数える。
 */
import { apiRateLimit, apiToken } from "@schema";
import { db, eq, sql } from "void/db";

export const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
export const UPLOADS_PER_WINDOW = 10;
export const UPLOADS_PER_DAY = 100;

const DAY_MS = 24 * 60 * 60 * 1000;
/** 日本時間は UTC より 9 時間進んでいる（夏時間はない） */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** now を含む 10 分の区切りの始まり（unix ミリ秒） */
export function windowStart(now: number): number {
  return now - (now % UPLOAD_WINDOW_MS);
}

/** now を含む日本時間の 1 日の始まり（unix ミリ秒） */
export function dayStart(now: number): number {
  return now - ((now + JST_OFFSET_MS) % DAY_MS);
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/** 上限に当たったとき、何秒後に送れるか */
export function retryAfterSeconds(
  now: number,
  counts: { windowStart: number; windowCount: number; dayStart: number; dayCount: number },
): number {
  const day = dayStart(now);
  const until =
    counts.dayStart === day && counts.dayCount >= UPLOADS_PER_DAY
      ? day + DAY_MS
      : windowStart(now) + UPLOAD_WINDOW_MS;
  return Math.max(1, Math.ceil((until - now) / 1000));
}

/**
 * userId のユーザーが 1 回送ったと数える。上限に当たっていれば数えずに、何秒後に送れるかを返す。
 * 数えたときは、使ったトークン（tokenId）の最後に使った日時も書き換える。
 */
export async function consumeUpload(
  userId: string,
  tokenId: string,
  now: number,
): Promise<RateLimitResult> {
  const w = windowStart(now);
  const d = dayStart(now);
  // 初めてなら行を作る。あれば数える。ON CONFLICT の SET と WHERE の列は、書き換える前の行の値を指す。
  // WHERE に当たらなければ書き換えず、RETURNING も何も返さない
  const counted = await db
    .insert(apiRateLimit)
    .values({ userId, windowStart: w, windowCount: 1, dayStart: d, dayCount: 1 })
    .onConflictDoUpdate({
      target: apiRateLimit.userId,
      set: {
        windowCount: sql`CASE WHEN ${apiRateLimit.windowStart} = ${w} THEN ${apiRateLimit.windowCount} + 1 ELSE 1 END`,
        windowStart: w,
        dayCount: sql`CASE WHEN ${apiRateLimit.dayStart} = ${d} THEN ${apiRateLimit.dayCount} + 1 ELSE 1 END`,
        dayStart: d,
      },
      setWhere: sql`NOT (${apiRateLimit.windowStart} = ${w} AND ${apiRateLimit.windowCount} >= ${UPLOADS_PER_WINDOW})
        AND NOT (${apiRateLimit.dayStart} = ${d} AND ${apiRateLimit.dayCount} >= ${UPLOADS_PER_DAY})`,
    })
    .returning({ userId: apiRateLimit.userId });
  if (counted.length > 0) {
    await db
      .update(apiToken)
      .set({ lastUsedAt: new Date(now) })
      .where(eq(apiToken.id, tokenId));
    return { ok: true };
  }

  const [row] = await db
    .select({
      windowStart: apiRateLimit.windowStart,
      windowCount: apiRateLimit.windowCount,
      dayStart: apiRateLimit.dayStart,
      dayCount: apiRateLimit.dayCount,
    })
    .from(apiRateLimit)
    .where(eq(apiRateLimit.userId, userId));
  // 断ったのだから行はあるはず。なければ（ユーザーが消された）少し待たせる
  if (!row) return { ok: false, retryAfterSeconds: 1 };
  return { ok: false, retryAfterSeconds: retryAfterSeconds(now, row) };
}
