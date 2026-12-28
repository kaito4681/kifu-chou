/**
 * 対局の解析結果の型（docs/analysis.md）。
 * 解析は利用者のパソコンで tools/analyze が行い、アプリは結果を保存して見せるだけ。
 */

/**
 * ある手数の局面の評価。点数はどちらも先手から見た値（先手がよければ正）。
 * - cp: 評価値（centipawn）。詰みが見えたときは null
 * - mate: 詰みまでの手数。正なら先手が詰ます、負なら後手が詰ます。0 は使わない
 * - pv: 読み筋（USI の指し手）。最初の手が最善手。投了などで指し手がなければ空
 */
export type AnalysisPly = {
  cp: number | null;
  mate: number | null;
  pv: string[];
};

/** 1 手あたりの読みの量。どちらかが入る */
export type AnalysisSettings = {
  /** 1 手に使った時間（ミリ秒） */
  byoyomiMs: number | null;
  /** 1 手に読んだ局面の数 */
  nodes: number | null;
};

/** 送る解析結果（PUT /api/games/{id}/analysis の本文）。plies[n] は n 手指したあとの局面 */
export type AnalysisInput = {
  engine: string;
  settings: AnalysisSettings;
  plies: AnalysisPly[];
};

/** 保存した解析結果。 */
export type GameAnalysis = AnalysisInput & {
  /** 保存した日時（unix ミリ秒） */
  createdAt: number;
};
