/**
 * USI プロトコルのエンジンの出力（`info …`、`bestmove …`）を読む。
 * 点数はエンジンが返すまま（手番の側から見た値）なので、toSentePov で先手から見た値に直す。
 */
import { USI_MOVE_PATTERN } from "../../src/analysis/schema";
import type { Side } from "../../src/shogi/types";

/** 点数。mate は詰みまでの手数で、正なら手番の側が詰ます。0 は使わない */
export type UsiScore = { cp: number; mate: null } | { cp: null; mate: number };

export type UsiInfo = {
  depth: number | null;
  multipv: number | null;
  score: UsiScore | null;
  /** lowerbound・upperbound が付いた（読みの途中の仮の）点数か */
  bound: "lower" | "upper" | null;
  /** 読み筋。指し手でない語（resign など）の手前まで */
  pv: string[];
};

/** 値を 1 つ取る項目。pv と string は残りをすべて取るので別に扱う */
const SINGLE_VALUE = new Set([
  "depth",
  "seldepth",
  "time",
  "nodes",
  "nps",
  "hashfull",
  "multipv",
  "currmove",
  "currmovenumber",
  "cpuload",
]);

function int(token: string | undefined): number | null {
  if (token === undefined || !/^[+-]?\d+$/.test(token)) return null;
  return Number(token);
}

/**
 * `score mate` の値を読む。`+5`・`5` は手番の側が詰ます、`-5` は詰まされる。
 * 手数の分からない `+`・`-` と `-0`（もう詰んでいる）は 1 手とみなす（0 だと向きが消えるため）。
 */
export function parseMate(token: string | undefined): number | null {
  if (token === undefined) return null;
  const m = /^([+-]?)(\d*)$/.exec(token);
  if (!m || (m[1] === "" && m[2] === "")) return null;
  const n = m[2] === "" ? 1 : Math.max(1, Number(m[2]));
  // 符号のない 0 は「詰ます側が 0 手」で意味をなさないので、詰まされている側として読む
  const losing = m[1] === "-" || (m[1] === "" && Number(m[2]) === 0);
  return losing ? -n : n;
}

/** 読み筋の語のうち、指し手として読める先頭の部分 */
export function pvMoves(tokens: readonly string[]): string[] {
  const moves: string[] = [];
  for (const t of tokens) {
    if (!USI_MOVE_PATTERN.test(t)) break;
    moves.push(t);
  }
  return moves;
}

/** `info …` の行を読む。info でない行は null */
export function parseInfo(line: string): UsiInfo | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "info") return null;
  const info: UsiInfo = { depth: null, multipv: null, score: null, bound: null, pv: [] };
  for (let i = 1; i < tokens.length; i++) {
    const key = tokens[i];
    if (key === "string") break;
    if (key === "pv") {
      info.pv = pvMoves(tokens.slice(i + 1));
      break;
    }
    if (key === "score") {
      const kind = tokens[i + 1];
      const value = tokens[i + 2];
      if (kind === "cp") {
        const cp = int(value);
        if (cp !== null) info.score = { cp, mate: null };
      } else if (kind === "mate") {
        const mate = parseMate(value);
        if (mate !== null) info.score = { cp: null, mate };
      }
      i += 2;
      continue;
    }
    if (key === "lowerbound" || key === "upperbound") {
      info.bound = key === "lowerbound" ? "lower" : "upper";
      continue;
    }
    if (SINGLE_VALUE.has(key)) {
      const n = int(tokens[i + 1]);
      if (key === "depth") info.depth = n;
      if (key === "multipv") info.multipv = n;
      i += 1;
    }
  }
  return info;
}

/** `bestmove …` の行を読む。指し手でなければ（resign・win など）move は null。bestmove でない行は undefined */
export function parseBestmove(line: string): { move: string | null; raw: string } | undefined {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "bestmove" || tokens[1] === undefined) return undefined;
  const raw = tokens[1];
  return { move: USI_MOVE_PATTERN.test(raw) ? raw : null, raw };
}

/** 手番の側から見た点数を、先手から見た点数にする */
export function toSentePov(score: UsiScore, sideToMove: Side): UsiScore {
  if (sideToMove === "sente") return score;
  return score.cp !== null ? { cp: -score.cp || 0, mate: null } : { cp: null, mate: -score.mate };
}
