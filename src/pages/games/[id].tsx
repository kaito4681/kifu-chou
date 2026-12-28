import { BackLink } from "../../components/BackLink";
import { GameReplay } from "../../components/game/GameReplay";
import { GameSummary } from "../../components/game/GameSummary";
import type { Props } from "./[id].server";

export default function GameDetailPage({ game }: Props) {
  return (
    <div className="container-page pt-4 pb-8 md:pt-6">
      <BackLink />
      <GameSummary game={game} />
      {/* 対局を移ったときに手数や反転を持ち越さないよう、id ごとに作り直す */}
      <GameReplay key={game.id} game={game} />
    </div>
  );
}
