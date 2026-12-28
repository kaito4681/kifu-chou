/**
 * 解析結果を D1 に入れる形（docs/database.md の game_analysis）。
 * 1 手を `[cp, mate, "読み筋"]` の配列にして、項目名を毎回書かずに済ませる（120 手で 5KB ほど）。
 */
import type { AnalysisPly, AnalysisSettings } from "./types";

type StoredPly = [number | null, number | null, string];

export function encodePlies(plies: readonly AnalysisPly[]): string {
  return JSON.stringify(plies.map((p): StoredPly => [p.cp, p.mate, p.pv.join(" ")]));
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 保存した形を読む。形が崩れた手は、点数のない手として読む（画面を壊さない） */
export function decodePlies(text: string): AnalysisPly[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.map((item: unknown): AnalysisPly => {
    if (!Array.isArray(item)) return { cp: null, mate: null, pv: [] };
    const [cp, mate, pv] = item as unknown[];
    return {
      cp: num(cp),
      mate: num(mate),
      pv: typeof pv === "string" && pv !== "" ? pv.split(" ") : [],
    };
  });
}

export function encodeSettings(settings: AnalysisSettings): string {
  return JSON.stringify({ byoyomiMs: settings.byoyomiMs, nodes: settings.nodes });
}

export function decodeSettings(text: string): AnalysisSettings {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    return { byoyomiMs: num(raw.byoyomiMs), nodes: num(raw.nodes) };
  } catch {
    return { byoyomiMs: null, nodes: null };
  }
}
