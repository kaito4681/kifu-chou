/**
 * トークン（iPhone のショートカット）で最後に送った対局（D1 の `last_sent_game` テーブル）。
 * ホーム画面のアプリを開いたときに、送ったばかりの対局へ移るのに使う（docs/shortcut.md の「ホーム画面のアプリ」）。
 */
import { lastSentGame } from "@schema";
import { and, db, eq, gte } from "void/db";

/** 送ってからこの時間のうちにアプリを開いたら、その対局へ移る。それより前のものは古いとみなす */
export const LAST_SENT_TTL_MS = 5 * 60 * 1000;

export interface LastSent {
  gameId: string;
  /** 送った日時（unix ミリ秒） */
  sentAt: number;
}

/** 最後に送った対局を書き換える。保存した（201）・保存済み（409）のどちらでも呼ぶ */
export async function recordLastSent(userId: string, gameId: string, now: number): Promise<void> {
  await db
    .insert(lastSentGame)
    .values({ userId, gameId, sentAt: now })
    .onConflictDoUpdate({ target: lastSentGame.userId, set: { gameId, sentAt: now } });
}

/** LAST_SENT_TTL_MS のうちに送った対局。なければ（古い・消した・送っていない）null */
export async function recentLastSent(userId: string, now: number): Promise<LastSent | null> {
  const [row] = await db
    .select({ gameId: lastSentGame.gameId, sentAt: lastSentGame.sentAt })
    .from(lastSentGame)
    .where(and(eq(lastSentGame.userId, userId), gte(lastSentGame.sentAt, now - LAST_SENT_TTL_MS)))
    .limit(1);
  return row ?? null;
}
