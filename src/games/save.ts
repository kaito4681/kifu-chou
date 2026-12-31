import { db } from "void/db";
import { z } from "zod";
import { MAX_PLAYER_NAMES } from "../players/name";
import { canRememberName, insertNameQuery, myNames } from "../players/store";
import { MAX_KIF_BYTES, parseKif, type KifParseError } from "../shogi/kif";
import { whichSide } from "../shogi/side";
import { clearManualQuery, keepAnswerQuery, redecideMySide } from "./my-side";
import {
  countGames,
  findDuplicate,
  findDuplicateByMoves,
  getGameSummary,
  insertGame,
  insertGameIfNewMoves,
  MAX_GAMES_PER_USER,
  setMySide,
} from "./store";
import type { InvalidKif, InvalidKifReason, SaveOutcome, SideAnswer, SideQuestion } from "./types";

const REASON_OF: Readonly<Record<KifParseError["code"], InvalidKifReason>> = {
  too_large: "too_large",
  invalid_kif: "unreadable",
  no_moves: "no_moves",
  illegal_move: "illegal_move",
  missing_started_at: "missing_started_at",
  missing_player: "missing_player",
};

/** 読み込みのエラーを、API で返す理由にする。文言は画面が持つので、コードと手数だけにする */
export function invalidKif(error: KifParseError): InvalidKif {
  const reason = REASON_OF[error.code];
  return error.ply === undefined ? { reason } : { reason, ply: error.ply };
}

/**
 * POST /api/games の本文。UTF-8 のバイト数は UTF-16 の文字数より少なくならないので、
 * 文字数で MAX_KIF_BYTES を超えれば必ず大きすぎる。ここでは極端に長い入力だけを 400 にし、
 * 64KB の上限そのもの（バイト数）は saveKif と parseKif が確かめて invalid_kif（too_large）で返す。
 */
export const saveGameBody = z.strictObject({ kif: z.string().max(MAX_KIF_BYTES) });

/**
 * KIF を読んで保存する。同じ対局が保存済みなら保存せずにそれを返す。
 * 登録した名前でどちらが自分か決まらなければ、mySide = null で保存してから聞く（docs/database.md）。
 */
export async function saveKif(userId: string, kif: string): Promise<SaveOutcome> {
  // UTF-8 のバイト数は UTF-16 の文字数より少なくならないので、文字数で超えていればバイト数を数えずに断る
  if (kif.length > MAX_KIF_BYTES) return { kind: "invalid_kif", detail: { reason: "too_large" } };
  // 開始日時のない棋譜（詰めバト）は、保存した時刻を開始日時にする
  const parsed = await parseKif(kif, { fallbackStartedAt: Date.now() });
  if (!parsed.ok) return { kind: "invalid_kif", detail: invalidKif(parsed.error) };
  const { meta } = parsed;

  // 開始日時が棋譜になければ、送るたびに開始日時が変わるので、指し手だけで同じ対局を探す
  const findSame = () =>
    parsed.startedAtFromKif
      ? findDuplicate(userId, meta.startedAt, meta.movesHash)
      : findDuplicateByMoves(userId, meta.movesHash);
  const [existing, saved, names] = await Promise.all([
    findSame(),
    countGames(userId),
    myNames(userId),
  ]);
  if (existing) return { kind: "duplicate", game: existing };
  if (saved >= MAX_GAMES_PER_USER) return { kind: "game_limit" };

  const side = whichSide(meta, names);
  const mySide = side === "ask" ? null : side;
  const game = parsed.startedAtFromKif
    ? await insertGame(userId, meta, mySide, kif)
    : await insertGameIfNewMoves(userId, meta, mySide, kif);
  if (!game) {
    // 確かめてから入れるまでのあいだに、同じ対局が別のリクエストで保存された
    const other = await findSame();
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
 * 「どちらがあなたですか？」の答えを保存する。対局がなければ false。
 * 名前を保存したときは、名前で決めた答えとして扱い、ほかの対局もその名前で決め直す。
 * 名前を保存できないとき（両方の名前が登録済み・名前の数が上限・前後に空白がある名前）は、
 * エラーにせず「今回だけ」の答えにする。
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
    // 前に手で選んでいたら、名前で決め直せるように印を下ろす
    clearManualQuery(userId, game.id),
    // 同時に答えても上限を超えないよう、数の確認は INSERT の中でも行う
    insertNameQuery(userId, name),
    redecideMySide(userId),
    keepAnswerQuery(userId, game.id, input.answer),
  ]);
  return true;
}
