import { userTable } from "@auth-schema";
import { sql } from "void/db";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "void/schema-d1";
import type { Handicap, ResultReason, Side, Source, TimeControlKind, Winner } from "../shogi/types";

/** 自分の側。他人の対局なら none。 */
export type MySide = Side | "none";

/** 自分の対局での名前（docs/database.md）。 */
export const playerName = sqliteTable(
  "player_name",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("userId")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Better Auth の表と同じく unix ミリ秒で持ち、TypeScript では Date として扱う
    createdAt: integer("createdAt", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [uniqueIndex("player_name_userId_name_unique").on(table.userId, table.name)],
);

/** 保存した対局。1 局 1 行（docs/database.md）。 */
export const game = sqliteTable(
  "game",
  {
    // URL に出るので、連番ではなく推測できない乱数にする
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("userId")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    source: text("source").$type<Source>().notNull(),
    // GameMeta の値をそのまま入れられるよう、Date ではなく unix ミリ秒の数値で扱う
    startedAt: integer("startedAt").notNull(),
    endedAt: integer("endedAt"),
    timeControl: text("timeControl").$type<TimeControlKind>().notNull(),
    handicap: text("handicap").$type<Handicap>().notNull(),
    senteName: text("senteName").notNull(),
    senteRank: text("senteRank"),
    goteName: text("goteName").notNull(),
    goteRank: text("goteRank"),
    // null はまだ答えていない
    mySide: text("mySide").$type<MySide>(),
    mySideManual: integer("mySideManual", { mode: "boolean" }).notNull().default(false),
    winner: text("winner").$type<NonNullable<Winner>>(),
    resultReason: text("resultReason").$type<ResultReason>().notNull(),
    moveCount: integer("moveCount").notNull(),
    movesHash: text("movesHash").notNull(),
    parserVersion: integer("parserVersion").notNull(),
    createdAt: integer("createdAt", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    // SQLite は行を前から読むので、大きな列を最後に置くと、一覧で前の列だけ読むときに KIF の分を読まずに済む
    kif: text("kif").notNull(),
  },
  (table) => [
    // 重複の判定と、一覧の並び替え（userId で絞って startedAt 順）を兼ねる
    uniqueIndex("game_userId_startedAt_movesHash_unique").on(
      table.userId,
      table.startedAt,
      table.movesHash,
    ),
    // 値が増えない列だけ CHECK で縛る。増えうる列（source・timeControl・handicap・resultReason）は、
    // CHECK を変えるたびに SQLite では表の作り直しになるので縛らない
    // 列名に表名を付けると、drizzle-kit が表を作り直すときの一時的な表（__new_game）で通らなくなるので付けない
    check("game_mySide_check", sql`"mySide" IN ('sente', 'gote', 'none')`),
    check("game_winner_check", sql`"winner" IN ('sente', 'gote', 'draw')`),
  ],
);

/**
 * トークン（iPhone のショートカット）で最後に送った対局。1 人 1 行（docs/shortcut.md の「ホーム画面のアプリ」）。
 * ショートカットはホーム画面のアプリでページを開けないので、アプリを開いたときにここを見て対局へ移る。
 */
export const lastSentGame = sqliteTable("last_sent_game", {
  userId: text("userId")
    .primaryKey()
    .references(() => userTable.id, { onDelete: "cascade" }),
  gameId: text("gameId")
    .notNull()
    .references(() => game.id, { onDelete: "cascade" }),
  // 送った日時（unix ミリ秒）。保存済み（409）で送り直したときも書き換える
  sentAt: integer("sentAt").notNull(),
});

/**
 * API トークン（docs/database.md）。iPhone のショートカットなど、Cookie を使えないところから API を呼ぶのに使う。
 * トークンそのものは持たず、SHA-256 のハッシュだけを持つ。
 */
export const apiToken = sqliteTable(
  "api_token",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("userId")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // トークンの SHA-256（16 進）。認証ではこれで行を探す
    tokenHash: text("tokenHash").notNull().unique(),
    // 許す操作。空白で区切る（例: "games:write"）。知らない権限は読むときに読み飛ばす
    scopes: text("scopes").notNull(),
    createdAt: integer("createdAt", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    // 最後に使った日時。書き込みを減らすため、1 時間に 1 回までしか書き換えない
    lastUsedAt: integer("lastUsedAt", { mode: "timestamp_ms" }),
  },
  (table) => [index("api_token_userId_idx").on(table.userId)],
);

/**
 * 送った回数を数える表の列。1 人 1 行（docs/api.md の「送る回数の制限」）。
 * 数え方は src/api/rate-limit.ts。数えるものごとに表を分け、どれも同じ列にする。
 */
function rateLimitTable(name: string) {
  return sqliteTable(name, {
    userId: text("userId")
      .primaryKey()
      .references(() => userTable.id, { onDelete: "cascade" }),
    // いまの 10 分の区切りの始まり（unix ミリ秒）と、その中で送った回数
    windowStart: integer("windowStart").notNull(),
    windowCount: integer("windowCount").notNull(),
    // 日本時間の今日の始まり（unix ミリ秒）と、今日送った回数
    dayStart: integer("dayStart").notNull(),
    dayCount: integer("dayCount").notNull(),
  });
}

export type RateLimitTable = ReturnType<typeof rateLimitTable>;

/**
 * トークンで送った回数。トークンごとではなくユーザーごとに数えるので、トークンを作り直しても回数は戻らない。
 */
export const apiRateLimit = rateLimitTable("api_rate_limit");

/** 画面（Cookie）から棋譜を保存した回数。トークンで送った回数とは別に数える */
export const webSaveRateLimit = rateLimitTable("web_save_rate_limit");

export type PlayerName = typeof playerName.$inferSelect;
export type NewPlayerName = typeof playerName.$inferInsert;
export type Game = typeof game.$inferSelect;
export type NewGame = typeof game.$inferInsert;
export type ApiToken = typeof apiToken.$inferSelect;
