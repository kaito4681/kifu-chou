import { db } from "void/db";
import { canRememberName, MAX_PLAYER_NAMES, myNames, rememberNameQuery } from "../players/store";
import { parseKif } from "../shogi/kif";
import { whichSide } from "../shogi/side";
import {
  countGames,
  findDuplicate,
  getGameSummary,
  insertGame,
  MAX_GAMES_PER_USER,
  setMySide,
} from "./store";
import { keepAnswerQuery, redecideMySide } from "./my-side";
import type { SaveOutcome, SideAnswer, SideQuestion } from "./types";

/**
 * KIF を読んで保存する。同じ対局が保存済みなら保存せずにそれを返す。
 * 登録した名前でどちらが自分か決まらなければ、mySide = null で保存してから聞く（docs/database.md）。
 */
export async function saveKif(userId: string, kif: string): Promise<SaveOutcome> {
  const parsed = await parseKif(kif);
  if (!parsed.ok) return { kind: "error", reason: "parse", message: parsed.error.message };
  const { meta } = parsed;

  const [existing, saved, names] = await Promise.all([
    findDuplicate(userId, meta.startedAt, meta.movesHash),
    countGames(userId),
    myNames(userId),
  ]);
  if (existing) return { kind: "duplicate", game: existing };
  if (saved >= MAX_GAMES_PER_USER) {
    return {
      kind: "error",
      reason: "limit",
      message: `保存できる対局は 1 人 ${MAX_GAMES_PER_USER.toLocaleString("ja-JP")} 局までです。`,
    };
  }

  const side = whichSide(meta, names);
  const game = await insertGame(userId, meta, side === "ask" ? null : side, kif);
  if (!game) {
    // 確かめてから入れるまでのあいだに、同じ対局が別のリクエストで保存された
    const other = await findDuplicate(userId, meta.startedAt, meta.movesHash);
    if (other) return { kind: "duplicate", game: other };
    throw new Error("saved game not found after a conflict");
  }
  return { kind: "saved", game, askSide: side === "ask" ? sideQuestion(meta, names) : null };
}

/** どちらが自分かを聞くときの情報。 */
export function sideQuestion(
  game: { senteName: string; goteName: string },
  myNames: readonly string[],
): SideQuestion {
  return {
    canRemember: !(myNames.includes(game.senteName) && myNames.includes(game.goteName)),
  };
}

/**
 * 「どちらがあなたですか？」の答えを保存する。
 * 名前を保存したときは、名前で決めた答えとして扱い、ほかの対局もその名前で決め直す。
 * それ以外（今回だけ・どちらでもない）は手で選んだ答えとして、決め直しで上書きしない。
 */
export async function answerSide(
  userId: string,
  input: { gameId: string; answer: SideAnswer; remember: boolean },
): Promise<boolean> {
  const game = await getGameSummary(userId, input.gameId);
  if (!game) return false;
  if (input.answer === "none") return setMySide(userId, game.id, "none", true);

  const names = await myNames(userId);
  const name = input.answer === "sente" ? game.senteName : game.goteName;
  const remember =
    input.remember &&
    sideQuestion(game, names).canRemember &&
    canRememberName(name) &&
    (names.includes(name) || names.length < MAX_PLAYER_NAMES);
  if (!remember) return setMySide(userId, game.id, input.answer, true);

  await db.batch([
    rememberNameQuery(userId, name),
    redecideMySide(userId),
    keepAnswerQuery(userId, game.id, input.answer),
  ]);
  return true;
}
