import { describe, expect, it } from "vitest";
import { exportCsa, exportKif } from "./export";
import {
  FORMAT_A_KIF,
  FORMAT_B_KIF,
  HANDICAP_KIF,
  KIZAKURA_KIF,
  makeKif,
  SPRINT_KIF,
  TOLERANT_KIF,
} from "./test-fixtures";
import { parseOk, usiMoves } from "./test-helpers";

describe("exportKif", () => {
  it.each([
    ["format A", FORMAT_A_KIF],
    ["format B", FORMAT_B_KIF],
    ["Kizakura format", KIZAKURA_KIF],
    ["10-second game with 同/竜/王", TOLERANT_KIF],
    ["handicap game", HANDICAP_KIF],
    ["game from a board diagram (sprint)", SPRINT_KIF],
    ["disconnection", makeKif({ moves: 31, terminal: "接続切れ" })],
    ["時間切れ", makeKif({ moves: 20, terminal: "時間切れ" })],
  ])("round-trips the %s through parseKif", async (_name, text) => {
    const original = await parseOk(text);
    const again = await parseOk(exportKif(original.record));
    expect(usiMoves(again.record)).toEqual(usiMoves(original.record));
    expect(again.record.moves.map((n) => n.elapsedMs)).toEqual(
      original.record.moves.map((n) => n.elapsedMs),
    );
    expect(again.meta).toEqual(original.meta);
  });

  it("writes Shogi Wars headers and moves in KIF notation", async () => {
    const kif = exportKif((await parseOk(FORMAT_A_KIF)).record);
    expect(kif).toContain("開始日時：2026/12/27 03:25:34\n");
    expect(kif).toContain("先手段級：7級\n");
    expect(kif).toContain("手合割：平手\n");
    expect(kif).toContain("   5 ４五角打     ( 0:04/00:00:08)\n");
    expect(kif).toContain("  23 投了         ( 0:00/00:00:43)\n");
  });
});

describe("exportCsa", () => {
  it("writes CSA V2.2 with times, promoted piece codes and the terminal", async () => {
    const { record, meta } = await parseOk(TOLERANT_KIF);
    expect(exportCsa(record, meta)).toBe(`V2.2
N+ひよこ名人
N-こねこ師範
$SITE:将棋ウォーズ
$START_TIME:2026/12/29 12:00:00
$TIME_LIMIT:00:00+10
PI
+
+2726FU
T1
-8384FU
T1
+2625FU
T1
-8485FU
T1
+2524FU
T1
-2324FU
T1
+2824HI
T1
-8586FU
T1
+2423RY
T1
-8687TO
T1
+2322RY
T1
-8788TO
T1
+5958OU
T1
-8879TO
T1
+0055KA
T1
%TORYO
T0
`);
  });

  it("writes start/end times and the 3-minute time limit", async () => {
    const { record, meta } = await parseOk(FORMAT_A_KIF);
    const csa = exportCsa(record, meta);
    expect(csa).toContain("$START_TIME:2026/12/27 03:25:34\n$END_TIME:2026/12/27 03:31:19\n");
    expect(csa).toContain("$TIME_LIMIT:00:03+00\n");
    expect(csa).toContain("+8822UM\n");
    expect(csa).toContain("+8573NK\n");
  });

  it.each([
    ["切れ負け", "%TIME_UP"],
    ["時間切れ", "%TIME_UP"],
    ["詰み", "%TSUMI"],
    ["千日手", "%SENNICHITE"],
    ["持将棋", "%JISHOGI"],
    ["入玉勝ち", "%KACHI"],
    ["中断", "%CHUDAN"],
    ["反則負け", "%ILLEGAL_MOVE"],
    ["反則勝ち", "%-ILLEGAL_ACTION"],
  ])("writes %s as %s", async (word, csaWord) => {
    // 4 手のあとの終局なので先手の手番。反則勝ちは直前に指した後手（-）の反則行為になる
    const { record, meta } = await parseOk(makeKif({ moves: 4, terminal: word }));
    expect(exportCsa(record, meta).split("\n")).toContain(csaWord);
  });

  it("writes a disconnection as a comment and %CHUDAN", async () => {
    const { record, meta } = await parseOk(makeKif({ moves: 3, terminal: "接続切れ" }));
    expect(exportCsa(record, meta).endsWith("+3828HI\nT2\n'接続切れ\n%CHUDAN\n")).toBe(true);
  });

  it("keeps the start position of a game that starts from a board diagram", async () => {
    const original = await parseOk(SPRINT_KIF);
    const kif = exportKif(original.record);
    expect(kif).toContain("後手の持駒：歩　角　\n");
    expect(kif).toContain("| ・ ・ ・ ・v玉v金 ・ ・v香|一\n");
    const again = await parseOk(kif);
    expect(again.record.initialPosition.sfen).toBe(original.record.initialPosition.sfen);
    const { importCSA } = await import("tsshogi");
    const csa = importCSA(exportCsa(original.record, original.meta));
    if (csa instanceof Error) throw csa;
    expect(csa.initialPosition.sfen).toBe(original.record.initialPosition.sfen);
  });

  it("writes handicap games with PI and gote to move first", async () => {
    const { record, meta } = await parseOk(HANDICAP_KIF);
    const csa = exportCsa(record, meta);
    expect(csa).toContain("PI11KY\n-\n-3334FU\nT1\n+7776FU\n");
  });
});
