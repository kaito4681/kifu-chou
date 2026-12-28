import { describe, expect, it } from "vitest";
import {
  downloadBaseName,
  formatJstDateTime,
  formatJstDay,
  formatJstTime,
  jstDateKey,
  resultSummary,
} from "./labels";

describe("JST formatting", () => {
  // 2026/12/27 00:05 JST（UTC ではまだ 26 日）
  const ms = Date.UTC(2026, 11, 26, 15, 5);

  it("uses Japan time regardless of the machine's time zone", () => {
    expect(jstDateKey(ms)).toBe("2026-12-27");
    expect(formatJstTime(ms)).toBe("00:05");
    expect(formatJstDateTime(ms)).toBe("2026/12/27(日) 00:05");
  });

  it("adds the year to the day heading only for other years", () => {
    expect(formatJstDay(ms, ms)).toBe("12月27日(日)");
    expect(formatJstDay(ms, Date.UTC(2027, 5, 1))).toBe("2026年12月27日(日)");
  });
});

describe("resultSummary", () => {
  it("describes the result from my side", () => {
    expect(resultSummary("sente", "sente")).toEqual({ outcome: "win", label: "勝ち" });
    expect(resultSummary("sente", "gote")).toEqual({ outcome: "loss", label: "負け" });
    expect(resultSummary("draw", "gote")).toEqual({ outcome: "draw", label: "引き分け" });
    expect(resultSummary(null, "sente")).toEqual({ outcome: "unknown", label: "勝敗不明" });
  });

  it("names the winning side when my side is not known", () => {
    expect(resultSummary("gote", null)).toEqual({ outcome: "unknown", label: "後手の勝ち" });
    expect(resultSummary("sente", "none")).toEqual({ outcome: "unknown", label: "先手の勝ち" });
    expect(resultSummary("draw", null)).toEqual({ outcome: "draw", label: "引き分け" });
    expect(resultSummary(null, null)).toEqual({ outcome: "unknown", label: "勝敗不明" });
  });
});

describe("downloadBaseName", () => {
  it("joins the start time in Japan time and the player names", () => {
    expect(
      downloadBaseName({
        startedAt: Date.UTC(2026, 11, 20, 12, 14, 3),
        senteName: "aozora_kifu",
        goteName: "hiyoko_meijin",
      }),
    ).toBe("20261220_2114_aozora_kifu_vs_hiyoko_meijin");
  });

  it("replaces characters that cannot be used in file names", () => {
    expect(downloadBaseName({ startedAt: 0, senteName: "a/b\\c:d", goteName: 'e*f?"g<h>|' })).toBe(
      "19700101_0900_a_b_c_d_vs_e_f__g_h__",
    );
  });
});
