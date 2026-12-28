/**
 * USI プロトコルのエンジンの出力（`info …`、`bestmove …`）を読む。
 * 点数はエンジンが返すまま（手番の側から見た値）。先手から見た値には score.ts の toSentePov で直す。
 */
import type { Score } from "./score";

/** USI の指し手（`7g7f`、`8h2b+`、`P*5e`） */
export const USI_MOVE_PATTERN = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/;

export type UsiInfo = {
  depth: number | null;
  multipv: number | null;
  nodes: number | null;
  score: Score | null;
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

/** `info …` の行を読む。info でない行と `info string …` は null */
export function parseInfo(line: string): UsiInfo | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "info" || tokens[1] === "string") return null;
  const info: UsiInfo = {
    depth: null,
    multipv: null,
    nodes: null,
    score: null,
    bound: null,
    pv: [],
  };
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
      if (key === "nodes") info.nodes = n;
      i += 1;
    }
  }
  return info;
}

/**
 * `bestmove …` の行を読む。bestmove でない行は undefined。
 * 指し手でなければ（resign・win）move は null で、raw にその語が入る。
 */
export function parseBestmove(line: string): { move: string | null; raw: string } | undefined {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "bestmove" || tokens[1] === undefined) return undefined;
  const raw = tokens[1];
  return { move: USI_MOVE_PATTERN.test(raw) ? raw : null, raw };
}

/** 1 回の探索の結果（点数は手番の側から見た値）。 */
export type SearchResult = {
  score: Score | null;
  /** 読み筋。最初の手が最善手 */
  pv: string[];
  depth: number | null;
  nodes: number | null;
  /** bestmove の語（`7g7f`、`resign`、`win`） */
  bestmove: string;
};

/**
 * 探索中の出力を順に受け取り、最後の読み（multipv 1）を覚えておく。
 * 時間で打ち切った最後の行は lowerbound・upperbound の付いた仮の点数のことが多いが、
 * 1 つ前の深さより深く読んだ値なので、そのまま使う（将棋所・ShogiGUI と同じ）。
 */
export class SearchCollector {
  private latest: UsiInfo | null = null;

  /** info を読んだら、その時点の読みを返す（点数や読み筋が無い行は null） */
  feed(line: string): UsiInfo | null {
    const info = parseInfo(line);
    if (!info || (info.multipv !== null && info.multipv !== 1)) return null;
    if (info.score === null && info.pv.length === 0) return null;
    this.latest = {
      ...info,
      // 点数だけ・読み筋だけの行は、前の行の残りを引き継ぐ
      score: info.score ?? this.latest?.score ?? null,
      pv: info.pv.length > 0 ? info.pv : (this.latest?.pv ?? []),
    };
    return this.latest;
  }

  /** bestmove の行なら、探索の結果を返す */
  finish(line: string): SearchResult | null {
    const best = parseBestmove(line);
    if (!best) return null;
    const info = this.latest;
    let pv = info?.pv ?? [];
    if (best.move !== null && pv[0] !== best.move) pv = [best.move];
    if (best.move === null) pv = [];
    let score = info?.score ?? null;
    // 指せる手が無い（詰んでいる）・宣言勝ち の局面は、点数が出ないことがある
    if (score === null && best.raw === "resign") score = { cp: null, mate: -1 };
    if (score === null && best.raw === "win") score = { cp: null, mate: 1 };
    return {
      score,
      pv,
      depth: info?.depth ?? null,
      nodes: info?.nodes ?? null,
      bestmove: best.raw,
    };
  }
}
