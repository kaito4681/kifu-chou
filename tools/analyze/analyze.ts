/**
 * 1 局を手数ごとにエンジンで読み、先手から見た点数と読み筋にする。
 */
import { Color, Move, type ImmutableRecord } from "tsshogi";
import type { AnalysisInput, AnalysisPly } from "../../src/analysis/types";
import { usiPosition } from "../../src/shogi/usi";
import type { Side } from "../../src/shogi/types";
import type { SearchLimit, SearchResult, UsiEngine } from "./engine";
import { toSentePov } from "./usi";

export type AnalyzeOptions = {
  limit: SearchLimit;
  /** 読み筋として残す手の数 */
  pvLength: number;
  /** 保存するエンジンの名前（例: `YaneuraOu NNUE 9.00git 64AVX2 / Hao`） */
  engineLabel: string;
  /** 1 局面の読みを待つ上限（ミリ秒）。既定は持ち時間の数倍 */
  timeoutMs?: number;
  onProgress?: (done: number, total: number) => void;
};

function moveCount(record: ImmutableRecord): number {
  return record.moves.filter((node) => node.move instanceof Move).length;
}

/** 局面ごとの読みを 1 手分の結果にする。最善手は読み筋の先頭にそろえる */
export function toPly(result: SearchResult, sideToMove: Side, pvLength: number): AnalysisPly {
  const score = result.info?.score ? toSentePov(result.info.score, sideToMove) : null;
  let pv = result.info?.pv ?? [];
  if (result.bestmove === null) pv = [];
  else if (pv[0] !== result.bestmove) pv = [result.bestmove];
  return { cp: score?.cp ?? null, mate: score?.mate ?? null, pv: pv.slice(0, pvLength) };
}

/** 開始局面から最後の局面まで（moveCount + 1 局面）を読む */
export async function analyzeRecord(
  engine: UsiEngine,
  record: ImmutableRecord,
  options: AnalyzeOptions,
): Promise<AnalysisInput> {
  const total = moveCount(record) + 1;
  const timeoutMs =
    options.timeoutMs ??
    (options.limit.byoyomiMs !== null ? options.limit.byoyomiMs * 3 + 10_000 : 60_000);
  const senteFirst = record.initialPosition.color === Color.BLACK;
  engine.send("usinewgame");
  const plies: AnalysisPly[] = [];
  for (let ply = 0; ply < total; ply++) {
    const sideToMove = (ply % 2 === 0) === senteFirst ? "sente" : "gote";
    const result = await engine.search(usiPosition(record, ply), options.limit, timeoutMs);
    plies.push(toPly(result, sideToMove, options.pvLength));
    options.onProgress?.(ply + 1, total);
  }
  return {
    engine: options.engineLabel,
    settings: { byoyomiMs: options.limit.byoyomiMs, nodes: options.limit.nodes },
    plies,
  };
}
