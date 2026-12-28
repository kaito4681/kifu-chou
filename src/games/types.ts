import type { MySide as StoredMySide } from "../db/schema";
import type { GameMeta } from "../shogi/types";

/** 自分の側。他人の対局なら "none"、まだ答えていなければ null（docs/database.md の game.mySide）。 */
export type MySide = StoredMySide | null;

/** 一覧の 1 行に使う対局の情報（KIF の原本は持たない）。 */
export type GameSummary = Omit<GameMeta, "parserVersion"> & {
  id: string;
  mySide: MySide;
  /** 手で選んだ答えか。名前を変えたときの決め直しで上書きしない */
  mySideManual: boolean;
};

/** どちらが自分かを聞くときの情報。 */
export type SideQuestion = {
  /** 「この名前を保存する」を出すか。両方の名前が登録済みなら保存しても意味がないので出さない */
  canRemember: boolean;
};

/** 棋譜を保存した結果。 */
export type SaveOutcome =
  | { kind: "saved"; game: GameSummary; askSide: SideQuestion | null }
  | { kind: "duplicate"; game: GameSummary }
  /** 保存しなかった理由。API の `error` の値と同じ */
  | { kind: "error"; reason: "invalid_kif" | "game_limit" };
