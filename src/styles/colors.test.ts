import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./colors.css", import.meta.url), "utf8");

/** `--color-name: light-dark(#light, #dark);` の 2 つの色 */
function lightDark(name: string): [string, string] {
  const m = css.match(
    new RegExp(`--color-${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`),
  );
  if (!m?.[1] || !m[2]) throw new Error(`--color-${name} not found`);
  return [m[1], m[2]];
}

/** WCAG の相対輝度 */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("board colors", () => {
  it("keeps the last-move marks at least 3:1 against the board and the pieces in both themes", () => {
    const mark = lightDark("last-move");
    const board = lightDark("board");
    const koma = lightDark("koma");
    for (const i of [0, 1]) {
      expect(contrast(mark[i]!, board[i]!)).toBeGreaterThanOrEqual(3);
      expect(contrast(mark[i]!, koma[i]!)).toBeGreaterThanOrEqual(3);
    }
  });
});
