import type { Side, Source, TimeControlKind } from "../shogi/types";
import { myOutcome } from "./outcome";
import type { GameFilter, GameSummary, ResultFilter } from "./types";

export const EMPTY_FILTER: GameFilter = {
  timeControl: null,
  result: null,
  side: null,
  opponent: null,
  from: null,
  to: null,
  source: null,
};

const TIME_CONTROLS: readonly TimeControlKind[] = ["10m", "3m", "10s", "other"];
const RESULTS: readonly ResultFilter[] = ["win", "loss", "draw", "unknown"];
const SIDES: readonly Side[] = ["sente", "gote"];
const SOURCES: readonly Source[] = ["shogiwars", "other"];

/** 相手の名前で探すときの長さの上限。長い文字列で毎回全件をなめさせない */
const MAX_OPPONENT_LENGTH = 40;

function oneOf<T extends string>(values: readonly T[], raw: string | undefined): T | null {
  return values.find((v) => v === raw) ?? null;
}

function date(raw: string | undefined): string | null {
  if (raw === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return jstDayStart(raw) === null ? null : raw;
}

/** クエリ文字列（`?tc=3m&result=loss…`）から絞り込みの条件を読む。知らない値は「すべて」として扱う。 */
export function parseFilter(query: Record<string, string | undefined>): GameFilter {
  const opponent = query.opponent?.trim().slice(0, MAX_OPPONENT_LENGTH) ?? "";
  return {
    timeControl: oneOf(TIME_CONTROLS, query.tc),
    result: oneOf(RESULTS, query.result),
    side: oneOf(SIDES, query.side),
    opponent: opponent === "" ? null : opponent,
    from: date(query.from),
    to: date(query.to),
    source: oneOf(SOURCES, query.source),
  };
}

/** parseFilter の逆。「すべて」の項目は書かない。 */
export function filterToQuery(filter: GameFilter): Record<string, string> {
  const query: Record<string, string> = {};
  if (filter.timeControl) query.tc = filter.timeControl;
  if (filter.result) query.result = filter.result;
  if (filter.side) query.side = filter.side;
  if (filter.opponent) query.opponent = filter.opponent;
  if (filter.from) query.from = filter.from;
  if (filter.to) query.to = filter.to;
  if (filter.source) query.source = filter.source;
  return query;
}

/** 付いている条件の数。期間（from と to）は札 1 枚で見せるので、1 件として数える */
export function activeFilterCount(filter: GameFilter): number {
  const { from, to, ...rest } = filter;
  const period = from !== null || to !== null ? 1 : 0;
  return Object.values(rest).filter((v) => v !== null).length + period;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** 日本時間の YYYY-MM-DD の 0 時を unix ミリ秒で返す。存在しない日付なら null。 */
export function jstDayStart(day: string): number | null {
  const [y, m, d] = day.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  // Date.UTC は範囲外の月や日を繰り上げるので、組み立て直した日付が元と同じかで確かめる
  const date = new Date(ms);
  if (Number.isNaN(ms) || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return ms - JST_OFFSET_MS;
}

/** 大文字を小文字にする。SQLite の lower と同じく ASCII だけ */
function asciiLower(text: string): string {
  return text.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/**
 * 対局が条件に合うか。D1 では query.ts が同じ条件を SQL で書くので、これは条件の意味を決める見本。
 * query.test.ts で両方の結果が一致することを確かめている。
 */
export function matchesFilter(game: GameSummary, filter: GameFilter): boolean {
  if (filter.timeControl && game.timeControl !== filter.timeControl) return false;
  if (filter.source && game.source !== filter.source) return false;
  // 自分の側が決まっていない対局は、自分から見た結果や手番では選べない
  if (filter.side && game.mySide !== filter.side) return false;
  if (filter.result && myOutcome(game) !== filter.result) return false;
  if (filter.opponent) {
    const needle = asciiLower(filter.opponent);
    const names =
      game.mySide === "sente"
        ? [game.goteName]
        : game.mySide === "gote"
          ? [game.senteName]
          : [game.senteName, game.goteName];
    if (!names.some((name) => asciiLower(name).includes(needle))) return false;
  }
  if (filter.from) {
    const start = jstDayStart(filter.from);
    if (start !== null && game.startedAt < start) return false;
  }
  if (filter.to) {
    const start = jstDayStart(filter.to);
    if (start !== null && game.startedAt >= start + DAY_MS) return false;
  }
  return true;
}

/**
 * 続きを読む位置。新しい順（開始日時、同じなら ID の降順）で、最後に見せた対局を指す。
 * D1 では (startedAt, id) の範囲で読む（query.ts の cursorCondition）。
 */
export function encodeCursor(game: Pick<GameSummary, "startedAt" | "id">): string {
  return `${game.startedAt}_${game.id}`;
}

export function decodeCursor(
  raw: string | undefined | null,
): { startedAt: number; id: string } | null {
  const m = /^(\d{1,15})_([\w-]{1,64})$/.exec(raw ?? "");
  return m ? { startedAt: Number(m[1]), id: m[2] } : null;
}

/** 新しい順の比較。a が先なら負。 */
export function newestFirst(
  a: Pick<GameSummary, "startedAt" | "id">,
  b: Pick<GameSummary, "startedAt" | "id">,
): number {
  if (a.startedAt !== b.startedAt) return b.startedAt - a.startedAt;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}
