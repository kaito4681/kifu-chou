import { myNames } from "../players/store";
import { MAX_KIF_BYTES, parseKif, type KifParseError } from "../shogi/kif";
import { whichSide } from "../shogi/side";
import { countGames, findDuplicate, insertGame, MAX_GAMES_PER_USER } from "./store";
import type { InvalidKif, InvalidKifReason, SaveOutcome, SideQuestion } from "./types";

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
 * KIF を読んで保存する。同じ対局が保存済みなら保存せずにそれを返す。
 * 登録した名前でどちらが自分か決まらなければ、mySide = null で保存してから聞く（docs/database.md）。
 */
export async function saveKif(userId: string, kif: string): Promise<SaveOutcome> {
  // UTF-8 のバイト数は UTF-16 の文字数より少なくならないので、文字数で超えていればバイト数を数えずに断る
  if (kif.length > MAX_KIF_BYTES) return { kind: "invalid_kif", detail: { reason: "too_large" } };
  const parsed = await parseKif(kif);
  if (!parsed.ok) return { kind: "invalid_kif", detail: invalidKif(parsed.error) };
  const { meta } = parsed;

  const [existing, saved, names] = await Promise.all([
    findDuplicate(userId, meta.startedAt, meta.movesHash),
    countGames(userId),
    myNames(userId),
  ]);
  if (existing) return { kind: "duplicate", game: existing };
  if (saved >= MAX_GAMES_PER_USER) return { kind: "game_limit" };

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
