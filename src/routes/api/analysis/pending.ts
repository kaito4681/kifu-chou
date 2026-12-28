import { defineHandler } from "void";
import { z } from "zod";
import { currentUserId } from "../../../api/user";
import { listPendingGames, MAX_PENDING_LIMIT } from "../../../analysis/store";

/** まだ解析結果のない対局（新しい順）。tools/analyze が解析する対局を選ぶのに使う。docs/api.md */
export const GET = defineHandler.withValidator({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(MAX_PENDING_LIMIT).optional(),
  }),
})(async (c, { query }) => ({
  games: await listPendingGames(currentUserId(c), query.limit ?? 20),
}));
