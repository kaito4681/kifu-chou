import {
  formatJstDateTime,
  REASON_LABEL,
  resultSummary,
  SIDE_LABEL,
  SIDE_MARK,
  SOURCE_LABEL,
  TIME_CONTROL_LABEL,
} from "../../games/labels";
import { myOutcome } from "../../games/outcome";
import type { GameSummary as Game, MySide } from "../../games/types";
import type { Side } from "../../shogi/types";
import { MeTag, OUTCOME_TEXT, OutcomeBadge, Tag } from "../games/bits";

/** どちらが自分か決まっていないときの説明。決まっていれば名前の横に「あなた」と出すので null。 */
function mySideNote(mySide: MySide): string | null {
  if (mySide === "none") return "自分の対局ではありません";
  if (mySide === null) return "どちらが自分か未設定";
  return null;
}

export function GameSummary({
  game,
  heading: Heading = "h1",
  className = "",
}: {
  game: Game;
  /** スマホの「情報」の欄では、ページの見出し（h1）は別に置くので h2 にする */
  heading?: "h1" | "h2";
  className?: string;
}) {
  const result = resultSummary(game.winner, game.mySide);
  const note = mySideNote(game.mySide);
  const players: { side: Side; name: string; rank: string | null }[] = [
    { side: "sente", name: game.senteName, rank: game.senteRank },
    { side: "gote", name: game.goteName, rank: game.goteRank },
  ];

  const outcome = myOutcome(game);

  return (
    <header
      className={`mt-1 mb-4 flex items-start gap-3 card px-4 py-3.5 md:mb-6 md:items-center md:gap-4 md:px-5 md:py-4 ${className}`}
    >
      {/* 結果は横に文字でも書くので、印は読み上げない。どちらが自分か答えていない対局は印を出さない */}
      {outcome !== "unanswered" && <OutcomeBadge outcome={outcome} size="lg" decorative />}
      <div className="min-w-0">
        <Heading className="flex flex-wrap items-baseline gap-x-2 text-[clamp(1.05rem,0.9rem+1vw,1.4rem)] font-black">
          {players.map((p, i) => (
            <span key={p.side} className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5">
              {i === 1 && <span className="mr-0.5 text-[0.8em] text-ink-soft">対</span>}
              <span className={p.side === "sente" ? "text-ink" : "text-ink-soft"}>
                <span className="sr-only">{SIDE_LABEL[p.side]}</span>
                <span aria-hidden="true">{SIDE_MARK[p.side]}</span>
              </span>
              <span className="break-all">{p.name}</span>
              {p.rank && <span className="text-[0.75em] font-bold text-ink-soft">{p.rank}</span>}
              {game.mySide === p.side && <MeTag className="self-center" />}
            </span>
          ))}
        </Heading>
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.86rem]">
          <span className="font-extrabold">
            <span className={OUTCOME_TEXT[result.outcome]}>{result.label}</span>
            {game.resultReason !== "unknown" && (
              <span className="text-ink-soft">・{REASON_LABEL[game.resultReason]}</span>
            )}
          </span>
          <span className="text-ink-soft">{game.moveCount}手</span>
          {game.timeControl !== "other" && <Tag>{TIME_CONTROL_LABEL[game.timeControl]}</Tag>}
          <span className="text-ink-soft">{SOURCE_LABEL[game.source]}</span>
          <time className="text-ink-soft" dateTime={new Date(game.startedAt).toISOString()}>
            {formatJstDateTime(game.startedAt)}
          </time>
          {note && <span className="text-ink-soft">{note}</span>}
        </p>
      </div>
    </header>
  );
}
