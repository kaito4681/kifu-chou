/**
 * API のエラーを、画面に出す日本語の文言にする。API は短い英語のコード（`{ error }`）だけを返すので、
 * 文言はここと各画面で持つ（docs/api.md）。
 */

/**
 * `void/client` の fetch が投げる FetchError か。void/client はブラウザと Worker の中でしか読み込めない
 * （テストでは読めない）ので、クラスではなく名前で見分ける。
 */
function asFetchError(e: unknown): { status?: number; data?: unknown } | null {
  if (!(e instanceof Error) || e.name !== "FetchError") return null;
  const status = "status" in e && typeof e.status === "number" ? e.status : undefined;
  return { status, data: "data" in e ? e.data : undefined };
}

/** どの API でも返りうるエラーの文言 */
const COMMON_MESSAGES: Readonly<Record<string, string>> = {
  unauthorized: "ログインが切れました。ページを読み込み直して、もう一度ログインしてください。",
  forbidden_origin:
    "このページからの操作として受け付けられませんでした。ページを読み込み直してください。",
  invalid_request:
    "送った内容を読めませんでした。ページを読み込み直してから、もう一度試してください。",
  too_large: "送った内容が大きすぎます。",
  rate_limited: "続けて送りすぎました。しばらく待ってから、もう一度試してください。",
};

const NETWORK_MESSAGE = "通信できませんでした。つながるところで、もう一度試してください。";

/** レスポンスの本文から、エラーのコードを取り出す */
export function errorCodeOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("error" in body)) return null;
  return typeof body.error === "string" ? body.error : null;
}

/** API の呼び出しで投げられたエラーの本文。API の返したエラーでなければ null */
export function apiErrorBody(e: unknown): unknown {
  return asFetchError(e)?.data ?? null;
}

/** API の呼び出しで投げられたエラーのコード。API の返したエラーでなければ null */
export function apiErrorCode(e: unknown): string | null {
  const failure = asFetchError(e);
  return failure ? errorCodeOf(failure.data) : null;
}

/**
 * 投げられたエラーの文言。messages（その画面の文言）、共通の文言の順に探し、なければ fallback。
 * 返事が来なかった（通信できなかった）ときは、そう伝える。
 */
export function apiErrorMessage(
  e: unknown,
  messages: Readonly<Record<string, string>>,
  fallback: string,
): string {
  const code = apiErrorCode(e);
  if (code !== null) return messages[code] ?? COMMON_MESSAGES[code] ?? fallback;
  const failure = asFetchError(e);
  if (failure && failure.status === undefined) return NETWORK_MESSAGE;
  return fallback;
}
