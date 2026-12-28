/**
 * API トークンの読み書き（D1 の `api_token` テーブル）。docs/database.md
 *
 * 一覧・作成・削除は userId で絞る。userId は Cookie でログインしているユーザーのもの（currentUserId(c)）を渡すこと。
 * トークンそのものは保存せず、SHA-256 のハッシュで探す。
 */
import { apiToken } from "@schema";
import { and, asc, db, eq, isNull, lt, ne, or, sql } from "void/db";
import { checkTokenName, MAX_API_TOKENS } from "./name";
import { formatScopes, parseScopes, type ApiScope } from "./scopes";
import { generateToken, hashToken, looksLikeToken } from "./token";

/** 最後に使った日時を書き換える間隔。毎回書くと D1 の書き込みが増えるので、これより古いときだけ書く */
export const LAST_USED_INTERVAL_MS = 60 * 60 * 1000;

/** 画面と API で見せるトークンの情報。トークンそのものは入れない。日時は unix ミリ秒 */
export type ApiTokenSummary = {
  id: string;
  name: string;
  scopes: ApiScope[];
  createdAt: number;
  lastUsedAt: number | null;
};

/** 認証で使う、トークンの持ち主と権限 */
export type ApiTokenAuth = {
  id: string;
  userId: string;
  scopes: ApiScope[];
  lastUsedAt: number | null;
};

export type ApiTokenError = "name_empty" | "name_too_long" | "token_limit";

export type CreateApiTokenResult =
  | { ok: true; token: string; apiToken: ApiTokenSummary }
  | { ok: false; error: ApiTokenError };

const summaryColumns = {
  id: apiToken.id,
  name: apiToken.name,
  scopes: apiToken.scopes,
  createdAt: apiToken.createdAt,
  lastUsedAt: apiToken.lastUsedAt,
};

type SummaryRow = {
  id: string;
  name: string;
  scopes: string;
  createdAt: Date;
  lastUsedAt: Date | null;
};

function toSummary(row: SummaryRow): ApiTokenSummary {
  return {
    id: row.id,
    name: row.name,
    scopes: parseScopes(row.scopes),
    createdAt: row.createdAt.getTime(),
    lastUsedAt: row.lastUsedAt?.getTime() ?? null,
  };
}

/** 作った順に返す */
export async function listApiTokens(userId: string): Promise<ApiTokenSummary[]> {
  const rows = await db
    .select(summaryColumns)
    .from(apiToken)
    .where(eq(apiToken.userId, userId))
    .orderBy(asc(apiToken.createdAt), asc(apiToken.id));
  return rows.map(toSummary);
}

/**
 * トークンを作る。トークンそのものは、この戻り値でしか手に入らない。
 * 同時に作っても上限を超えないよう、数の確認を INSERT の中で行う。
 */
export async function createApiToken(
  userId: string,
  rawName: string,
  scopes: readonly ApiScope[],
): Promise<CreateApiTokenResult> {
  return insertApiToken(userId, rawName, scopes, false);
}

/**
 * 名前と権限が同じ古いトークンを取り消して、新しく作る（ショートカットのページの「トークンを作る」）。
 * 権限も見るのは、マイページで同じ名前を付けた別の権限のトークンを消さないため。
 * 作るのと取り消すのは 1 つの db.batch（D1 ではひとつのトランザクション）で行う。
 * 上限の数には取り消すトークンを数えない。作れなかったときは古いトークンも残す。
 */
export async function replaceApiToken(
  userId: string,
  rawName: string,
  scopes: readonly ApiScope[],
): Promise<CreateApiTokenResult> {
  return insertApiToken(userId, rawName, scopes, true);
}

async function insertApiToken(
  userId: string,
  rawName: string,
  scopes: readonly ApiScope[],
  replace: boolean,
): Promise<CreateApiTokenResult> {
  const check = checkTokenName(rawName);
  if (!check.ok) return check;
  const name = check.name;
  const token = generateToken();
  const id = crypto.randomUUID();
  const now = Date.now();
  const scopeText = formatScopes(scopes);
  // 列の順はテーブルと同じ
  const insert = db
    .insert(apiToken)
    .select(
      sql`SELECT ${id}, ${userId}, ${name}, ${await hashToken(token)}, ${scopeText}, ${now}, NULL
        WHERE (SELECT count(*) FROM ${apiToken} WHERE ${apiToken.userId} = ${userId}${replace ? sql` AND NOT (${apiToken.name} = ${name} AND ${apiToken.scopes} = ${scopeText})` : sql``}) < ${MAX_API_TOKENS}`,
    )
    .returning(summaryColumns);
  let row: SummaryRow | undefined;
  if (replace) {
    // 新しいトークンが入ったときだけ、名前と権限が同じほかのトークンを消す
    const [inserted] = await db.batch([
      insert,
      db
        .delete(apiToken)
        .where(
          and(
            eq(apiToken.userId, userId),
            eq(apiToken.name, name),
            eq(apiToken.scopes, scopeText),
            ne(apiToken.id, id),
            sql`EXISTS (SELECT 1 FROM ${apiToken} WHERE ${apiToken.id} = ${id})`,
          ),
        ),
    ]);
    row = inserted[0];
  } else {
    [row] = await insert;
  }
  if (!row) return { ok: false, error: "token_limit" };
  return { ok: true, token, apiToken: toSummary(row) };
}

/** トークンを消す（取り消す）。なければ false */
export async function deleteApiToken(userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(apiToken)
    .where(and(eq(apiToken.id, id), eq(apiToken.userId, userId)))
    .returning({ id: apiToken.id });
  return deleted.length > 0;
}

/** トークンの持ち主と権限。形が違う・ない・取り消したトークンなら null */
export async function findApiToken(token: string): Promise<ApiTokenAuth | null> {
  if (!looksLikeToken(token)) return null;
  const [row] = await db
    .select({
      id: apiToken.id,
      userId: apiToken.userId,
      scopes: apiToken.scopes,
      lastUsedAt: apiToken.lastUsedAt,
    })
    .from(apiToken)
    .where(eq(apiToken.tokenHash, await hashToken(token)));
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    scopes: parseScopes(row.scopes),
    lastUsedAt: row.lastUsedAt?.getTime() ?? null,
  };
}

/** 最後に使った日時を書き換えるころか */
export function lastUsedIsStale(lastUsedAt: number | null, now: number): boolean {
  return lastUsedAt === null || lastUsedAt <= now - LAST_USED_INTERVAL_MS;
}

/** 最後に使った日時を書き換える。間隔より新しければ書かない（同時に来たリクエストで何度も書かない） */
export async function touchApiToken(id: string, now: number): Promise<void> {
  await db
    .update(apiToken)
    .set({ lastUsedAt: new Date(now) })
    .where(
      and(
        eq(apiToken.id, id),
        or(
          isNull(apiToken.lastUsedAt),
          lt(apiToken.lastUsedAt, new Date(now - LAST_USED_INTERVAL_MS + 1)),
        ),
      ),
    );
}
