import { describe, expect, it } from "vitest";
import { checkPlayerName, MAX_PLAYER_NAME_LENGTH } from "./name";

describe("checkPlayerName", () => {
  it("trims surrounding whitespace", () => {
    expect(checkPlayerName("  aozora_kifu　", [])).toEqual({ ok: true, name: "aozora_kifu" });
  });

  it("keeps case and width as they are", () => {
    expect(checkPlayerName("Aozora＿Kifu", [])).toEqual({ ok: true, name: "Aozora＿Kifu" });
  });

  it("rejects an empty name", () => {
    expect(checkPlayerName(" 　 ", [])).toEqual({ ok: false, error: "name_empty" });
  });

  it("rejects a name that is too long, counting characters rather than UTF-16 units", () => {
    expect(checkPlayerName("𠮷".repeat(MAX_PLAYER_NAME_LENGTH), [])).toMatchObject({ ok: true });
    expect(checkPlayerName("a".repeat(MAX_PLAYER_NAME_LENGTH + 1), [])).toEqual({
      ok: false,
      error: "name_too_long",
    });
  });

  it("rejects a name that is already registered", () => {
    expect(checkPlayerName(" aozora ", ["aozora"])).toEqual({
      ok: false,
      error: "name_duplicate",
    });
  });

  it("treats names that differ only in case as different", () => {
    expect(checkPlayerName("Aozora", ["aozora"])).toMatchObject({ ok: true });
  });
});
