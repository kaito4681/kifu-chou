import { z } from "zod";
import type { AnalysisInput } from "./types";

/** 1 局の解析で送れる手数の上限（開始局面を含む）。手数との照合は保存のときに行う */
export const MAX_ANALYSIS_PLIES = 2000;

/** 読み筋として保存する手の数の上限。D1 の容量を使いすぎないよう短くする */
export const MAX_PV_MOVES = 8;

/** 評価値の上限。エンジンの詰みでない点数はこれより小さい */
export const MAX_CP = 100_000;

/** USI の指し手（`7g7f`、`8h2b+`、`P*5e`）。 */
export const USI_MOVE_PATTERN = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/;

const ply = z
  .strictObject({
    cp: z.number().int().min(-MAX_CP).max(MAX_CP).nullable(),
    mate: z
      .number()
      .int()
      .min(-10_000)
      .max(10_000)
      .refine((n) => n !== 0, "mate must not be 0")
      .nullable(),
    pv: z.array(z.string().regex(USI_MOVE_PATTERN)).max(MAX_PV_MOVES),
  })
  .refine((p) => p.cp === null || p.mate === null, "cp and mate are exclusive");

/** PUT /api/games/{id}/analysis の本文の形。docs/api.md */
export const analysisInputSchema = z.strictObject({
  engine: z.string().trim().min(1).max(100),
  settings: z.strictObject({
    byoyomiMs: z.number().int().min(1).max(600_000).nullable(),
    nodes: z.number().int().min(1).max(1_000_000_000_000).nullable(),
  }),
  plies: z.array(ply).min(1).max(MAX_ANALYSIS_PLIES),
}) satisfies z.ZodType<AnalysisInput>;
