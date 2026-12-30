/**
 * ホーム画面のアプリを開いたときに、ショートカットで送ったばかりの対局へ移るかを決める（docs/shortcut.md の「ホーム画面のアプリ」）。
 * 同じ送信では 1 回だけ移る。見た送信は localStorage に覚える。
 */

/** 移った送信（`<gameId>:<sentAt>`）を覚えておく localStorage のキー */
export const LAST_SENT_SEEN_KEY = "kifu-chou:last-sent-seen";

export interface LastSentGame {
  gameId: string;
  sentAt: number;
}

export interface LastSentJump {
  /** 移る先のパス。すでにそのページにいれば null（覚えるだけ） */
  path: string | null;
  /** localStorage に覚える値 */
  seen: string;
}

/** 移る先と覚える値。移らない（送っていない・もう移った）なら null */
export function lastSentJump(
  lastSent: LastSentGame | null,
  seen: string | null,
  currentPath: string,
): LastSentJump | null {
  if (!lastSent) return null;
  const key = `${lastSent.gameId}:${lastSent.sentAt}`;
  if (seen === key) return null;
  const path = `/games/${encodeURIComponent(lastSent.gameId)}`;
  return { path: currentPath === path ? null : path, seen: key };
}

/** ホーム画面に追加したアプリとして開いているか（Safari や Chrome のタブの中ではない） */
export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") return false;
  // iOS の Safari は navigator.standalone、それ以外は display-mode
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}
