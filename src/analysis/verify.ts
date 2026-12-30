/**
 * 悪手・疑問手の確かめ。
 *
 * 全体の解析を短く（1 局面 200 ミリ秒など）読むと、点数が局面ごとに大きく揺れ、悪手でない手に印が付きやすい。
 * そこで、全体の解析で印の候補になった手は、指す前と後の局面を長く（1000 ミリ秒以上）読み直し、
 * 読み直した点数でも印が付く手だけを見せる（全体の解析を 1000 ミリ秒以上で読んだら、その結果を長く読んだ結果として使う）。
 *
 * - 長く読んだ結果（deep）があれば、その局面は全体の解析の結果より優先する（グラフも印も同じ値を使う）
 * - 印を見せるのは、指す前と後の局面をどちらも長く読んだ手だけ
 */
import type { Side } from "../shogi/types";
import type { PositionEval } from "./runner";
import { classifyMoves, type MoveMark } from "./score";

type Evals = readonly (PositionEval | null | undefined)[];

/** 局面ごとに、長く読んだ結果があればそれを、なければ全体の解析の結果を使う */
export function mergeEvals(pass: Evals, deep: Evals): (PositionEval | null)[] {
  const n = Math.max(pass.length, deep.length);
  return Array.from({ length: n }, (_, i) => deep[i] ?? pass[i] ?? null);
}

export type MarkInput = {
  /** 全体の解析の結果 */
  pass: Evals;
  /** 長く読んだ結果（今の局面の解析・確かめ） */
  deep: Evals;
  /** sides[n] は n 手指したあとの局面の手番 */
  sides: readonly Side[];
  /** moves[n] は n 手目の指し手（USI。moves[0] は使わない） */
  moves: readonly (string | null | undefined)[];
};

/** 確かめる前の印（全体の解析と長く読んだ結果を合わせた値で付けた印） */
export function candidateMarks({ pass, deep, sides, moves }: MarkInput): (MoveMark | null)[] {
  const merged = mergeEvals(pass, deep);
  return classifyMoves(
    merged.map((e) => e?.score ?? null),
    sides,
    { moves, bests: merged.map((e) => e?.pv[0] ?? null) },
  );
}

/**
 * 確かめるのに長く読む局面。候補の手の、指す前と後の局面のうち、まだ長く読んでいないもの（手数の小さい順）。
 * needed は候補の手を確かめるのに要る局面の全部（読み終えたものも含む。進み具合の表示用）。
 */
export function verificationPlan(input: MarkInput): { needed: number[]; pending: number[] } {
  const needed = new Set<number>();
  candidateMarks(input).forEach((mark, n) => {
    if (!mark) return;
    needed.add(n - 1);
    needed.add(n);
  });
  const sorted = [...needed].sort((a, b) => a - b);
  return { needed: sorted, pending: sorted.filter((ply) => !input.deep[ply]) };
}

/** 見せる印。指す前と後の局面をどちらも長く読んだ手の印だけを残す */
export function confirmedMarks(input: MarkInput): (MoveMark | null)[] {
  return candidateMarks(input).map((mark, n) =>
    mark && input.deep[n - 1] && input.deep[n] ? mark : null,
  );
}
