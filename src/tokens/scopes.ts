/**
 * API トークンで呼べる API（docs/api.md の「API トークン」）。
 * トークンで呼べるのはここに書いた API だけ。ほかはすべて 403 insufficient_scope になる。
 * API を足すときは、その権限の配列に `"メソッド パス"` を 1 行足す（パスの `:id` は 1 つの区切りに当たる）。
 */
export const SCOPE_ROUTES = {
  /** 棋譜を送る（iPhone のショートカット） */
  "games:write": ["POST /api/games"],
  /** 手元の解析ツール（tools/analyze）。対局を読み、解析の結果を書く。送る回数は数えない */
  analysis: [
    "GET /api/games",
    "GET /api/games/:id",
    "GET /api/analysis/pending",
    "PUT /api/games/:id/analysis",
  ],
} as const satisfies Record<string, readonly string[]>;

export type ApiScope = keyof typeof SCOPE_ROUTES;

/** 権限の一覧（画面に並べる順） */
export const API_SCOPES = Object.keys(SCOPE_ROUTES) as [ApiScope, ...ApiScope[]];

/** トークンで送る回数を制限する API。回数は rate-limit.ts */
export const RATE_LIMITED_ROUTES: ReadonlySet<string> = new Set(["POST /api/games"]);

export function isApiScope(value: string): value is ApiScope {
  return Object.hasOwn(SCOPE_ROUTES, value);
}

/** 保存した文字列（空白区切り）から、知っている権限だけを取り出す */
export function parseScopes(stored: string): ApiScope[] {
  return API_SCOPES.filter((scope) => stored.split(" ").includes(scope));
}

/** 権限を保存する文字列にする。並びは API_SCOPES の順にそろえ、重なりを除く */
export function formatScopes(scopes: readonly ApiScope[]): string {
  return API_SCOPES.filter((scope) => scopes.includes(scope)).join(" ");
}

function matchesPattern(pattern: string, path: string): boolean {
  const want = pattern.split("/");
  const got = path.split("/");
  if (want.length !== got.length) return false;
  return want.every((part, i) => (part.startsWith(":") ? got[i] !== "" : part === got[i]));
}

/**
 * このメソッドとパスに当たる `"メソッド パス"`。どれにも当たらなければ null。
 * path はルーターと同じ、デコードしたもの（`c.req.path`）を渡す。HEAD は GET と同じに扱う。
 */
export function matchTokenRoute(
  scopes: readonly ApiScope[],
  method: string,
  path: string,
): string | null {
  const m = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
  for (const scope of scopes) {
    for (const route of SCOPE_ROUTES[scope]) {
      const [routeMethod, pattern] = route.split(" ");
      if (routeMethod === m && matchesPattern(pattern, path)) return route;
    }
  }
  return null;
}
