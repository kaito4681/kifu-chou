import type { GameMeta, Side, Source, TimeControlKind } from "../shogi/types";

/** 自分の側。他人の対局なら "none"、まだ答えていなければ null（docs/database.md の game.mySide）。 */
export type MySide = Side | "none" | null;

/** 一覧の 1 行に使う対局の情報（KIF の原本は持たない）。 */
export type GameSummary = Omit<GameMeta, "parserVersion"> & {
  id: string;
  mySide: MySide;
  /** 手で選んだ答えか。名前を変えたときの決め直しで上書きしない */
  mySideManual: boolean;
};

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
  stats: GameStats;
};

/** 「どちらがあなたですか？」で選べる答え。 */
export type SideAnswer = Side | "none";

/** 保存したあとに、どちらが自分かを聞くときの情報。 */
export type SideQuestion = {
  /** 「この名前を保存する」を出すか。両方の名前が登録済みなら保存しても意味がないので出さない */
  canRemember: boolean;
};

/** 棋譜を保存した結果。 */
export type SaveOutcome =
  | { kind: "saved"; game: GameSummary; askSide: SideQuestion | null }
  | { kind: "duplicate"; game: GameSummary }
  | { kind: "error"; message: string };

/**
 * 対局の保存先。いまは仮のデータ（src/mock/games.ts）だけを実装している。
 * D1 に移すときは、これを満たすものを作って src/games/store.ts で差し替える。
 */
export interface GameStore {
  /** 新しい順に、cursor の続きから limit 局を返す */
  list(
    userId: string,
    filter: GameFilter,
    page: { cursor: string | null; limit: number },
  ): Promise<GameListPage>;
  get(userId: string, gameId: string): Promise<GameSummary | null>;
  /** 同じ対局（開始日時と指し手のハッシュが同じ）が保存済みなら、それを返す */
  findDuplicate(userId: string, startedAt: number, movesHash: string): Promise<GameSummary | null>;
  insert(userId: string, game: Omit<GameSummary, "id">, kif: string): Promise<GameSummary>;
  setMySide(userId: string, gameId: string, mySide: MySide, manual: boolean): Promise<void>;
  myNames(userId: string): Promise<string[]>;
  addMyName(userId: string, name: string): Promise<void>;
}
