import { describe, expect, it } from "vitest";
import { movesHash } from "./hash";
import { HANDICAP_KIF, makeKif } from "./test-fixtures";
import { parseOk } from "./test-helpers";

describe("movesHash", () => {
  it("hashes the USI position command with SHA-256", async () => {
    const text = makeKif({ moves: 0, terminal: null }).replace(
      "手数----指手---------消費時間--\n",
      "手数----指手---------消費時間--\n1 ７六歩(77)\n2 ３四歩(33)\n3 投了\n",
    );
    const { record } = await parseOk(text);
    expect(await movesHash(record)).toBe(
      // printf 'position startpos moves 7g7f 3c3d' | sha256sum
      "1bbd5920ae67cc646fe7da7c4c22f7b14d5d2139ebd1a632b4405cace0fd10b1",
    );
  });

  it("includes the start position for handicap games", async () => {
    const { record } = await parseOk(HANDICAP_KIF);
    expect(await movesHash(record)).toBe(
      // 'position sfen lnsgkgsn1/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1 moves 3c3d 7g7f'
      "ae719301b47b788df10b05c5c8e94d1190ede6ac7398dda48e5b2e66151b49f8",
    );
  });

  it("ignores move times and the terminal line", async () => {
    const a = await parseOk(makeKif({ moves: 12, terminal: "投了" }));
    const b = await parseOk(
      makeKif({ moves: 12, terminal: "切れ負け", trailer: "まで12手で後手の勝ち" }).replace(
        /\( 0:02\//g,
        "( 0:05/",
      ),
    );
    expect(b.meta.movesHash).toBe(a.meta.movesHash);
  });
});
