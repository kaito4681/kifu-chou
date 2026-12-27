import { describe, expect, it } from "vitest";
import { createMockStore } from "../mock/games";
import { FORMAT_A_KIF } from "../shogi/test-fixtures";
import { answerSide, saveKif } from "./save";

// FORMAT_A_KIF は 先手：ひよこ名人、後手：こねこ師範
const USER = "user-1";

describe("saveKif", () => {
  it("saves a game and decides my side from a registered name", async () => {
    const store = createMockStore([], ["こねこ師範"]);
    const outcome = await saveKif(store, USER, FORMAT_A_KIF);
    expect(outcome.kind).toBe("saved");
    if (outcome.kind !== "saved") return;
    expect(outcome.askSide).toBeNull();
    expect(outcome.game.mySide).toBe("gote");
    expect((await store.get(USER, outcome.game.id))?.senteName).toBe("ひよこ名人");
  });

  it("reports a game that is already saved", async () => {
    const store = createMockStore([], ["ひよこ名人"]);
    const first = await saveKif(store, USER, FORMAT_A_KIF);
    const second = await saveKif(store, USER, FORMAT_A_KIF);
    expect(second.kind).toBe("duplicate");
    if (first.kind === "saved" && second.kind === "duplicate") {
      expect(second.game.id).toBe(first.game.id);
    }
  });

  it("returns the parser's message for a broken record", async () => {
    const outcome = await saveKif(createMockStore([], []), USER, "これは棋譜ではない");
    expect(outcome.kind).toBe("error");
  });

  it("saves with no side and asks when no name matches", async () => {
    const outcome = await saveKif(createMockStore([], ["someone"]), USER, FORMAT_A_KIF);
    expect(outcome.kind === "saved" && outcome.game.mySide).toBeNull();
    expect(outcome.kind === "saved" && outcome.askSide).toEqual({ canRemember: true });
  });

  it("does not offer to remember names when both are already registered", async () => {
    const store = createMockStore([], ["ひよこ名人", "こねこ師範"]);
    const outcome = await saveKif(store, USER, FORMAT_A_KIF);
    expect(outcome.kind === "saved" && outcome.askSide).toEqual({ canRemember: false });
  });
});

describe("answerSide", () => {
  async function savedUnanswered(names: string[]) {
    const store = createMockStore([], names);
    const outcome = await saveKif(store, USER, FORMAT_A_KIF);
    if (outcome.kind !== "saved") throw new Error("expected saved");
    return { store, id: outcome.game.id };
  }

  it("remembers the chosen name and keeps the answer automatic", async () => {
    const { store, id } = await savedUnanswered([]);
    expect(await answerSide(store, USER, { gameId: id, answer: "gote", remember: true })).toBe(
      true,
    );
    expect(await store.myNames(USER)).toEqual(["こねこ師範"]);
    expect(await store.get(USER, id)).toMatchObject({ mySide: "gote", mySideManual: false });
  });

  it("treats a one-off answer as manual", async () => {
    const { store, id } = await savedUnanswered([]);
    await answerSide(store, USER, { gameId: id, answer: "sente", remember: false });
    expect(await store.myNames(USER)).toEqual([]);
    expect(await store.get(USER, id)).toMatchObject({ mySide: "sente", mySideManual: true });
  });

  it("marks someone else's game as manual and saves no name", async () => {
    const { store, id } = await savedUnanswered([]);
    await answerSide(store, USER, { gameId: id, answer: "none", remember: true });
    expect(await store.myNames(USER)).toEqual([]);
    expect(await store.get(USER, id)).toMatchObject({ mySide: "none", mySideManual: true });
  });

  it("ignores remember when both names are registered", async () => {
    const { store, id } = await savedUnanswered(["ひよこ名人", "こねこ師範"]);
    await answerSide(store, USER, { gameId: id, answer: "sente", remember: true });
    expect(await store.get(USER, id)).toMatchObject({ mySide: "sente", mySideManual: true });
  });

  it("returns false for an unknown game", async () => {
    const store = createMockStore([], []);
    expect(await answerSide(store, USER, { gameId: "nope", answer: "none", remember: false })).toBe(
      false,
    );
  });
});
