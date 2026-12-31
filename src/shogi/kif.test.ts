import { describe, expect, it } from "vitest";
import { MAX_KIF_BYTES, PARSER_VERSION, parseKif } from "./kif";
import {
  FORMAT_A_KIF,
  FORMAT_B_KIF,
  HANDICAP_KIF,
  KIZAKURA_KIF,
  makeKif,
  SPRINT_KIF,
  TSUME_BATTLE_KIF,
  TOLERANT_KIF,
} from "./test-fixtures";
import { parseError, parseOk, usiMoves } from "./test-helpers";
import type { GameMeta } from "./types";

/** 1 か所だけ差し替える（テスト用の棋譜を少しだけ変えるため）。 */
function replace(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`fixture does not contain ${from}`);
  return text.replace(from, to);
}

describe("parseKif: Shogi Wars formats", () => {
  it("reads format A (no padding, no time on the terminal line, no trailer)", async () => {
    const { record, meta } = await parseOk(FORMAT_A_KIF);
    expect(meta).toEqual({
      parserVersion: PARSER_VERSION,
      source: "shogiwars",
      startedAt: Date.parse("2026-12-27T03:25:34+09:00"),
      endedAt: Date.parse("2026-12-27T03:31:19+09:00"),
      timeControl: "3m",
      rule: "normal",
      handicap: "平手",
      senteName: "ひよこ名人",
      senteRank: "7級",
      goteName: "こねこ師範",
      goteRank: "初段",
      winner: "gote",
      resultReason: "resign",
      moveCount: 22,
      movesHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    } satisfies GameMeta);
    expect(record.moves).toHaveLength(24); // 開始局面 + 22 手 + 投了
  });

  it("reads format B (right-aligned numbers, dummy terminal time, trailer)", async () => {
    const { meta } = await parseOk(FORMAT_B_KIF);
    expect(meta).toMatchObject({
      source: "shogiwars",
      timeControl: "10m",
      senteRank: "二段",
      goteRank: "15級",
      moveCount: 22,
      winner: "gote",
      resultReason: "resign",
    });
  });

  it("reads drops, promotions, captures and explicit non-promotion", async () => {
    const moves = usiMoves((await parseOk(FORMAT_A_KIF)).record);
    expect(moves.slice(0, 5)).toEqual(["7g7f", "3c3d", "8h2b+", "3a2b", "B*4e"]);
    expect(moves[8]).toBe("3d2c"); // ２三角不成
    expect(moves[20]).toBe("8e7c+"); // ７三桂成
  });

  it("returns a plain JSON object as meta", async () => {
    const { meta } = await parseOk(FORMAT_B_KIF);
    expect(JSON.parse(JSON.stringify(meta))).toEqual(meta);
  });
});

