import { exportCSA, exportKIF, Move, type ImmutableRecord } from "tsshogi";
import { formatKifDateTime } from "./header";
import type { GameMeta, TimeControlKind } from "./types";

/** 棋譜を KIF にする（tsshogi の書き出しそのまま）。 */
export function exportKif(record: ImmutableRecord): string {
  return exportKIF(record);
}

/** CSA V2.2 の `$TIME_LIMIT:hh:mm+ss`。 */
const CSA_TIME_LIMIT: Readonly<Record<TimeControlKind, string | null>> = {
  "10m": "00:10+00",
  "3m": "00:03+00",
  "10s": "00:00+10",
  other: null,
};

/**
 * 棋譜を CSA 形式（V2.2）にする。指し手と終局は tsshogi の書き出しを使い、
 * tsshogi が書けない（または崩してしまう）次の部分だけ meta から補う。
 * - `$START_TIME` / `$END_TIME`（tsshogi 2.3.4 は日付を落としてしまう）
 * - `$TIME_LIMIT`（`10分切れ負け` のような値は tsshogi が書かない）
 * - 接続切れや知らない終局の語（CSA に記号がないので、コメントに残して `%CHUDAN` にする）
 */
export function exportCsa(record: ImmutableRecord, meta: GameMeta): string {
  const lines = exportCSA(record)
    .split("\n")
    .filter((l) => !/^\$(?:START_TIME|END_TIME|TIME_LIMIT):/.test(l));

  const extra = [`$START_TIME:${formatKifDateTime(meta.startedAt)}`];
  if (meta.endedAt !== null) extra.push(`$END_TIME:${formatKifDateTime(meta.endedAt)}`);
  const limit = CSA_TIME_LIMIT[meta.timeControl];
  if (limit) extra.push(`$TIME_LIMIT:${limit}`);
  const positionAt = lines.findIndex((l) => l.startsWith("P"));
  lines.splice(positionAt >= 0 ? positionAt : lines.length, 0, ...extra);

  if (lines.at(-1) === "") lines.pop();
  const last = record.moves.at(-1)?.move;
  if (last && !(last instanceof Move) && last.type === "any") {
    lines.push(`'${last.name}`, "%CHUDAN");
  }
  return `${lines.join("\n")}\n`;
}
