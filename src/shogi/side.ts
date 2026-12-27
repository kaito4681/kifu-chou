import type { Side, Winner } from "./types";

/**
 * 登録してある自分の名前から、自分がどちらの側かを決める。
 * どちらとも合わない、または両方と合う（自分どうしの対局など）ときは "ask"（利用者に聞く）。
 *
 * 名前は KIF の値そのまま、大文字・小文字も区別して比べる。
 * 将棋ウォーズの ID は KIF に登録どおりの綴りで書かれ、棋桜などは自由な名前なので、
 * ゆるく比べると別人を自分と取り違えるおそれのほうが大きい。合わなければ聞けばよい。
 */
export function whichSide(
  game: { senteName: string; goteName: string },
  myNames: readonly string[],
): Side | "ask" {
  const sente = myNames.includes(game.senteName);
  const gote = myNames.includes(game.goteName);
  if (sente === gote) return "ask";
  return sente ? "sente" : "gote";
}

export type Outcome = "win" | "loss" | "draw" | "unknown";

/** 自分の側と勝者から、自分の勝ち負けを求める。 */
export function outcomeFor(winner: Winner, mySide: Side): Outcome {
  if (winner === null) return "unknown";
  if (winner === "draw") return "draw";
  return winner === mySide ? "win" : "loss";
}
