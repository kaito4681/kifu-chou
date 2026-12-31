/**
 * 一覧の絞り込みを SQL の条件にする。意味は filters.ts の matchesFilter と同じにする
 * （query.test.ts で、同じ対局に対して両方の結果が一致することを確かめている）。
 */
import { game } from "@schema";
import { and, eq, gte, inArray, isNull, lt, ne, or, sql, type AnyColumn, type SQL } from "void/db";
import { DAY_MS, jstDayStart } from "./filters";
import type { GameFilter, ResultFilter } from "./types";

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

/** 名前に needle が含まれるか。大文字・小文字は ASCII だけ同一視する（SQLite の lower と同じ） */
function nameContains(name: AnyColumn, needle: string): SQL {
  return sql`instr(lower(${name}), lower(${needle})) > 0`;
}

/** 相手の名前。自分の側が決まっていなければ、どちらの名前でもよい */
function opponentContains(needle: string): SQL {
  return sql`CASE ${game.mySide}
    WHEN 'sente' THEN ${nameContains(game.goteName, needle)}
    WHEN 'gote' THEN ${nameContains(game.senteName, needle)}
    ELSE ${or(nameContains(game.senteName, needle), nameContains(game.goteName, needle))}
  END`;
}

/** 絞り込みの条件。userId の条件は含まないので、呼ぶ側で必ず足す。 */
export function filterConditions(filter: GameFilter): SQL[] {
  const conditions: SQL[] = [];
  if (filter.timeControl) conditions.push(eq(game.timeControl, filter.timeControl));
  if (filter.rule) conditions.push(eq(game.rule, filter.rule));
  if (filter.source) conditions.push(eq(game.source, filter.source));
  if (filter.side) conditions.push(eq(game.mySide, filter.side));
  if (filter.result) conditions.push(RESULT_CONDITION[filter.result]);
  if (filter.opponent) conditions.push(opponentContains(filter.opponent));
  const from = filter.from === null ? null : jstDayStart(filter.from);
  if (from !== null) conditions.push(gte(game.startedAt, from));
  const to = filter.to === null ? null : jstDayStart(filter.to);
  if (to !== null) conditions.push(lt(game.startedAt, to + DAY_MS));
  return conditions;
}

/** 新しい順で cursor より後ろ（古い）の対局。並びは (startedAt, id) の降順 */
export function cursorCondition(after: { startedAt: number; id: string }): SQL {
  return or(
    lt(game.startedAt, after.startedAt),
    and(eq(game.startedAt, after.startedAt), lt(game.id, after.id)),
  )!;
}
