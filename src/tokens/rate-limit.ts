/**
 * トークンで送る回数の制限（docs/api.md の「送る回数の制限」）。
 *
 * - 1 つのトークンで、10 分ごとの区切りの中で 10 回まで
 * - 1 つのトークンで、日本時間の 1 日に 100 回まで
 *
 * Cloudflare の rate limiter は数える長さが 10 秒か 60 秒だけで、1 日の上限を作れないので、
 * 回数は `api_token` の行に持つ。数えるのと上限を確かめるのは 1 回の UPDATE で行い、同時に送っても上限を超えない。
 * 断った分は数えない。保存できなかった KIF（読めない・保存済み）も 1 回と数える。
 */
import { apiToken } from "@schema";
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
 * 1 回送ったと数える。上限に当たっていれば数えずに、何秒後に送れるかを返す。
 * 数えるときに、最後に使った日時も書き換える（書き込みは 1 回で済む）。
 */
export async function consumeUpload(tokenId: string, now: number): Promise<RateLimitResult> {
  const w = windowStart(now);
  const d = dayStart(now);
  // SQLite の UPDATE では、SET の右辺の列はどれも書き換える前の値を指す
  const updated = await db
    .update(apiToken)
    .set({
      limitWindowCount: sql`CASE WHEN ${apiToken.limitWindowStart} = ${w} THEN ${apiToken.limitWindowCount} + 1 ELSE 1 END`,
      limitWindowStart: w,
      limitDayCount: sql`CASE WHEN ${apiToken.limitDayStart} = ${d} THEN ${apiToken.limitDayCount} + 1 ELSE 1 END`,
      limitDayStart: d,
      lastUsedAt: new Date(now),
    })
    .where(
      sql`${apiToken.id} = ${tokenId}
        AND NOT (${apiToken.limitWindowStart} = ${w} AND ${apiToken.limitWindowCount} >= ${UPLOADS_PER_WINDOW})
        AND NOT (${apiToken.limitDayStart} = ${d} AND ${apiToken.limitDayCount} >= ${UPLOADS_PER_DAY})`,
    )
    .returning({ id: apiToken.id });
  if (updated.length > 0) return { ok: true };

  const [row] = await db
    .select({
      windowStart: apiToken.limitWindowStart,
      windowCount: apiToken.limitWindowCount,
      dayStart: apiToken.limitDayStart,
      dayCount: apiToken.limitDayCount,
    })
    .from(apiToken)
    .where(eq(apiToken.id, tokenId));
  // 確かめるあいだにトークンが消された。次のリクエストは invalid_token になる
  if (!row) return { ok: false, retryAfterSeconds: 1 };
  return { ok: false, retryAfterSeconds: retryAfterSeconds(now, row) };
}