describe("parseKif: other apps", () => {
  it("reads a Kizakura KIF with 同, a program comment header and a trailer", async () => {
    const { meta } = await parseOk(KIZAKURA_KIF);
    expect(meta).toMatchObject({
      source: "other",
      startedAt: Date.parse("2026-12-27T03:25:34+09:00"),
      endedAt: null,
      timeControl: "3m",
      senteName: "ひよこ名人",
      senteRank: null,
      goteName: "こねこ師範",
      goteRank: null,
      moveCount: 22,
      winner: "gote",
      resultReason: "resign",
    });
  });

  it("gives the same moves and hash for the same game in every format", async () => {
    const [a, b, k] = await Promise.all([FORMAT_A_KIF, FORMAT_B_KIF, KIZAKURA_KIF].map(parseOk));
    expect(usiMoves(k.record)).toEqual(usiMoves(a.record));
    expect(usiMoves(b.record)).toEqual(usiMoves(a.record));
    expect(k.meta.movesHash).toBe(a.meta.movesHash);
    expect(b.meta.movesHash).toBe(a.meta.movesHash);
  });

  it("gives a different hash for a different game", async () => {
    const a = await parseOk(FORMAT_A_KIF);
    const other = await parseOk(replace(FORMAT_A_KIF, "20 ８四歩(83)", "20 ９四歩(93)"));
    expect(other.meta.movesHash).not.toBe(a.meta.movesHash);
  });

  it("accepts 同 with a half-width space, 竜 and 王, and the 10-second mode", async () => {
    const { record, meta } = await parseOk(TOLERANT_KIF);
    expect(meta.timeControl).toBe("10s");
    expect(usiMoves(record).slice(5, 7)).toEqual(["2c2d", "2h2d"]);
    expect(meta).toMatchObject({ moveCount: 15, winner: "sente", resultReason: "resign" });
  });

  it("reads handicap games with 下手/上手 names and the upper side moving first", async () => {
    const { meta } = await parseOk(HANDICAP_KIF);
    expect(meta).toMatchObject({
      handicap: "香落ち",
      senteName: "ひよこ名人",
      goteName: "こねこ師範",
      timeControl: "other",
      moveCount: 2,
      // 2 手のあと上手（後手）の手番で投了
      winner: "sente",
      resultReason: "resign",
    });
  });

  it("treats an unknown initial position name as a normal game, even one named like an Object property", async () => {
    for (const name of ["constructor", "toString", "__proto__", "平手"]) {
      const { meta } = await parseOk(
        replace(SPRINT_KIF, "初期局面：スプリント", `初期局面：${name}`),
      );
      expect(meta.rule).toBe("normal");
    }
  });

  it("reads a game that starts from a board diagram with pieces in hand (Shogi Wars sprint)", async () => {
    const { record, meta } = await parseOk(SPRINT_KIF);
    expect(meta).toMatchObject({
      rule: "sprint",
      handicap: "その他",
      senteName: "ひよこ名人",
      goteName: "こねこ師範",
      timeControl: "3m",
      moveCount: 5,
      // 5 手のあと後手の手番で投了
      winner: "sente",
      resultReason: "resign",
    });
    expect(record.initialPosition.sfen).toBe("4kg2l/9/p4p3/9/5P3/9/P3S4/9/4KG2L b G2Pbp 1");
    // 取る手を 同 ではなく ４四歩(43) と書いても読める
    expect(usiMoves(record)).toEqual(["4e4d", "4c4d", "P*4c", "B*3i", "5i5h"]);
  });

  it("reads a tsume battle KIF without a start datetime when a fallback is given", async () => {
    const fallback = Date.parse("2026-12-31T12:00:00+09:00");
    const result = await parseKif(TSUME_BATTLE_KIF, { fallbackStartedAt: fallback });
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(result.startedAtFromKif).toBe(false);
    expect(result.meta).toMatchObject({
      source: "shogiwars",
      startedAt: fallback,
      endedAt: null,
      rule: "tsume",
      handicap: "その他",
      senteName: "ひよこ名人",
      goteName: "なし",
      moveCount: 3,
      winner: "sente",
      resultReason: "resign",
    });
    expect(usiMoves(result.record)).toEqual(["7c6d", "4d3e", "G*3f"]);
  });

  it("rejects a tsume battle KIF without a fallback start datetime", async () => {
    expect(await parseError(TSUME_BATTLE_KIF)).toMatchObject({ code: "missing_started_at" });
  });

  it("prefers the start datetime in the KIF over the fallback", async () => {
    const result = await parseKif(FORMAT_A_KIF, { fallbackStartedAt: 0 });
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(result.startedAtFromKif).toBe(true);
    expect(result.meta.startedAt).toBe(Date.parse("2026-12-27T03:25:34+09:00"));
  });

  it("accepts a BOM and CRLF line endings", async () => {
    const { meta } = await parseOk(`\uFEFF${FORMAT_A_KIF.replace(/\n/g, "\r\n")}`);
    expect(meta.startedAt).toBe(Date.parse("2026-12-27T03:25:34+09:00"));
    expect(meta.moveCount).toBe(22);
  });

  it("reads only the main line when variations are present", async () => {
    const text = `${makeKif({ moves: 4, terminal: "投了" })}\n変化：3手\n   3 ２六歩(27)\n`;
    expect((await parseOk(text)).meta.moveCount).toBe(4);
  });
});

