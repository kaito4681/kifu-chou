import { outcomeFor, type Outcome } from "../shogi/side";
import type { GameSummary } from "./types";

/** 一覧に出す、自分から見た結果。自分の側が決まっていない対局も含む。 */
export type RowOutcome = Outcome | "others" | "unanswered";

export function myOutcome(game: Pick<GameSummary, "mySide" | "winner">): RowOutcome {
  if (game.mySide === null) return "unanswered";
  if (game.mySide === "none") return "others";
  return outcomeFor(game.winner, game.mySide);
}
