import type { MySide as StoredMySide } from "../db/schema";
import type { GameMeta, Side, Source, TimeControlKind } from "../shogi/types";

/** 自分の側。他人の対局なら "none"、まだ答えていなければ null（docs/database.md の game.mySide）。 */
export type MySide = StoredMySide | null;

/** 一覧の 1 行に使う対局の情報（KIF の原本は持たない）。 */
export type GameSummary = Omit<GameMeta, "parserVersion"> & {
  id: string;
  mySide: MySide;
  /** 手で選んだ答えか。名前を変えたときの決め直しで上書きしない */
  mySideManual: boolean;
};

/** 詳細ページで使う対局の情報。KIF はブラウザで読む。 */
export type GameDetail = GameSummary & { kif: string };

/** 一覧の絞り込みで選べる、自分から見た結果。 */
export type ResultFilter = "win" | "loss" | "draw" | "unknown";

/** 一覧の絞り込みの条件。null は「すべて」。 */
export type GameFilter = {
  timeControl: TimeControlKind | null;
  result: ResultFilter | null;
  side: Side | null;
  /** 相手の名前の一部 */
  opponent: string | null;
  /** 日本時間の日付（YYYY-MM-DD）。両端を含む */
  from: string | null;
  to: string | null;
  source: Source | null;
};

/** 絞り込みに合う対局の数と勝敗（ページ分けの前の全体）。 */
export type GameStats = {
  total: number;
  win: number;
  loss: number;
  draw: number;
};

export type GameListPage = {
  games: GameSummary[];
  /** 続きを読むときに渡す値。続きがなければ null */
  nextCursor: string | null;
  /** 絞り込みに合う対局の数と勝敗。続きのページ（cursor あり）では数え直さないので null */
  stats: GameStats | null;
};

/** 「どちらがあなたですか？」で選べる答え。 */
export type SideAnswer = Side | "none";

/** どちらが自分かを聞くときの情報。 */
export type SideQuestion = {
  /** 「この名前を保存する」を出すか。両方の名前が登録済みなら保存しても意味がないので出さない */
  canRemember: boolean;
};

/** 棋譜を保存した結果。 */
export type SaveOutcome =
  | { kind: "saved"; game: GameSummary; askSide: SideQuestion | null }
  | { kind: "duplicate"; game: GameSummary }
  | { kind: "error"; reason: "parse" | "limit"; message: string };
