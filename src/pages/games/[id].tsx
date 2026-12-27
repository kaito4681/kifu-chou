import { Link } from "@void/react";
import { GameReplay } from "../../components/game/GameReplay";
import { GameSummary } from "../../components/game/GameSummary";
import { ArrowLeftIcon } from "../../components/icons";
import type { Props } from "./[id].server";

export default function GameDetailPage({ game }: Props) {
  return (
    <div className="container-page pt-4 pb-8 md:pt-6">
      <Link
        href="/"
        className="-ml-1 inline-flex min-h-10 items-center gap-1 p-1 text-[0.9rem] font-extrabold text-ink-soft no-underline"
      >
        <ArrowLeftIcon size={18} />
        棋譜一覧
      </Link>
      <GameSummary game={game} />
      {/* 対局を移ったときに手数や反転を持ち越さないよう、id ごとに作り直す */}
      <GameReplay key={game.id} game={game} />
    </div>
  );
}
