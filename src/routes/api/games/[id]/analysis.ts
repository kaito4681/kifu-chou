import { defineHandler } from "void";
import { throwApiError } from "../../../../api/errors";
import { currentUserId } from "../../../../api/user";
import { analysisInputSchema } from "../../../../analysis/schema";
import { saveAnalysis } from "../../../../analysis/store";

/**
 * 解析結果を保存する（前の結果は置き換える）。解析は利用者のパソコンの tools/analyze が行い、
 * ここではエンジンを動かさない。docs/api.md、docs/analysis.md
 */
export const PUT = defineHandler.withValidator({ body: analysisInputSchema })(async (
  c,
  { body },
) => {
  const outcome = await saveAnalysis(currentUserId(c), c.req.param("id") ?? "", body);
  if (outcome === "not_found") throwApiError(c, 404, "not_found");
  if (outcome === "too_many_plies") throwApiError(c, 422, "too_many_plies");
});
