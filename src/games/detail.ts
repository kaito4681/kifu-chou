import { myNames } from "../players/store";
import { sideQuestion } from "./save";
import { getGameDetail } from "./store";
import type { GameDetail, SideQuestion } from "./types";

/**
 * 詳細ページの対局。まだどちらが自分か答えていなければ、聞くための情報（askSide）も付ける。
 * 他人の対局とない対局は null（あるかどうかを知らせない）。
 */
export async function loadGameDetail(
  userId: string,
  gameId: string,
): Promise<{ game: GameDetail; askSide: SideQuestion | null } | null> {
  const game = await getGameDetail(userId, gameId);
  if (!game) return null;
  const askSide = game.mySide === null ? sideQuestion(game, await myNames(userId)) : null;
  return { game, askSide };
}
