import { parseKif } from "../shogi/kif";
import { whichSide } from "../shogi/side";
import type { GameStore, SaveOutcome, SideAnswer, SideQuestion } from "./types";

/**
 * KIF を読んで保存する。同じ対局が保存済みなら保存せずにそれを返す。
 * 登録した名前でどちらが自分か決まらなければ、mySide = null で保存してから聞く（docs/database.md）。
 */
export async function saveKif(store: GameStore, userId: string, kif: string): Promise<SaveOutcome> {
  const parsed = await parseKif(kif);
  if (!parsed.ok) return { kind: "error", message: parsed.error.message };
  const { parserVersion: _, ...meta } = parsed.meta;

  const existing = await store.findDuplicate(userId, meta.startedAt, meta.movesHash);
  if (existing) return { kind: "duplicate", game: existing };

  const names = await store.myNames(userId);
  const side = whichSide(meta, names);
  const game = await store.insert(
    userId,
    { ...meta, mySide: side === "ask" ? null : side, mySideManual: false },
    kif,
  );
  return { kind: "saved", game, askSide: side === "ask" ? sideQuestion(meta, names) : null };
}

function sideQuestion(
  game: { senteName: string; goteName: string },
  myNames: readonly string[],
): SideQuestion {
  return {
    canRemember: !(myNames.includes(game.senteName) && myNames.includes(game.goteName)),
  };
}

/**
 * 「どちらがあなたですか？」の答えを保存する。
 * 名前を保存したときだけ、名前で決めた答えとして扱う（名前を変えたら決め直す対象になる）。
 * それ以外（今回だけ・どちらでもない）は手で選んだ答えとして、決め直しで上書きしない。
 */
export async function answerSide(
  store: GameStore,
  userId: string,
  input: { gameId: string; answer: SideAnswer; remember: boolean },
): Promise<boolean> {
  const game = await store.get(userId, input.gameId);
  if (!game) return false;
  if (input.answer === "none") {
    await store.setMySide(userId, game.id, "none", true);
    return true;
  }
  const names = await store.myNames(userId);
  const remember = input.remember && sideQuestion(game, names).canRemember;
  if (remember) {
    await store.addMyName(userId, input.answer === "sente" ? game.senteName : game.goteName);
  }
  await store.setMySide(userId, game.id, input.answer, !remember);
  return true;
}
