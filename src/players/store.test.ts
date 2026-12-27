import { describe, expect, it } from "vitest";
import { saveKif } from "../games/save";
import { getGameSummary, setMySide } from "../games/store";
import { FORMAT_A_KIF, FORMAT_B_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { db } from "void/db";
import {
  addPlayerName,
  canRememberName,
  deletePlayerName,
  listPlayerNames,
  MAX_PLAYER_NAMES,
  myNames,
  rememberNameQuery,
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

  it("lists names in the order they were added", async () => {
    await t.run(() => addPlayerName(USER, "b"));
    await t.run(() => addPlayerName(USER, " a "));
    expect(await t.run(() => myNames(USER))).toEqual(["b", "a"]);
  });

  it("rejects a duplicate and names over the limit", async () => {
    await t.run(() => addPlayerName(USER, "a"));
    expect(await t.run(() => addPlayerName(USER, "a"))).toMatchObject({ ok: false });
    for (let i = 1; i < MAX_PLAYER_NAMES; i++) await t.run(() => addPlayerName(USER, `n${i}`));
    expect(await t.run(() => addPlayerName(USER, "one more"))).toMatchObject({ ok: false });
  });

  it("decides my side of unanswered games when a name is added", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    expect(await side(id)).toBeNull();
    await t.run(() => addPlayerName(USER, "こねこ師範"));
    expect(await side(id)).toBe("gote");
  });

  it("asks again when both names become mine", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await t.run(() => addPlayerName(USER, "こねこ師範"));
    await t.run(() => addPlayerName(USER, "ひよこ名人"));
    expect(await side(id)).toBeNull();
  });

  it("re-decides when a name is renamed or deleted", async () => {
    const a = await save(USER, FORMAT_A_KIF);
    const b = await save(USER, FORMAT_B_KIF);
    await t.run(() => addPlayerName(USER, "ひよこ名人"));
    expect([await side(a), await side(b)]).toEqual(["sente", "sente"]);

    const nameId = await idOf("ひよこ名人");
    expect(await t.run(() => renamePlayerName(USER, nameId, "こねこ師範"))).toEqual({ ok: true });
    // FORMAT_B_KIF も後手は こねこ師範 なので、どちらも後手になる
    expect([await side(a), await side(b)]).toEqual(["gote", "gote"]);

    expect(await t.run(() => deletePlayerName(USER, nameId))).toEqual({ ok: true });
    expect([await side(a), await side(b)]).toEqual([null, null]);
  });

  it("leaves games answered by hand untouched", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await t.run(() => setMySide(USER, id, "none", true));
    await t.run(() => addPlayerName(USER, "ひよこ名人"));
    expect(await side(id)).toBe("none");
    const nameId = await idOf("ひよこ名人");
    await t.run(() => deletePlayerName(USER, nameId));
    expect(await side(id)).toBe("none");
  });

  it("does not touch another user's names or games", async () => {
    const theirs = await save(OTHER, FORMAT_A_KIF);
    await t.run(() => addPlayerName(OTHER, "ひよこ名人"));
    const otherNameId = await idOf("ひよこ名人", OTHER);

    await t.run(() => addPlayerName(USER, "こねこ師範"));
    expect(await side(theirs, OTHER)).toBe("sente");
    expect(await t.run(() => renamePlayerName(USER, otherNameId, "x"))).toMatchObject({
      ok: false,
    });
    expect(await t.run(() => deletePlayerName(USER, otherNameId))).toMatchObject({ ok: false });
    expect(await t.run(() => myNames(OTHER))).toEqual(["ひよこ名人"]);
    expect(await side(theirs, OTHER)).toBe("sente");
  });

  it("rejects renaming to a name that is already registered", async () => {
    await t.run(() => addPlayerName(USER, "a"));
    await t.run(() => addPlayerName(USER, "b"));
    const b = await idOf("b");
    expect(await t.run(() => renamePlayerName(USER, b, "a"))).toMatchObject({ ok: false });
  });

  it("does not remember a name past the limit", async () => {
    for (let i = 0; i < MAX_PLAYER_NAMES; i++) await t.run(() => addPlayerName(USER, `n${i}`));
    await t.run(async () => {
      await db.batch([rememberNameQuery(USER, "one more")]);
    });
    expect(await t.run(() => myNames(USER))).toHaveLength(MAX_PLAYER_NAMES);
  });
});

describe("canRememberName", () => {
  it("accepts names that the my page would accept unchanged", () => {
    expect(canRememberName("ひよこ名人")).toBe(true);
    expect(canRememberName(" padded ")).toBe(false);
    expect(canRememberName("x".repeat(51))).toBe(false);
  });
});
