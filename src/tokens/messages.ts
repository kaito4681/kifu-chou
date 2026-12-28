/**
 * トークンで呼んだときにレスポンスへ足す、短い日本語の `message`（docs/api.md）。
 * iPhone のショートカットは、これをそのまま通知に出す。画面（Cookie）から呼んだときは足さない。
 */

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  duplicate: "保存済みです",
  invalid_kif: "棋譜を読めませんでした",
  game_limit: "保存できる対局の数の上限です",
  rate_limited: "送る回数の上限です。しばらくしてから送ってください",
  too_large: "棋譜が大きすぎます（64KB まで）",
  invalid_token: "トークンが使えません。棋譜帳の『ショートカットで送る』で登録し直してください",
  insufficient_scope: "このトークンでは使えない操作です",
  invalid_request: "送った内容を読めませんでした",
  not_found: "見つかりません",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 本文の対局（保存した・保存済みの対局）の対局者。なければ空 */
function players(body: Record<string, unknown>): string {
  const game = isRecord(body.game) ? body.game : null;
  if (!game || typeof game.senteName !== "string" || typeof game.goteName !== "string") return "";
  return `（${game.senteName} 対 ${game.goteName}）`;
}

/** レスポンスの本文に足す message。足すものがなければ null */
export function tokenResponseMessage(
  route: string | null,
  status: number,
  body: unknown,
): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.error === "string") {
    const message = ERROR_MESSAGES[body.error];
    if (message === undefined) return null;
    return body.error === "duplicate" ? `${message}${players(body)}` : message;
  }
  if (route === "POST /api/games" && status === 201) {
    // どちらが自分か決まらなかったら、対局のページで答えてもらう
    const ask = body.askSide ? "。どちらが自分か登録してください" : "";
    return `保存しました${players(body)}${ask}`;
  }
  return null;
}

/**
 * レスポンスの本文に足す、対局のページ（/games/<id>）の URL。ショートカットは、これを開くボタンを出す。
 * 保存した（201）・保存済み（409）の POST /api/games だけ。足すものがなければ null
 */
export function tokenResponseGameUrl(
  route: string | null,
  status: number,
  body: unknown,
  requestUrl: string,
): string | null {
  if (route !== "POST /api/games" || !isRecord(body)) return null;
  let id: unknown = null;
  if (status === 201 && isRecord(body.game)) id = body.game.id;
  if (status === 409 && body.error === "duplicate") id = body.gameId;
  if (typeof id !== "string" || id === "") return null;
  return new URL(`/games/${encodeURIComponent(id)}`, requestUrl).toString();
}
