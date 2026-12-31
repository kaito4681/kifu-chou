/**
 * 保存用の対局情報（棋譜そのものは tsshogi の Record で扱う）。
 *
 * D1 にそのまま入れられるよう、素の JSON で表せる値だけにしている
 * （クラス、Date、undefined、Map などは使わない）。
 */

/** 陣営。sente = 先手（駒落ちでは下手）、gote = 後手（駒落ちでは上手）。 */
export type Side = "sente" | "gote";

/** 棋譜の出どころ。`場所：将棋ウォーズ` なら shogiwars。 */
export type Source = "shogiwars" | "other";

/** 持ち時間の種類。将棋ウォーズの 10 分・3 分・10 秒と、それ以外。 */
export type TimeControlKind = "10m" | "3m" | "10s" | "other";

/**
 * 対局のルール。将棋ウォーズの KIF の「初期局面」で見分ける（`スプリント`・`詰めバト`）。
 * 「初期局面」がない・ほかの値なら normal。
 */
export type GameRule = "normal" | "sprint" | "tsume";

/** 手合割。平手と標準的な駒落ち、それ以外の局面（盤面図）は `その他`。 */
export type Handicap =
  | "平手"
  | "香落ち"
  | "右香落ち"
  | "角落ち"
  | "飛車落ち"
  | "飛香落ち"
  | "二枚落ち"
  | "四枚落ち"
  | "六枚落ち"
  | "八枚落ち"
  | "十枚落ち"
  | "その他";

/** 終局の理由。 */
export type ResultReason =
  | "resign"
  | "timeout"
  | "checkmate"
  | "illegal"
  | "sennichite"
  | "jishogi"
  | "entering_king"
  | "abort"
  | "disconnect"
  | "unknown";

/** 勝った側。引き分けは "draw"、分からないときは null。 */
export type Winner = Side | "draw" | null;

/** 1 局分の対局情報。 */
export type GameMeta = {
  /** 読み込んだパーサーの版（PARSER_VERSION）。読み方を変えたら上げて、読み直す対象を見分ける */
  parserVersion: number;
  source: Source;
  /** 開始日時（unix ミリ秒。KIF の時刻は日本時間として読む） */
  startedAt: number;
  /** 終了日時（unix ミリ秒）。なければ null */
  endedAt: number | null;
  timeControl: TimeControlKind;
  rule: GameRule;
  handicap: Handicap;
  senteName: string;
  /** 段級（KIF の値そのまま。例: `3級`、`初段`）。なければ null */
  senteRank: string | null;
  goteName: string;
  goteRank: string | null;
  winner: Winner;
  resultReason: ResultReason;
  /** 指し手の数（終局の行は含まない） */
  moveCount: number;
  /** 指し手の SHA-256（16 進）。同じ対局なら書式によらず同じになる（hash.ts） */
  movesHash: string;
};
