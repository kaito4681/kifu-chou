import { playerName } from "@schema";
import { db } from "void/db";
import { describe, expect, it } from "vitest";
import { FORMAT_A_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { loadGameDetail } from "./detail";
import { saveKif } from "./save";

// FORMAT_A_KIF は 先手：ひよこ名人、後手：こねこ師範
const USER = "user-1";
const OTHER = "user-2";

describe("loadGameDetail", () => {
  const t = useTestDb([USER, OTHER]);

  async function addNames(names: string[]) {
    await t.run(() => db.insert(playerName).values(names.map((name) => ({ userId: USER, name }))));
  }

  async function save() {
    const outcome = await t.run(() => saveKif(USER, FORMAT_A_KIF));
    if (outcome.kind !== "saved") throw new Error("expected saved");
    return outcome.game.id;
  }

  it("returns the game with its KIF and no question once my side is known", async () => {
    await addNames(["ひよこ名人"]);
    const id = await save();
    const detail = await t.run(() => loadGameDetail(USER, id));
    expect(detail?.game).toMatchObject({ id, mySide: "sente", kif: FORMAT_A_KIF });
    expect(detail?.askSide).toBeNull();
  });

  it("asks which side is mine while the game is unanswered", async () => {
    const id = await save();
    expect((await t.run(() => loadGameDetail(USER, id)))?.askSide).toEqual({ canRemember: true });
  });

  it("does not offer to remember names when both are registered", async () => {
    await addNames(["ひよこ名人", "こねこ師範"]);
    const id = await save();
    expect((await t.run(() => loadGameDetail(USER, id)))?.askSide).toEqual({
      canRemember: false,
    });
  });

  it("returns null for an unknown game and for another user's game", async () => {
    const id = await save();
    expect(await t.run(() => loadGameDetail(USER, "nope"))).toBeNull();
    expect(await t.run(() => loadGameDetail(OTHER, id))).toBeNull();
  });
});
