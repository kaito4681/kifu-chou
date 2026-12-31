import { playerName } from "@schema";
import { db, sql } from "void/db";
import { describe, expect, it, vi } from "vitest";
import { FORMAT_A_KIF, FORMAT_B_KIF, makeKif, TSUME_BATTLE_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { MAX_PLAYER_NAMES } from "../players/name";
import { addPlayerName, myNames } from "../players/store";
import { MAX_KIF_BYTES } from "../shogi/kif";
import { answerSide, invalidKif, saveGameBody, saveKif } from "./save";
import { getGameDetail, getGameSummary, MAX_GAMES_PER_USER } from "./store";

// FORMAT_A_KIF は 先手：ひよこ名人、後手：こねこ師範
const USER = "user-1";
const OTHER = "user-2";

describe("saveKif", () => {
  const t = useTestDb([USER, OTHER]);

  async function addNames(userId: string, names: string[]) {
    await t.run(() => db.insert(playerName).values(names.map((name) => ({ userId, name }))));
  }

  it("saves a game and decides my side from a registered name", async () => {
    await addNames(USER, ["こねこ師範"]);
    const outcome = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    expect(outcome.kind).toBe("saved");
    if (outcome.kind !== "saved") return;
    expect(outcome.askSide).toBeNull();
    expect(outcome.game.mySide).toBe("gote");
    expect(outcome.game).not.toHaveProperty("kif");
    expect((await t.run(() => getGameSummary(USER, outcome.game.id)))?.senteName).toBe(
      "ひよこ名人",
    );
  });

  it("reports a game that is already saved", async () => {
    const first = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    const second = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    expect(second.kind).toBe("duplicate");
    if (first.kind === "saved" && second.kind === "duplicate") {
      expect(second.game.id).toBe(first.game.id);
    }
  });

  it("reports one save and one duplicate when the same game is saved twice at once", async () => {
    const outcomes = await Promise.all([
      t.run(() => saveKif(USER, FORMAT_A_KIF)),
      t.run(() => saveKif(USER, FORMAT_A_KIF)),
    ]);
    expect(outcomes.map((o) => o.kind).sort()).toEqual(["duplicate", "saved"]);
  });

  it("saves a dateless game with the save time as its start", async () => {
    await addNames(USER, ["ひよこ名人"]);
    const before = Date.now();
    const outcome = await t.run(() => saveKif(USER, TSUME_BATTLE_KIF));
    if (outcome.kind !== "saved") throw new Error(outcome.kind);
    expect(outcome.game).toMatchObject({
      source: "shogiwars",
      endedAt: null,
      rule: "tsume",
      handicap: "その他",
      senteName: "ひよこ名人",
      senteRank: "7級",
      goteName: "なし",
      goteRank: null,
      winner: "sente",
      resultReason: "resign",
      moveCount: 3,
      mySide: "sente",
      mySideManual: false,
    });
    expect(outcome.game.startedAt).toBeGreaterThanOrEqual(before);
    const detail = await t.run(() => getGameDetail(USER, outcome.game.id));
    expect(detail?.kif).toBe(TSUME_BATTLE_KIF);
  });

  it("reports a dateless game that is already saved", async () => {
    const first = await t.run(() => saveKif(USER, TSUME_BATTLE_KIF));
    const second = await t.run(() => saveKif(USER, TSUME_BATTLE_KIF));
    expect(first.kind).toBe("saved");
    expect(second.kind).toBe("duplicate");
    if (first.kind === "saved" && second.kind === "duplicate") {
      expect(second.game.id).toBe(first.game.id);
    }
  });

  it("reports one save and one duplicate when the same dateless game is saved twice at once", async () => {
    // 2 回の Date.now() が同じミリ秒だと開始日時が同じになり、UNIQUE 制約だけで片方が弾かれてしまう。
    // 開始日時が必ず違うときに確かめるため、呼ぶたびに 1 ミリ秒ずつ進める
    let now = Date.now();
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now++);
    try {
      const outcomes = await Promise.all([
        t.run(() => saveKif(USER, TSUME_BATTLE_KIF)),
        t.run(() => saveKif(USER, TSUME_BATTLE_KIF)),
      ]);
      expect(outcomes.map((o) => o.kind).sort()).toEqual(["duplicate", "saved"]);
    } finally {
      spy.mockRestore();
    }
  });

  it("lets another user save the same game separately", async () => {
    const mine = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    const theirs = await t.run(() => saveKif(OTHER, FORMAT_A_KIF));
    expect(theirs.kind).toBe("saved");
    if (mine.kind === "saved" && theirs.kind === "saved") {
      expect(theirs.game.id).not.toBe(mine.game.id);
    }
  });

  it("rejects a broken record", async () => {
    const outcome = await t.run(() => saveKif(USER, "これは棋譜ではない"));
    expect(outcome).toEqual({ kind: "invalid_kif", detail: { reason: "unreadable" } });
  });

  it("rejects a record over the size limit", async () => {
    const outcome = await t.run(() => saveKif(USER, makeKif({ moves: 3000, terminal: "投了" })));
    expect(outcome).toEqual({ kind: "invalid_kif", detail: { reason: "too_large" } });
  });

  it("rejects a huge record as too large without parsing it", async () => {
    const outcome = await t.run(() => saveKif(USER, "a".repeat(1024 * 1024)));
    expect(outcome).toEqual({ kind: "invalid_kif", detail: { reason: "too_large" } });
  });

  it("saves with no side and asks when no name matches", async () => {
    await addNames(USER, ["someone"]);
    const outcome = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    expect(outcome.kind === "saved" && outcome.game.mySide).toBeNull();
    expect(outcome.kind === "saved" && outcome.askSide).toEqual({ canRemember: true });
  });

  it("does not offer to remember names when both are already registered", async () => {
    await addNames(USER, ["ひよこ名人", "こねこ師範"]);
    const outcome = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    expect(outcome.kind === "saved" && outcome.askSide).toEqual({ canRemember: false });
  });

  it("does not use another user's names", async () => {
    await addNames(OTHER, ["ひよこ名人"]);
    const outcome = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    expect(outcome.kind === "saved" && outcome.game.mySide).toBeNull();
  });

  it("stops saving at the per-user limit but still reports saved games", async () => {
    const saved = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    // 上限まで行を足す。中身は使わないので最小限の値で埋める
    await t.run(async () => {
      await db.run(sql`
          WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MAX_GAMES_PER_USER - 1})
          INSERT INTO game (id, userId, source, startedAt, timeControl, handicap, senteName, goteName,
            resultReason, moveCount, movesHash, parserVersion, createdAt, kif)
          SELECT 'filler-' || i, ${USER}, 'other', i, 'other', '平手', 'a', 'b', 'unknown', 0, 'h', 1, 0, ''
          FROM n`);
    });
    expect(await t.run(() => saveKif(USER, FORMAT_B_KIF))).toEqual({ kind: "game_limit" });
    const again = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    expect(again.kind).toBe("duplicate");
    expect(saved.kind).toBe("saved");
    expect(await t.run(() => saveKif(OTHER, FORMAT_B_KIF))).toMatchObject({ kind: "saved" });
  }, 30_000);
});

