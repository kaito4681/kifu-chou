import type { MySide as StoredMySide } from "../db/schema";
import type { GameMeta, GameRule, Side, Source, TimeControlKind } from "../shogi/types";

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

/** 「どちらがあなたですか？」で選べる答え。 */
export type SideAnswer = Side | "none";

/** どちらが自分かを聞くときの情報。 */
export type SideQuestion = {
  /** 「この名前を保存する」を出すか。両方の名前が登録済みなら保存しても意味がないので出さない */
  canRemember: boolean;
};

/**
 * KIF を読めなかった理由。API の `reason` の値（docs/api.md）。
 * - too_large: 64KB を超える
 * - unreadable: KIF として読めない（ply があれば、その手目の指し手が読めない）
 * - no_moves: 指し手がない
 * - illegal_move: ply 手目が指せない手
 * - missing_started_at: 開始日時がない
 * - missing_player: 先手か後手の名前がない
 */
export type InvalidKifReason =
  | "too_large"
  | "unreadable"
  | "no_moves"
  | "illegal_move"
  | "missing_started_at"
  | "missing_player";

/** KIF を読めなかったときに返す中身。ply は手数に関わる理由のときだけ付く */
export type InvalidKif = { reason: InvalidKifReason; ply?: number };

/** 棋譜を保存した結果。 */
export type SaveOutcome =
  | { kind: "saved"; game: GameSummary; askSide: SideQuestion | null }
  | { kind: "duplicate"; game: GameSummary }
  | { kind: "invalid_kif"; detail: InvalidKif }
  | { kind: "game_limit" };

/** 一覧の絞り込みで選べる、自分から見た結果。 */
export type ResultFilter = "win" | "loss" | "draw" | "unknown";

/** 一覧の絞り込みの条件。null は「すべて」。 */
export type GameFilter = {
  timeControl: TimeControlKind | null;
  rule: GameRule | null;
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
  /** 続きを読むときに `after` に渡す値。続きがなければ null */
  nextCursor: string | null;
  /** 絞り込みに合う対局の数と勝敗。続きのページ（after あり）では数え直さないので null */
  stats: GameStats | null;
};
