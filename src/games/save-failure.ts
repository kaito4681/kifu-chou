/**
 * 保存の API（POST /api/games）が断ったときの本文を読み、画面の文言にする。
 * API はコード（reason・ply）だけを返し、日本語の文言はここで持つ（docs/api.md）。
 */
import { MAX_KIF_BYTES } from "../shogi/limits";
import type { GameSummary, InvalidKif, InvalidKifReason } from "./types";

/** 帯の形を変えて出す断り。ほかのエラーは null（共通の文言で出す） */
export type SaveFailure =
  | { kind: "invalid-kif"; detail: InvalidKif }
  | { kind: "duplicate"; game: GameSummary };

const REASONS: readonly InvalidKifReason[] = [
  "too_large",
  "unreadable",
  "no_moves",
  "illegal_move",
  "missing_started_at",
  "missing_player",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** エラーの本文を読む。形が違えば null */
export function readSaveFailure(body: unknown): SaveFailure | null {
  if (!isRecord(body)) return null;
  // 本文が大きすぎて API の手前で断った（413）。KIF が大きすぎるのと同じに伝える
  if (body.error === "too_large") return { kind: "invalid-kif", detail: { reason: "too_large" } };
  if (body.error === "invalid_kif") {
    // 知らない理由（API が先に新しい理由を足したとき）は、読めなかったものとして扱う
    const reason = REASONS.find((r) => r === body.reason) ?? "unreadable";
    const ply = typeof body.ply === "number" ? body.ply : undefined;
    return { kind: "invalid-kif", detail: ply === undefined ? { reason } : { reason, ply } };
  }
  if (body.error === "duplicate" && isRecord(body.game) && typeof body.game.id === "string") {
    // 自分の API が返す一覧と同じ形なので、そのまま使う
    return { kind: "duplicate", game: body.game as GameSummary };
  }
  return null;
}

/** KIF を読めなかった理由の文言 */
export function invalidKifMessage({ reason, ply }: InvalidKif): string {
  switch (reason) {
    case "too_large":
      return `棋譜が大きすぎます（${MAX_KIF_BYTES / 1024}KB まで）`;
    case "unreadable":
      return ply === undefined ? "KIF として読めませんでした" : `${ply}手目を読めませんでした`;
    case "no_moves":
      return "指し手がありません";
    case "illegal_move":
      return ply === undefined ? "指せない手があります" : `${ply}手目は指せない手です`;
    case "missing_started_at":
      return "開始日時がありません";
    case "missing_player":
      return "先手または後手の名前がありません";
  }
}

/** 送る前にわかる、大きすぎる KIF か（UTF-8 で MAX_KIF_BYTES を超える）。大きな本文を送らずに済ませる */
export function isTooLargeKif(text: string): boolean {
  // UTF-8 のバイト数は UTF-16 の文字数より少なくならないので、文字数で超えていればバイト数を数えない
  return text.length > MAX_KIF_BYTES || new TextEncoder().encode(text).length > MAX_KIF_BYTES;
}
