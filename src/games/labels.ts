import type { ResultReason, Side, Source, TimeControlKind } from "../shogi/types";
import type { RowOutcome } from "./outcome";

export const TIME_CONTROL_LABEL: Readonly<Record<TimeControlKind, string>> = {
  "10m": "10分",
  "3m": "3分",
  "10s": "10秒",
  other: "その他",
};

export const OUTCOME_LABEL: Readonly<Record<RowOutcome, string>> = {
  win: "勝ち",
  loss: "負け",
  draw: "引き分け",
  unknown: "不明",
  others: "他人の対局",
  unanswered: "未回答",
};

/** 結果の印（1 文字）。色だけに頼らないよう、印にも意味を持たせる */
export const OUTCOME_MARK: Readonly<Record<RowOutcome, string>> = {
  win: "勝",
  loss: "負",
  draw: "分",
  unknown: "？",
  others: "他",
  unanswered: "未",
};

export const SIDE_LABEL: Readonly<Record<Side, string>> = {
  sente: "先手",
  gote: "後手",
};

export const SIDE_MARK: Readonly<Record<Side, string>> = {
  sente: "☗",
  gote: "☖",
};

export const SOURCE_LABEL: Readonly<Record<Source, string>> = {
  shogiwars: "将棋ウォーズ",
  other: "その他",
};

export const REASON_LABEL: Readonly<Record<ResultReason, string>> = {
  resign: "投了",
  timeout: "時間切れ",
  checkmate: "詰み",
  illegal: "反則",
  sennichite: "千日手",
  jishogi: "持将棋",
  entering_king: "入玉",
  abort: "中断",
  disconnect: "接続切れ",
  unknown: "不明",
};

const JST = "Asia/Tokyo";

const dayFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: JST,
  month: "numeric",
  day: "numeric",
  weekday: "short",
});

const yearFormat = new Intl.DateTimeFormat("ja-JP", { timeZone: JST, year: "numeric" });

const timeFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: JST,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: JST,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** 日本時間の YYYY-MM-DD。日ごとにまとめるのに使う。 */
export function jstDateKey(ms: number): string {
  return dateKeyFormat.format(ms);
}

/** 日ごとの見出し（`12月27日(日)`）。今年でなければ年も付ける。 */
export function formatJstDay(ms: number, nowMs: number): string {
  const day = dayFormat.formatToParts(ms);
  const part = (type: string) => day.find((p) => p.type === type)?.value ?? "";
  const label = `${part("month")}月${part("day")}日(${part("weekday")})`;
  const year = yearFormat.format(ms);
  return year === yearFormat.format(nowMs) ? label : `${year}${label}`;
}

/** 日本時間の `21:04`。 */
export function formatJstTime(ms: number): string {
  return timeFormat.format(ms);
}

/** 日本時間の `2026/12/27 21:04`。 */
export function formatJstDateTime(ms: number): string {
  const [y, m, d] = jstDateKey(ms).split("-");
  return `${y}/${m}/${d} ${formatJstTime(ms)}`;
}
