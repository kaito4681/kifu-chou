import { action, Link } from "@void/react";
import { GameReplay } from "../../components/game/GameReplay";
import { GameSummary } from "../../components/game/GameSummary";
import { SidePrompt } from "../../components/games/SidePrompt";
import { ArrowLeftIcon } from "../../components/icons";
import type { Props } from "./[id].server";

export default function GameDetailPage({ game, askSide }: Props) {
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
      {askSide && (
        <SidePrompt
          // 答えたら読み直したページでは出ないが、別の対局に移ったときに選んだ答えを持ち越さない
          key={game.id}
          game={game}
          question={askSide}
          className="mb-4 md:mb-6"
          onAnswer={async (input) => {
            try {
              const reply = await action("/games/[id]?side", {
                params: { id: game.id },
                data: input,
              });
              return reply.ok ? null : reply.error.message || "保存できませんでした。";
            } catch (e) {
              return e instanceof Error && e.message ? e.message : "保存できませんでした。";
            }
          }}
        />
      )}
      {/* 対局を移ったときに手数や反転を持ち越さないよう、id ごとに作り直す */}
      <GameReplay key={game.id} game={game} />
    </div>
  );
}
