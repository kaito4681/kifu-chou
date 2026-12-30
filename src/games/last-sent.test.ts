import { describe, expect, it } from "vitest";
import { FORMAT_A_KIF, FORMAT_B_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { LAST_SENT_TTL_MS, recentLastSent, recordLastSent } from "./last-sent";
import { saveKif } from "./save";
import { deleteGame } from "./store";

const USER = "user-1";
const OTHER = "user-2";
const NOW = 1_800_000_000_000;

describe("last sent game", () => {
  const t = useTestDb([USER, OTHER]);

  async function save(userId: string, kif: string): Promise<string> {
    const outcome = await t.run(() => saveKif(userId, kif));
    if (outcome.kind !== "saved") throw new Error(`expected saved, got ${outcome.kind}`);
    return outcome.game.id;
  }

  it("returns nothing before anything is sent", async () => {
    expect(await t.run(() => recentLastSent(USER, NOW))).toBeNull();
  });

  it("returns the game sent last", async () => {
    const first = await save(USER, FORMAT_A_KIF);
    const second = await save(USER, FORMAT_B_KIF);
    await t.run(() => recordLastSent(USER, first, NOW - 2000));
    await t.run(() => recordLastSent(USER, second, NOW - 1000));
    expect(await t.run(() => recentLastSent(USER, NOW))).toEqual({
      gameId: second,
      sentAt: NOW - 1000,
    });
  });

  it("forgets a send older than the time limit", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await t.run(() => recordLastSent(USER, id, NOW - LAST_SENT_TTL_MS));
    expect(await t.run(() => recentLastSent(USER, NOW))).not.toBeNull();
    expect(await t.run(() => recentLastSent(USER, NOW + 1))).toBeNull();
  });

  it("keeps each user's last send separate", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await t.run(() => recordLastSent(USER, id, NOW));
    expect(await t.run(() => recentLastSent(OTHER, NOW))).toBeNull();
  });

  it("forgets the send when the game is deleted", async () => {
    const id = await save(USER, FORMAT_A_KIF);
    await t.run(() => recordLastSent(USER, id, NOW));
    await t.run(() => deleteGame(USER, id));
    expect(await t.run(() => recentLastSent(USER, NOW))).toBeNull();
  });
});
