// ログイン後に戻るページ（`?next=`）は、外部サイトへ飛ばされないよう同じサイト内のパスだけを受け付ける。

const MAX_LENGTH = 2048;
const BASE = "http://kifu-chou.invalid";

export function sanitizeNextPath(next: string | null | undefined): string | null {
  if (typeof next !== "string" || next.length === 0 || next.length > MAX_LENGTH) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  // バックスラッシュはブラウザが `/` とみなすことがあり、制御文字は URL パーサーが取り除くことがある
  // oxlint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return null;

  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  // `/.//evil.example` などはパースすると `//evil.example` になり、プロトコル相対 URL として扱われる
  if (url.pathname.startsWith("//")) return null;
  if (url.pathname === "/" || url.pathname === "/api" || url.pathname.startsWith("/api/")) {
    return null;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function loginPageUrl(next: string | null | undefined): string {
  const safe = sanitizeNextPath(next);
  return safe ? `/?next=${encodeURIComponent(safe)}` : "/";
}
