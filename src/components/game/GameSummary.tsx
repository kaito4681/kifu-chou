import {
  formatJstDateTime,
  REASON_LABEL,
  resultSummary,
  SIDE_LABEL,
  SIDE_MARK,
  SOURCE_LABEL,
  TIME_CONTROL_LABEL,
} from "../../games/labels";
import type { GameSummary as Game, MySide } from "../../games/types";
import type { Outcome } from "../../shogi/side";
import type { Side } from "../../shogi/types";

const BADGE: Record<Outcome, { text: string; className: string }> = {
  win: { text: "勝", className: "bg-win-soft text-win" },
  loss: { text: "負", className: "bg-loss-soft text-loss" },
  draw: { text: "分", className: "bg-draw-soft text-draw" },
  unknown: {
    text: "—",
    className: "border-[1.5px] border-dashed border-line-strong bg-tint text-ink-soft",
  },
};

/** どちらが自分か決まっていないときの説明。決まっていれば名前の横に「あなた」と出すので null。 */
function mySideNote(mySide: MySide): string | null {
  if (mySide === "none") return "自分の対局ではありません";
  if (mySide === null) return "どちらが自分か未設定";
  return null;
}

export function GameSummary({ game }: { game: Game }) {
  const result = resultSummary(game.winner, game.mySide);
  const badge = BADGE[result.outcome];
  const note = mySideNote(game.mySide);
  const players: { side: Side; name: string; rank: string | null }[] = [
    { side: "sente", name: game.senteName, rank: game.senteRank },
    { side: "gote", name: game.goteName, rank: game.goteRank },
  ];

  return (
    <header className="mt-1 mb-4 flex items-start gap-3 card px-4 py-3.5 md:mb-6 md:items-center md:gap-4 md:px-5 md:py-4">
      <span
        className={`grid size-11 shrink-0 place-items-center rounded-2xl font-heading text-[1.2rem] font-black md:size-14 md:text-[1.5rem] ${badge.className}`}
        aria-hidden="true"
      >
        {badge.text}
      </span>
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-baseline gap-x-2 text-[clamp(1.05rem,0.9rem+1vw,1.4rem)] font-black">
          {players.map((p, i) => (
            <span key={p.side} className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5">
              {i === 1 && <span className="mr-0.5 text-[0.8em] text-ink-soft">対</span>}
              <span className={p.side === "sente" ? "text-ink" : "text-ink-soft"}>
                <span className="sr-only">{SIDE_LABEL[p.side]}</span>
                <span aria-hidden="true">{SIDE_MARK[p.side]}</span>
              </span>
              <span className="break-all">{p.name}</span>
              {p.rank && <span className="text-[0.75em] font-bold text-ink-soft">{p.rank}</span>}
              {game.mySide === p.side && (
                <span className="self-center rounded-full bg-primary-soft px-2 text-[0.62em] font-black text-primary">
                  あなた
                </span>
              )}
            </span>
          ))}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.86rem]">
          <span className="font-extrabold">
            {result.label}
            {game.resultReason !== "unknown" && `・${REASON_LABEL[game.resultReason]}`}
          </span>
          <span className="text-ink-soft">{game.moveCount}手</span>
          {game.timeControl !== "other" && (
            <span className="rounded-md bg-tint px-1.5 text-[0.8rem] font-bold text-ink-soft">
              {TIME_CONTROL_LABEL[game.timeControl]}
            </span>
          )}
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
