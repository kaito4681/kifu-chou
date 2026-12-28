/**
 * トークンで送る回数の上限（docs/api.md の「送る回数の制限」）。
 * 画面にも出すので、データベースを読み込まないこのファイルに置く（数えるのは rate-limit.ts）。
 */

import { RATE_WINDOW_MINUTES } from "../api/limits";

/** 数える区切りの長さ（分） */
export const UPLOAD_WINDOW_MINUTES = RATE_WINDOW_MINUTES;
/** 1 つの区切りに送れる回数 */
export const UPLOADS_PER_WINDOW = 10;
/** 日本時間の 1 日に送れる回数 */
export const UPLOADS_PER_DAY = 100;

/** 画面に出す上限の説明 */
export const UPLOAD_LIMIT_TEXT = `${UPLOAD_WINDOW_MINUTES} 分に ${UPLOADS_PER_WINDOW} 回、1 日に ${UPLOADS_PER_DAY} 回`;
