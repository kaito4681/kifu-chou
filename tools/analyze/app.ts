/**
 * 棋譜帳のアプリ（本番・手元の開発サーバー）との読み書き。
 * 認証は権限 `analysis` の API トークンだけ（`Authorization: Bearer <token>`、KIFU_TOKEN）。
 * トークンで呼ぶと、アプリは Origin を確かめない（Cookie を使わないので CSRF の心配がない）。
 */
import type { AnalysisInput, GameAnalysis } from "../../src/analysis/types";

export class AppError extends Error {
  override name = "AppError";
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
  }
}

export type PendingGame = {
  id: string;
  startedAt: number;
  moveCount: number;
  senteName: string;
  goteName: string;
};

export type RemoteGame = {
  game: {
    id: string;
    kif: string;
    moveCount: number;
    senteName: string;
    goteName: string;
    startedAt: number;
  };
  analysis: GameAnalysis | null;
};

export type AppClient = {
  listPending(limit: number): Promise<PendingGame[]>;
  getGame(id: string): Promise<RemoteGame>;
  putAnalysis(id: string, input: AnalysisInput): Promise<void>;
};

const HINTS: Readonly<Record<number, string>> = {
  401: "トークンが使えません。KIFU_TOKEN を確かめてください",
  403: "このトークンでは使えません。権限 analysis のトークンか確かめてください",
  404: "対局が見つかりません",
};

export function createAppClient({
  url,
  token,
  fetch: fetchImpl = fetch,
}: {
  url: string;
  token: string;
  fetch?: typeof fetch;
}): AppClient {
  const base = new URL(url);
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };

  async function request(method: string, path: string, body?: unknown): Promise<unknown> {
    const res = await fetchImpl(new URL(path, base), {
      method,
      headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    if (res.status === 204) return null;
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // JSON でない応答（ログインページへの転送など）は下でエラーにする
    }
    if (!res.ok) {
      const code =
        json && typeof json === "object" && "error" in json && typeof json.error === "string"
          ? json.error
          : null;
      const hint = HINTS[res.status] ?? "";
      throw new AppError(
        res.status,
        code,
        `${method} ${path} failed: ${res.status}${code ? ` ${code}` : ""}${hint ? `（${hint}）` : ""}`,
      );
    }
    if (json === null)
      throw new AppError(res.status, null, `${method} ${path}: not a JSON response`);
    return json;
  }

  return {
    async listPending(limit) {
      const body = (await request("GET", `/api/analysis/pending?limit=${limit}`)) as {
        games: PendingGame[];
      };
      return body.games;
    },
    async getGame(id) {
      return (await request("GET", `/api/games/${encodeURIComponent(id)}`)) as RemoteGame;
    },
    async putAnalysis(id, input) {
      await request("PUT", `/api/games/${encodeURIComponent(id)}/analysis`, input);
    },
  };
}
