import { describe, expect, it } from "vitest";
import { FORMAT_A_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { saveKif } from "./save";
import { deleteGame, getGameSummary } from "./store";

const USER = "user-1";
const OTHER = "user-2";

describe("deleteGame", () => {
  const t = useTestDb([USER, OTHER]);

  async function save(userId: string) {
    const outcome = await t.run(() => saveKif(userId, FORMAT_A_KIF));
    if (outcome.kind !== "saved") throw new Error("expected saved");
    return outcome.game.id;
  }

  it("deletes the user's own game", async () => {
    const id = await save(USER);
    expect(await t.run(() => deleteGame(USER, id))).toBe(true);
    expect(await t.run(() => getGameSummary(USER, id))).toBeNull();
    expect(await t.run(() => deleteGame(USER, id))).toBe(false);
  });

  it("lets the same game be saved again after deleting it", async () => {
    const id = await save(USER);
    await t.run(() => deleteGame(USER, id));
    expect((await t.run(() => saveKif(USER, FORMAT_A_KIF))).kind).toBe("saved");
  });

  it("does not delete another user's game", async () => {
    const theirs = await save(OTHER);
    expect(await t.run(() => deleteGame(USER, theirs))).toBe(false);
    expect(await t.run(() => getGameSummary(OTHER, theirs))).not.toBeNull();
  });
});
