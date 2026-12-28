/**
 * `/api/*` への書き込みの上限（docs/api.md の「本文の大きさの上限」と「送る回数の制限」）。
 * 誰でも Google でログインできるので、大きすぎる本文や、続けざまの保存を API の手前で断る。
 */
import { webSaveRateLimit } from "@schema";
import type { Context, Next } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { CloudEnv } from "void";
import { isApiPath, isBetterAuthPath } from "../auth/access";
import { apiError } from "./errors";
import {
  SAVE_GAME_BODY_BYTES,
  WEB_SAVES_PER_DAY,
  WEB_SAVES_PER_WINDOW,
  WRITE_BODY_BYTES,
} from "./limits";
import { consumeRateLimit, type RateLimitResult } from "./rate-limit";

const WRITE_METHODS: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * このリクエストの本文の上限（バイト）。上限を設けないなら null。
 * `/api/auth/*` は Better Auth が受け持つので見ない。path はルーターと同じ、デコードしたもの（`c.req.path`）を渡す。
 */
export function bodyLimitFor(method: string, path: string): number | null {
  const m = method.toUpperCase();
  if (!WRITE_METHODS.has(m) || !isApiPath(path) || isBetterAuthPath(path)) return null;
  return m === "POST" && path === "/api/games" ? SAVE_GAME_BODY_BYTES : WRITE_BODY_BYTES;
}

/** 画面（Cookie）から 1 回保存したと数える。上限に当たっていれば数えずに、何秒後に保存できるかを返す */
export function consumeWebSave(userId: string, now: number): Promise<RateLimitResult> {
  return consumeRateLimit(
    webSaveRateLimit,
    { perWindow: WEB_SAVES_PER_WINDOW, perDay: WEB_SAVES_PER_DAY },
    userId,
    now,
  );
}

/** Cookie で呼んだ POST /api/games（画面からの保存）か */
function isWebSave(c: Context<CloudEnv>): boolean {
  return c.req.method === "POST" && c.req.path === "/api/games" && !c.get("tokenRequest");
}

/**
 * Cookie で呼んだ POST /api/games の回数を数え、上限なら 429 の答えを返す。数えて通すなら null。
 * トークンで呼んだときは、01.shared.ts がトークンの回数として数え終えている。
 */

async function limitWebSaves(c: Context<CloudEnv>): Promise<Response | null> {
  if (!isWebSave(c)) return null;
  const user = c.get("shared").auth.user;
  if (!user) return null;
  const limit = await consumeWebSave(user.id, Date.now());
  if (limit.ok) return null;
  const res = apiError(c, 429, "rate_limited");
  res.headers.set("Retry-After", String(limit.retryAfterSeconds));
  return res;
}

/**
 * 書き込みの本文が上限を超えていれば、読まずに 413 `too_large` で断る。
 * Content-Length があればそれだけで決め、ない（chunked）ときは上限まで読んだところで断る。
 * 本文が上限に収まれば、Cookie で保存する回数を数える（大きすぎて断った分は数えない）。
 */
export async function limitWrites(c: Context<CloudEnv>, next: Next): Promise<Response | void> {
  const maxSize = bodyLimitFor(c.req.method, c.req.path);
  if (maxSize === null) return next();
  const limitBody = bodyLimit({ maxSize, onError: (c) => apiError(c, 413, "too_large") });
  return limitBody(c, async () => {
    // Content-Length がない（chunked）ときは、bodyLimit は読んでいる途中で上限を知る。
    // 数える前に本文を読み切り、大きすぎて 413 になる分を数えないようにする（読んだ本文は Hono が覚えていて、あとの json() が使う）
    if (isWebSave(c) && c.req.header("content-length") === undefined) await c.req.arrayBuffer();
    const rejected = await limitWebSaves(c);
    if (rejected) {
      c.res = rejected;
      return;
    }
    await next();
  });
}
