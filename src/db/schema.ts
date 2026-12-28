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
    // 許す操作。空白で区切る（例: "games:write analysis"）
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
 * トークンで送った回数（docs/api.md の「送る回数の制限」）。1 人 1 行。
 * トークンごとではなくユーザーごとに数えるので、トークンを作り直しても回数は戻らない。
 */
export const apiRateLimit = sqliteTable("api_rate_limit", {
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

/**
 * 対局の解析結果（docs/database.md、docs/analysis.md）。1 局 1 行で、解析し直したら置き換える。
 * 解析は利用者のパソコンで動かし、ここには結果だけを入れる（Worker ではエンジンを動かさない）。
 */
export const gameAnalysis = sqliteTable("game_analysis", {
  gameId: text("gameId")
    .primaryKey()
    .references(() => game.id, { onDelete: "cascade" }),
  userId: text("userId")
    .notNull()
    .references(() => userTable.id, { onDelete: "cascade" }),
  // エンジンと評価関数の名前（例: `YaneuraOu NNUE 9.00git 64AVX2 / Hao`）
  engine: text("engine").notNull(),
  // 1 手あたりの読みの量の JSON（`{"byoyomiMs":1000,"nodes":null}`）
  settings: text("settings").notNull(),
  // 手数ごとの結果の JSON。形は src/analysis/codec.ts
  plies: text("plies").notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export type PlayerName = typeof playerName.$inferSelect;
export type NewPlayerName = typeof playerName.$inferInsert;
export type Game = typeof game.$inferSelect;
export type NewGame = typeof game.$inferInsert;
export type ApiToken = typeof apiToken.$inferSelect;
export type GameAnalysisRow = typeof gameAnalysis.$inferSelect;
