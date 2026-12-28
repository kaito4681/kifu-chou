/**
 * API トークンの文字列。`kc_` のあとに 32 バイトの乱数を base64url で並べる（43 文字）。
 * データベースには SHA-256 のハッシュだけを入れ、トークンそのものは作ったときに 1 回だけ返す。
 */

export const TOKEN_PREFIX = "kc_";

const TOKEN_PATTERN = /^kc_[A-Za-z0-9_-]{43}$/;

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function generateToken(): string {
  return TOKEN_PREFIX + base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** トークンの形をしているか。形が違えばデータベースを引かずに断る */
export function looksLikeToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

/** トークンの SHA-256（16 進） */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Authorization ヘッダーの Bearer のトークン。Bearer でなければ null、Bearer だが空なら ""。
 * 空や形の違うトークンは、呼ぶ側で invalid_token にする。
 */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer(?:\s+(.*))?$/i.exec(header.trim());
  if (!match) return null;
  return (match[1] ?? "").trim();
}
