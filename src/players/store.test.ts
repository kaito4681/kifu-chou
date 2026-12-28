import { game } from "@schema";
import { and, db, eq } from "void/db";
import { describe, expect, it } from "vitest";
import { saveKif } from "../games/save";
import { getGameSummary } from "../games/store";
import { FORMAT_A_KIF, FORMAT_B_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { MAX_PLAYER_NAMES } from "./name";
import {
  addPlayerName,
  canRememberName,
  deletePlayerName,
  insertNameQuery,
  listPlayerNames,
  myNames,
  renamePlayerName,
} from "./store";

// FORMAT_A_KIF は 先手：ひよこ名人、後手：こねこ師範。FORMAT_B_KIF も先手は ひよこ名人
const USER = "user-1";
const OTHER = "user-2";

describe("player names", () => {
  const t = useTestDb([USER, OTHER]);

  async function save(userId: string, kif: string) {
    const outcome = await t.run(() => saveKif(userId, kif));
    if (outcome.kind !== "saved") throw new Error("expected saved");
    return outcome.game.id;
  }
  const side = async (id: string, userId = USER) =>
    (await t.run(() => getGameSummary(userId, id)))?.mySide;
  const idOf = async (name: string, userId = USER) =>
    (await t.run(() => listPlayerNames(userId))).find((row) => row.name === name)?.id ?? "";
  const add = (name: string, userId = USER) => t.run(() => addPlayerName(userId, name));

  it("lists names in the order they were added and returns the added name", async () => {
    await add("b");
    const added = await add(" a ");
    expect(added).toEqual({ ok: true, name: { id: expect.any(String), name: "a" } });
    expect(await t.run(() => myNames(USER))).toEqual(["b", "a"]);
  });

  it("rejects empty, too long and duplicate names", async () => {
    await add("a");
    expect(await add("  ")).toEqual({ ok: false, error: "name_empty" });
    expect(await add("x".repeat(51))).toEqual({ ok: false, error: "name_too_long" });
    expect(await add("a")).toEqual({ ok: false, error: "name_duplicate" });
  });

  it("rejects names over the limit", async () => {
    for (let i = 0; i < MAX_PLAYER_NAMES; i++) await add(`n${i}`);
    expect(await add("one more")).toEqual({ ok: false, error: "name_limit" });
    expect(await t.run(() => myNames(USER))).toHaveLength(MAX_PLAYER_NAMES);
  });

  it("keeps the limit when names are added at the same time", async () => {
    for (let i = 0; i < MAX_PLAYER_NAMES - 1; i++) await add(`n${i}`);
    const results = await Promise.all([add("last-a"), add("last-b"), add("last-c")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await t.run(() => myNames(USER))).toHaveLength(MAX_PLAYER_NAMES);
  });

  it("does not insert past the limit even without the earlier check", async () => {
    for (let i = 0; i < MAX_PLAYER_NAMES; i++) await add(`n${i}`);
    const inserted = await t.run(() => insertNameQuery(USER, "one more"));
    expect(inserted).toEqual([]);
    expect(await t.run(() => myNames(USER))).toHaveLength(MAX_PLAYER_NAMES);
  });

  it("decides my side of unanswered games when a name is added", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    expect(await side(id)).toBeNull();
    await add("こねこ師範");
    expect(await side(id)).toBe("gote");
  });

  it("asks again when both names become mine", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await add("こねこ師範");
    await add("ひよこ名人");
    expect(await side(id)).toBeNull();
  });

  it("re-decides when a name is renamed or deleted", async () => {
    const a = await save(USER, FORMAT_A_KIF);
    const b = await save(USER, FORMAT_B_KIF);
    await add("ひよこ名人");
    expect([await side(a), await side(b)]).toEqual(["sente", "sente"]);

    const nameId = await idOf("ひよこ名人");
    expect(await t.run(() => renamePlayerName(USER, nameId, " こねこ師範 "))).toEqual({
      ok: true,
      name: { id: nameId, name: "こねこ師範" },
    });
    // FORMAT_B_KIF も後手は こねこ師範 なので、どちらも後手になる
    expect([await side(a), await side(b)]).toEqual(["gote", "gote"]);

    expect(await t.run(() => deletePlayerName(USER, nameId))).toBe(true);
    expect([await side(a), await side(b)]).toEqual([null, null]);
  });

  it("leaves games answered by hand untouched", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await t.run(() =>
      db
        .update(game)
        .set({ mySide: "none", mySideManual: true })
        .where(and(eq(game.id, id), eq(game.userId, USER))),
    );
    await add("ひよこ名人");
    expect(await side(id)).toBe("none");
    const nameId = await idOf("ひよこ名人");
    await t.run(() => deletePlayerName(USER, nameId));
    expect(await side(id)).toBe("none");
  });

  it("does not touch another user's names or games", async () => {
    const theirs = await save(OTHER, FORMAT_A_KIF);
    await add("ひよこ名人", OTHER);
    const otherNameId = await idOf("ひよこ名人", OTHER);

    await add("こねこ師範");
    expect(await side(theirs, OTHER)).toBe("sente");
    expect(await t.run(() => renamePlayerName(USER, otherNameId, "x"))).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await t.run(() => deletePlayerName(USER, otherNameId))).toBe(false);
    expect(await t.run(() => myNames(OTHER))).toEqual(["ひよこ名人"]);
    expect(await side(theirs, OTHER)).toBe("sente");
  });

  it("rejects renaming to a name that is already registered, or to an empty name", async () => {
    await add("a");
    await add("b");
    const b = await idOf("b");
    expect(await t.run(() => renamePlayerName(USER, b, "a"))).toEqual({
      ok: false,
      error: "name_duplicate",
    });
    expect(await t.run(() => renamePlayerName(USER, b, " "))).toEqual({
      ok: false,
      error: "name_empty",
    });
  });

  it("allows renaming a name to itself", async () => {
    await add("a");
    const a = await idOf("a");
    expect(await t.run(() => renamePlayerName(USER, a, "a"))).toMatchObject({ ok: true });
  });
});

describe("canRememberName", () => {
  it("accepts names that the my page would accept unchanged", () => {
    expect(canRememberName("ひよこ名人")).toBe(true);
    expect(canRememberName(" padded ")).toBe(false);
    expect(canRememberName("x".repeat(51))).toBe(false);
  });
});
