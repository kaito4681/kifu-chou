import { getAnalysis } from "../analysis/store";
import type { GameAnalysis } from "../analysis/types";
import { myNames } from "../players/store";
import { sideQuestion } from "./save";
import { getGameDetail } from "./store";
import type { GameDetail, SideQuestion } from "./types";

/**
 * 詳細ページの対局。まだどちらが自分か答えていなければ、聞くための情報（askSide）も付ける。
 * 解析結果があれば analysis に入れる（なければ null）。
 * 他人の対局とない対局は null（あるかどうかを知らせない）。
 */
export async function loadGameDetail(
  userId: string,
  gameId: string,
): Promise<{
  game: GameDetail;
  askSide: SideQuestion | null;
  analysis: GameAnalysis | null;
} | null> {
  const [game, analysis] = await Promise.all([
    getGameDetail(userId, gameId),
    getAnalysis(userId, gameId),
  ]);
  if (!game) return null;
  const askSide = game.mySide === null ? sideQuestion(game, await myNames(userId)) : null;
  return { game, askSide, analysis };
}