describe("parseKif: results", () => {
  it.each([
    // 手数が偶数なら次は先手の手番
    [20, "投了", "gote", "resign"],
    [21, "投了", "sente", "resign"],
    [20, "切れ負け", "gote", "timeout"],
    [21, "時間切れ", "sente", "timeout"],
    [20, "詰み", "gote", "checkmate"],
    [20, "千日手", "draw", "sennichite"],
    [20, "持将棋", "draw", "jishogi"],
    [20, "入玉勝ち", "sente", "entering_king"],
    [20, "中断", null, "abort"],
    [31, "接続切れ", null, "disconnect"],
    [20, "宇宙人襲来", null, "unknown"],
  ] as const)("after %i moves, reads %s as winner %s (%s)", async (moves, word, winner, reason) => {
    const { meta } = await parseOk(makeKif({ moves, terminal: word }));
    expect(meta).toMatchObject({ moveCount: moves, winner, resultReason: reason });
  });

  it("keeps a game without a terminal line with an unknown result", async () => {
    const { meta } = await parseOk(makeKif({ moves: 10, terminal: null }));
    expect(meta).toMatchObject({ moveCount: 10, winner: null, resultReason: "unknown" });
  });

  it("prefers the winner in the trailer (like Kizakura's 詰み line)", async () => {
    const { meta } = await parseOk(
      makeKif({ moves: 30, terminal: "接続切れ", trailer: "まで30手で後手の勝ち" }),
    );
    expect(meta).toMatchObject({ winner: "gote", resultReason: "disconnect" });
  });

  it("allows an illegal last move when the game ended by a foul", async () => {
    // △２九飛成は間に駒があって指せない。反則勝ちは手番の先手の勝ち
    const text = makeKif({ moves: 2, terminal: "反則勝ち" }).replace(
      "2 ７二飛(82)",
      "2 ２九飛成(82)",
    );
    const { meta } = await parseOk(text);
    expect(meta).toMatchObject({ moveCount: 2, winner: "sente", resultReason: "illegal" });
  });
});

describe("parseKif: errors", () => {
  it("rejects input larger than the size limit before parsing", async () => {
    const text = makeKif({ moves: 2, terminal: "投了" }) + "*".repeat(MAX_KIF_BYTES);
    expect(await parseError(text)).toMatchObject({ code: "too_large" });
  });

  it("rejects text that is not a KIF", async () => {
    expect(await parseError("")).toMatchObject({ code: "invalid_kif" });
    expect(await parseError("こんにちは\n元気ですか")).toMatchObject({ code: "invalid_kif" });
  });

  it("rejects a move tsshogi cannot read", async () => {
    // 82 に駒がないので tsshogi が指し手を作れない
    const text = replace(FORMAT_A_KIF, "6 ４四歩(43)", "6 ４四歩(42)");
    expect(await parseError(text)).toMatchObject({ code: "invalid_kif" });
    // 駒の名前を読めない行は特殊な手になってしまうので、それも弾く
    const unknownPiece = replace(FORMAT_A_KIF, "6 ４四歩(43)", "6 ４四象(43)");
    expect(await parseError(unknownPiece)).toMatchObject({
      code: "invalid_kif",
      message: "6手目を読めませんでした",
      ply: 6,
    });
  });

  it("rejects a KIF without moves", async () => {
    expect(await parseError(makeKif({ moves: 0, terminal: null }))).toMatchObject({
      code: "no_moves",
    });
    expect(await parseError(makeKif({ moves: 0, terminal: "投了" }))).toMatchObject({
      code: "no_moves",
    });
  });

  it("rejects an illegal move with its ply", async () => {
    const twoPawns = replace(FORMAT_A_KIF, "11 ２六歩(27)", "11 ２六歩打");
    expect(await parseError(twoPawns)).toMatchObject({
      code: "illegal_move",
      message: "11手目は指せない手です",
      ply: 11,
    });
    // 反則で終わっていなければ、最後の手が反則でも弾く
    const lastIllegal = makeKif({ moves: 2, terminal: "投了" }).replace(
      "2 ７二飛(82)",
      "2 ２九飛成(82)",
    );
    expect(await parseError(lastIllegal)).toMatchObject({ code: "illegal_move", ply: 2 });
  });

  it("rejects a missing or unreadable start datetime", async () => {
    expect(
      await parseError(replace(FORMAT_A_KIF, "開始日時：2026/12/27 03:25:34\n", "")),
    ).toMatchObject({ code: "missing_started_at" });
    expect(
      await parseError(replace(FORMAT_A_KIF, "開始日時：2026/12/27 03:25:34", "開始日時：昨日")),
    ).toMatchObject({ code: "missing_started_at" });
  });

  it("rejects a missing player name", async () => {
    expect(await parseError(replace(FORMAT_A_KIF, "先手：ひよこ名人\n", ""))).toMatchObject({
      code: "missing_player",
    });
    expect(await parseError(replace(FORMAT_A_KIF, "後手：こねこ師範", "後手："))).toMatchObject({
      code: "missing_player",
    });
  });
});
