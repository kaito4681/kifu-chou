/**
 * ユーザーごとに送る回数を数える（docs/api.md の「送る回数の制限」）。
 *
 * - 10 分ごとの区切りの中で perWindow 回まで
 * - 日本時間の 1 日に perDay 回まで
 *
 * Cloudflare の rate limiter は数える長さが 10 秒か 60 秒だけで、1 日の上限を作れないので、
 * 回数はデータベースの行（1 人 1 行）に持つ。数えるのと上限を確かめるのは 1 回の INSERT … ON CONFLICT で行い、
 * 同時に送っても上限を超えない。断った分は数えない。
 * 数えるもの（トークンで送る・画面から保存する）ごとに表を分ける（src/db/schema.ts の rateLimitTable）。
 */
import type { RateLimitTable } from "@schema";
import { db, eq, sql } from "void/db";
import { RATE_WINDOW_MINUTES } from "./limits";

export const RATE_WINDOW_MS = RATE_WINDOW_MINUTES * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
/** 日本時間は UTC より 9 時間進んでいる（夏時間はない） */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export type RateLimits = {
  /** 1 つの区切りに送れる回数 */
  perWindow: number;
  /** 日本時間の 1 日に送れる回数 */
  perDay: number;
};

/** now を含む 10 分の区切りの始まり（unix ミリ秒） */
export function windowStart(now: number): number {
  return now - (now % RATE_WINDOW_MS);
}

/** now を含む日本時間の 1 日の始まり（unix ミリ秒） */
export function dayStart(now: number): number {
  return now - ((now + JST_OFFSET_MS) % DAY_MS);
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export type RateCounts = {
  windowStart: number;
  windowCount: number;
  dayStart: number;
  dayCount: number;
};

/** 上限に当たったとき、何秒後に送れるか */
export function retryAfterSeconds(now: number, counts: RateCounts, perDay: number): number {
  const day = dayStart(now);
  const until =
    counts.dayStart === day && counts.dayCount >= perDay
      ? day + DAY_MS
      : windowStart(now) + RATE_WINDOW_MS;
  return Math.max(1, Math.ceil((until - now) / 1000));
}

/**
 * userId のユーザーが 1 回送ったと table に数える。上限に当たっていれば数えずに、何秒後に送れるかを返す。
 */
export async function consumeRateLimit(
  table: RateLimitTable,
  limits: RateLimits,
  userId: string,
  now: number,
): Promise<RateLimitResult> {
  const w = windowStart(now);
  const d = dayStart(now);
  // 初めてなら行を作る。あれば数える。ON CONFLICT の SET と WHERE の列は、書き換える前の行の値を指す。
  // WHERE に当たらなければ書き換えず、RETURNING も何も返さない
  const counted = await db
    .insert(table)
    .values({ userId, windowStart: w, windowCount: 1, dayStart: d, dayCount: 1 })
    .onConflictDoUpdate({
      target: table.userId,
      set: {
        windowCount: sql`CASE WHEN ${table.windowStart} = ${w} THEN ${table.windowCount} + 1 ELSE 1 END`,
        windowStart: w,
        dayCount: sql`CASE WHEN ${table.dayStart} = ${d} THEN ${table.dayCount} + 1 ELSE 1 END`,
        dayStart: d,
      },
      setWhere: sql`NOT (${table.windowStart} = ${w} AND ${table.windowCount} >= ${limits.perWindow})
        AND NOT (${table.dayStart} = ${d} AND ${table.dayCount} >= ${limits.perDay})`,
    })
    .returning({ userId: table.userId });
  if (counted.length > 0) return { ok: true };

  const [row] = await db
    .select({
      windowStart: table.windowStart,
      windowCount: table.windowCount,
      dayStart: table.dayStart,
      dayCount: table.dayCount,
    })
    .from(table)
    .where(eq(table.userId, userId));
  // 断ったのだから行はあるはず。なければ（ユーザーが消された）少し待たせる
  if (!row) return { ok: false, retryAfterSeconds: 1 };
  return { ok: false, retryAfterSeconds: retryAfterSeconds(now, row, limits.perDay) };
}
