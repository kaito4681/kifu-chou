/**
 * API で受け付ける大きさと回数の上限（docs/api.md の「本文の大きさの上限」「送る回数の制限」）。
 * 画面にも出すので、データベースを読み込まないこのファイルに置く。
 */

/** 送る回数を数える区切りの長さ（分）。トークンで送る回数と、画面から保存する回数で同じ */
export const RATE_WINDOW_MINUTES = 10;

/** 画面（Cookie）から棋譜を保存できる回数。1 つの区切りの中で */
export const WEB_SAVES_PER_WINDOW = 30;
/** 画面（Cookie）から棋譜を保存できる回数。日本時間の 1 日に */
export const WEB_SAVES_PER_DAY = 300;

/** 画面に出す、画面から保存する回数の上限の説明 */
export const WEB_SAVE_LIMIT_TEXT = `${RATE_WINDOW_MINUTES} 分に ${WEB_SAVES_PER_WINDOW} 回、1 日に ${WEB_SAVES_PER_DAY} 回`;

/**
 * POST /api/games の本文の上限（バイト）。KIF は UTF-8 で 64KB までなので、JSON にして増える分を見ても十分に余裕がある
 */
export const SAVE_GAME_BODY_BYTES = 128 * 1024;
/** ほかの書き込みの本文の上限（バイト）。名前やトークンの名前など、小さい JSON だけを受け付ける */
export const WRITE_BODY_BYTES = 16 * 1024;