describe("invalidKif", () => {
  it("maps parser errors to API reasons without the Japanese message", () => {
    expect(invalidKif({ code: "too_large", message: "x" })).toEqual({ reason: "too_large" });
    expect(invalidKif({ code: "invalid_kif", message: "x" })).toEqual({ reason: "unreadable" });
    expect(invalidKif({ code: "missing_player", message: "x" })).toEqual({
      reason: "missing_player",
    });
  });

  it("keeps the ply when the parser reports one", () => {
    expect(invalidKif({ code: "illegal_move", message: "x", ply: 12 })).toEqual({
      reason: "illegal_move",
      ply: 12,
    });
    expect(invalidKif({ code: "invalid_kif", message: "x", ply: 6 })).toEqual({
      reason: "unreadable",
      ply: 6,
    });
  });
});

describe("answerSide", () => {
  const t = useTestDb([USER, OTHER]);

  async function savedUnanswered(names: string[], kif = FORMAT_A_KIF) {
    for (const name of names) await t.run(() => addPlayerName(USER, name));
    const outcome = await t.run(() => saveKif(USER, kif));
    if (outcome.kind !== "saved") throw new Error("expected saved");
    return outcome.game.id;
  }

  const answer = (input: Parameters<typeof answerSide>[1], userId = USER) =>
    t.run(() => answerSide(userId, input));
  const get = (id: string) => t.run(() => getGameSummary(USER, id));

  it("remembers the chosen name and keeps the answer automatic", async () => {
    const id = await savedUnanswered([]);
    expect(await answer({ gameId: id, answer: "gote", remember: true })).toBe(true);
    expect(await t.run(() => myNames(USER))).toEqual(["こねこ師範"]);
    expect(await get(id)).toMatchObject({ mySide: "gote", mySideManual: false });
  });

  it("decides other unanswered games when it remembers a name", async () => {
    const other = await savedUnanswered([], FORMAT_B_KIF);
    const id = await savedUnanswered([]);
    await answer({ gameId: id, answer: "sente", remember: true });
    // FORMAT_B_KIF も先手が ひよこ名人
    expect(await get(other)).toMatchObject({ mySide: "sente", mySideManual: false });
  });

  it("treats a one-off answer as manual", async () => {
    const id = await savedUnanswered([]);
    await answer({ gameId: id, answer: "sente", remember: false });
    expect(await t.run(() => myNames(USER))).toEqual([]);
    expect(await get(id)).toMatchObject({ mySide: "sente", mySideManual: true });
  });

  it("turns an earlier one-off answer into a name-based one when it remembers the name", async () => {
    const id = await savedUnanswered([]);
    await answer({ gameId: id, answer: "sente", remember: false });
    await answer({ gameId: id, answer: "sente", remember: true });
    expect(await t.run(() => myNames(USER))).toEqual(["ひよこ名人"]);
    expect(await get(id)).toMatchObject({ mySide: "sente", mySideManual: false });
  });

  it("re-answers someone else's game with a remembered name", async () => {
    const id = await savedUnanswered([]);
    await answer({ gameId: id, answer: "none", remember: false });
    await answer({ gameId: id, answer: "gote", remember: true });
    expect(await get(id)).toMatchObject({ mySide: "gote", mySideManual: false });
  });

  it("marks someone else's game as manual and saves no name", async () => {
    const id = await savedUnanswered([]);
    await answer({ gameId: id, answer: "none", remember: true });
    expect(await t.run(() => myNames(USER))).toEqual([]);
    expect(await get(id)).toMatchObject({ mySide: "none", mySideManual: true });
  });

  it("ignores remember when both names are registered", async () => {
    const id = await savedUnanswered(["ひよこ名人", "こねこ師範"]);
    await answer({ gameId: id, answer: "sente", remember: true });
    expect(await get(id)).toMatchObject({ mySide: "sente", mySideManual: true });
  });

  it("keeps the answer as manual when the remembered name does not decide the game", async () => {
    const id = await savedUnanswered([]);
    // 聞かれたあとで、別の画面から相手の名前を登録していた
    await t.run(() => addPlayerName(USER, "こねこ師範"));
    await answer({ gameId: id, answer: "sente", remember: true });
    expect(await get(id)).toMatchObject({ mySide: "sente", mySideManual: true });
  });

  it("answers for this game only when no more names can be registered", async () => {
    for (let i = 0; i < MAX_PLAYER_NAMES; i++) await t.run(() => addPlayerName(USER, `n${i}`));
    const id = await savedUnanswered([]);
    await answer({ gameId: id, answer: "sente", remember: true });
    expect(await t.run(() => myNames(USER))).not.toContain("ひよこ名人");
    expect(await get(id)).toMatchObject({ mySide: "sente", mySideManual: true });
  });

  it("returns false for an unknown game", async () => {
    expect(await answer({ gameId: "nope", answer: "none", remember: false })).toBe(false);
  });

  it("returns false for another user's game and leaves it untouched", async () => {
    const id = await savedUnanswered([]);
    expect(await answer({ gameId: id, answer: "sente", remember: true }, OTHER)).toBe(false);
    expect(await get(id)).toMatchObject({ mySide: null, mySideManual: false });
    expect(await t.run(() => myNames(OTHER))).toEqual([]);
  });
});

describe("saveGameBody", () => {
  it("accepts a KIF up to the size limit in characters", () => {
    expect(saveGameBody.safeParse({ kif: FORMAT_A_KIF }).success).toBe(true);
    expect(saveGameBody.safeParse({ kif: "a".repeat(MAX_KIF_BYTES) }).success).toBe(true);
    // 1 文字 3 バイトでも、文字数では断らない（バイト数は saveKif が確かめる）
    expect(saveGameBody.safeParse({ kif: "歩".repeat(MAX_KIF_BYTES) }).success).toBe(true);
  });

  it("rejects a KIF longer than the size limit in characters, and extra fields", () => {
    expect(saveGameBody.safeParse({ kif: "a".repeat(MAX_KIF_BYTES + 1) }).success).toBe(false);
    expect(saveGameBody.safeParse({ kif: "x", extra: 1 }).success).toBe(false);
    expect(saveGameBody.safeParse({}).success).toBe(false);
  });
});
