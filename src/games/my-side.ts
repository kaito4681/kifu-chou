/**
 * 自分の側（`game.mySide`）を、登録した名前から SQL で決め直す。docs/database.md
 * 名前の書き込みと同じ db.batch に入れて使う（D1 では batch がひとつのトランザクションになる）。
 */
import { game, playerName } from "@schema";
import { and, db, eq, isNull, ne, or, sql, type AnyColumn, type SQL } from "void/db";
import type { Side } from "../shogi/types";

function isMyName(userId: string, name: AnyColumn): SQL {
  return sql`EXISTS (SELECT 1 FROM ${playerName} WHERE ${playerName.userId} = ${userId} AND ${playerName.name} = ${name})`;
}

/**
 * 登録した名前から、手で選んでいない対局の自分の側を決め直す（side.ts の whichSide と同じ決め方）。
 * 片方の名前だけが当てはまればその側、どちらも当てはまらないか両方当てはまれば null（あとで聞く）。
 * 名前を変えたときに使うので、名前の変更と同じ db.batch に入れて 1 回で書き込む。
 */
export function redecideMySide(userId: string) {
  const sente = isMyName(userId, game.senteName);
  const gote = isMyName(userId, game.goteName);
  const decided = sql`CASE
    WHEN ${sente} AND NOT ${gote} THEN 'sente'
    WHEN ${gote} AND NOT ${sente} THEN 'gote'
    ELSE NULL
  END`;
  return db
    .update(game)
    .set({ mySide: decided })
    .where(
      and(
        eq(game.userId, userId),
        eq(game.mySideManual, false),
        // D1 は書き込んだ行の数で数えるので、変わらない行は書き込まない
        sql`${game.mySide} IS NOT (${decided})`,
      ),
    );
}

/**
 * 名前を保存して決め直したあとに、答えた対局が答えと違う側になっていたら（ほかの画面で相手の名前も
 * 登録していて、両方の名前が当てはまるなど）、答えを手で選んだものとして残す。
 */
export function keepAnswerQuery(userId: string, gameId: string, answer: Side) {
  return db
    .update(game)
    .set({ mySide: answer, mySideManual: true })
    .where(
      and(
        eq(game.id, gameId),
        eq(game.userId, userId),
        or(isNull(game.mySide), ne(game.mySide, answer)),
      ),
    );
}

/**
 * 答え直しで名前を保存するときに、前の「今回だけ」「どちらでもない」の印（mySideManual）を下ろす。
 * 下ろさないと redecideMySide がこの対局を飛ばし、名前で決めた答えにならない。
 */
export function clearManualQuery(userId: string, gameId: string) {
  return db
    .update(game)
    .set({ mySideManual: false })
    .where(and(eq(game.id, gameId), eq(game.userId, userId), eq(game.mySideManual, true)));
}
