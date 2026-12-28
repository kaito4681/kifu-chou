/**
 * 解析結果を画面に出すための計算（評価値のグラフと文字）。点数はすべて先手から見た値。
 */
import type { AnalysisPly } from "./types";

/** グラフで見せる評価値の上限。これを超える点数と詰みは、この値で描く */
export const GRAPH_LIMIT = 3000;

/** グラフに描く値（-GRAPH_LIMIT〜GRAPH_LIMIT）。点数がなければ null */
export function graphValue(ply: AnalysisPly | undefined): number | null {
  if (!ply) return null;
  if (ply.mate !== null) return ply.mate > 0 ? GRAPH_LIMIT : -GRAPH_LIMIT;
  if (ply.cp === null) return null;
  return Math.max(-GRAPH_LIMIT, Math.min(GRAPH_LIMIT, ply.cp));
}

/** 点数の短い書き方（`+123`、`-45`、`先手 7手詰`）。点数がなければ null */
export function formatScore(ply: AnalysisPly | undefined): string | null {
  if (!ply) return null;
  if (ply.mate !== null) return `${ply.mate > 0 ? "先手" : "後手"} ${Math.abs(ply.mate)}手詰`;
  if (ply.cp === null) return null;
  return ply.cp > 0 ? `+${ply.cp}` : String(ply.cp);
}

/** 点数を読み上げ向けに書く（`先手が123点よい`、`互角`）。点数がなければ null */
export function describeScore(ply: AnalysisPly | undefined): string | null {
  if (!ply) return null;
  if (ply.mate !== null) {
    return `${ply.mate > 0 ? "先手" : "後手"}の勝ち（${Math.abs(ply.mate)}手で詰み）`;
  }
  if (ply.cp === null) return null;
  if (ply.cp === 0) return "互角";
  return `${ply.cp > 0 ? "先手" : "後手"}が${Math.abs(ply.cp)}点よい`;
}

/** グラフの代わりに読む要約（一番よかった手数と悪かった手数） */
export function graphSummary(plies: readonly AnalysisPly[]): string {
  let best: { ply: number; value: number } | null = null;
  let worst: { ply: number; value: number } | null = null;
  plies.forEach((p, ply) => {
    const value = graphValue(p);
    if (value === null) return;
    if (!best || value > best.value) best = { ply, value };
    if (!worst || value < worst.value) worst = { ply, value };
  });
  if (!best || !worst) return "評価値のグラフ（点数のある手がありません）";
  const at = (ply: number) => (ply === 0 ? "開始局面" : `${ply}手目`);
  const b: { ply: number; value: number } = best;
  const w: { ply: number; value: number } = worst;
  return `評価値のグラフ（先手から見た値）。先手が最もよいのは${at(b.ply)}の${formatScore(plies[b.ply])}、後手が最もよいのは${at(w.ply)}の${formatScore(plies[w.ply])}`;
}

/** 読みの量の書き方（`1手 1秒`、`1手 100万局面`） */
export function formatSettings(settings: { byoyomiMs: number | null; nodes: number | null }) {
  if (settings.nodes !== null) {
    const n = settings.nodes;
    const text = n >= 10_000 && n % 10_000 === 0 ? `${n / 10_000}万` : n.toLocaleString("ja-JP");
    return `1手 ${text}局面`;
  }
  if (settings.byoyomiMs !== null) return `1手 ${settings.byoyomiMs / 1000}秒`;
  return null;
}
