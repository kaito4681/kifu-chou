import type { TimeControlKind } from "./types";

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * `2026/12/27 03:25:34` を unix ミリ秒にする。KIF には時差が書かれないので日本時間として読む。
 * 柿木形式の曜日付き（`2026/12/27(日) 03:25:34`）や秒なしも受け付ける。読めなければ null。
 */
export function parseKifDateTime(raw: string): number | null {
  const m =
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s*\([^)]*\))?\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(
      raw.trim(),
    );
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((v) => Number(v ?? 0));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi, s) - JST_OFFSET_MS;
  // 2 月 30 日のような存在しない日付は Date.UTC が繰り上げてしまうので弾く
  if (new Date(ms + JST_OFFSET_MS).getUTCDate() !== d) return null;
  return ms;
}

/** unix ミリ秒を日本時間の `2026/12/27 03:25:34` にする。 */
export function formatKifDateTime(ms: number): string {
  return new Date(ms + JST_OFFSET_MS)
    .toISOString()
    .replace(/^(\d+)-(\d+)-(\d+)T([\d:]+)\..*$/, "$1/$2/$3 $4");
}

/**
 * `持ち時間` と `秒読み` の値から持ち時間の種類を決める。
 * 将棋ウォーズの 10 分（`10分切れ負け`）、3 分（`3分切れ負け`）、
 * 10 秒（`0分` + `秒読み：10秒`）だけを見分け、それ以外は "other"。
 */
export function timeControlKind(
  timeLimit: string | undefined,
  byoyomi: string | undefined,
): TimeControlKind {
  const base = /^(\d+)分(?:切れ負け)?$/.exec(timeLimit?.trim() ?? "");
  const byo = byoyomi === undefined ? ["", "0"] : /^(\d+)秒$/.exec(byoyomi.trim());
  if (!base || !byo) return "other";
  const key = `${Number(base[1])}+${Number(byo[1])}`;
  if (key === "10+0") return "10m";
  if (key === "3+0") return "3m";
  if (key === "0+10") return "10s";
  return "other";
}
