/**
 * 一覧の SQL の条件。
 */
import { game } from "@schema";
import { and, eq, inArray, isNull, lt, ne, or, type SQL } from "void/db";
import type { ResultFilter } from "./types";

/** 自分の側が先手か後手に決まっている。他人の対局と未回答は、自分から見た結果を持たない */
const decided = inArray(game.mySide, ["sente", "gote"]);

/**
 * 自分から見た結果の条件。結果は列に持たず、winner と mySide から求める（docs/database.md）。
 * 一覧の勝敗の数もこれで数える。
 */
export const RESULT_CONDITION: Readonly<Record<ResultFilter, SQL>> = {
  win: and(decided, eq(game.winner, game.mySide))!,
  loss: and(decided, inArray(game.winner, ["sente", "gote"]), ne(game.winner, game.mySide))!,
  draw: and(decided, eq(game.winner, "draw"))!,
  unknown: and(decided, isNull(game.winner))!,
};

/** 新しい順で cursor より後ろ（古い）の対局。並びは (startedAt, id) の降順 */
export function cursorCondition(after: { startedAt: number; id: string }): SQL {
  return or(
    lt(game.startedAt, after.startedAt),
    and(eq(game.startedAt, after.startedAt), lt(game.id, after.id)),
  )!;
}
