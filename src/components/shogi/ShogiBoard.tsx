import { SIDE_LABEL, SIDE_MARK } from "../../games/labels";
import { MeTag } from "../games/bits";
import { SQUARES, type Frame, type HandPiece, type SquareRef } from "../../shogi/replay";
import type { Side } from "../../shogi/types";

export type BoardPlayer = { name: string; rank: string | null; isMe: boolean };

type Props = {
  /** null のあいだ（棋譜を読み込む前）は空の盤を出す */
  frame: Frame | null;
  players: Record<Side, BoardPlayer>;
  /** true なら後手を下にする */
  flipped: boolean;
  /** 盤の読み上げ用の説明（例: `12手目 ☖３三銀 のあと`） */
  label: string;
};

const FILE_DIGITS = ["１", "２", "３", "４", "５", "６", "７", "８", "９"];
const RANK_KANJI = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** 星（3 段目と 6 段目、3 筋と 6 筋の交点） */
const HOSHI = [
  ["33.333%", "33.333%"],
  ["66.667%", "33.333%"],
  ["33.333%", "66.667%"],
  ["66.667%", "66.667%"],
] as const;

function same(a: SquareRef | null | undefined, b: SquareRef): boolean {
  return !!a && a.file === b.file && a.rank === b.rank;
}

export function ShogiBoard({ frame, players, flipped, label }: Props) {
  const bottom: Side = flipped ? "gote" : "sente";
  const top: Side = flipped ? "sente" : "gote";
  // 180 度回すと、マスの並びも座標の並びもちょうど逆になる
  const order = flipped ? [...SQUARES.keys()].reverse() : [...SQUARES.keys()];
  const files = flipped ? FILE_DIGITS : [...FILE_DIGITS].reverse();
  const ranks = flipped ? [...RANK_KANJI].reverse() : RANK_KANJI;

  return (
    <div className="grid w-full max-w-140 gap-2">
      <HandRow side={top} frame={frame} player={players[top]} upsideDown />

      <div className="grid grid-cols-[1fr_0.9rem] grid-rows-[1.1rem_auto] gap-x-1 md:grid-cols-[1fr_1.1rem]">
        <div
          className="grid grid-cols-9 px-1.5 text-center text-[0.62rem] leading-[1.1rem] font-bold text-ink-soft md:text-[0.72rem]"
          aria-hidden="true"
        >
          {files.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </div>
        <div />
        <div
          role="img"
          aria-label={label}
          className="@container relative grid grid-cols-9 rounded-lg border-[6px] border-board bg-board shadow-[var(--shadow-pop)] outline-2 -outline-offset-1 outline-board-line"
        >
          {order.map((i) => {
            const sq = SQUARES[i];
            const piece = frame?.cells[i] ?? null;
            const isTo = same(frame?.lastMove?.to, sq);
            const isFrom = same(frame?.lastMove?.from, sq);
            const upsideDown = piece !== null && piece.side === top;
            return (
              <div
                key={i}
                className={`grid aspect-[1/1.1] place-items-center border-board-line not-nth-[9n]:border-r not-nth-[n+73]:border-b ${
                  isTo ? "bg-primary/35" : isFrom ? "bg-primary/12" : ""
                }`}
              >
                {piece && (
                  <span
                    className={`koma h-[90%] w-[84%] text-[calc(100cqi/9*0.5)] ${upsideDown ? "rotate-180" : ""} ${piece.promoted ? "text-koma-red" : ""}`}
                  >
                    <span className="pt-[10%]">{piece.label}</span>
                  </span>
                )}
              </div>
            );
          })}
          {HOSHI.map(([left, top]) => (
            <span
              key={`${left}${top}`}
              className="pointer-events-none absolute -mt-0.75 -ml-0.75 size-1.5 rounded-full bg-board-line"
              style={{ left, top }}
            />
          ))}
        </div>
        <div
          className="grid grid-rows-9 items-center py-1.5 text-center text-[0.62rem] font-bold text-ink-soft md:text-[0.72rem]"
          aria-hidden="true"
        >
          {ranks.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </div>
      </div>

      <HandRow side={bottom} frame={frame} player={players[bottom]} />
    </div>
  );
}

function HandRow({
  side,
  frame,
  player,
  upsideDown = false,
}: {
  side: Side;
  frame: Frame | null;
  player: BoardPlayer;
  /** 盤の上側の対局者。盤上の駒と同じく、持ち駒も逆さに描く */
  upsideDown?: boolean;
}) {
  const hand: HandPiece[] = frame?.hands[side] ?? [];
  const toMove = frame?.toMove === side;
  const spoken = hand.length
    ? hand.map((p) => `${p.label}${p.count > 1 ? p.count : ""}`).join(" ")
    : "なし";

  return (
    <div
      className={`flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl border-[1.5px] bg-tint px-2.5 py-1.5 md:mr-5 md:px-3 ${
        toMove ? "border-primary/45" : "border-transparent"
      }`}
    >
      <div className="inline-flex min-w-0 items-center gap-1.5 text-[0.9rem] font-extrabold">
        <span
          className={side === "sente" ? "text-ink" : "text-ink-soft"}
          aria-label={SIDE_LABEL[side]}
        >
          {SIDE_MARK[side]}
        </span>
        <span className="truncate">{player.name}</span>
        {player.rank && (
          <span className="text-[0.8rem] font-bold text-ink-soft">{player.rank}</span>
        )}
        {player.isMe && <MeTag />}
        {toMove && (
          <span
            className="size-2 shrink-0 rounded-full bg-primary"
            title="手番"
            aria-label="手番"
          />
        )}
      </div>
      <div
        className="ml-auto flex flex-wrap items-center gap-1"
        aria-label={`${SIDE_LABEL[side]}の持ち駒: ${spoken}`}
      >
        {hand.length === 0 ? (
          <span className="text-[0.78rem] text-ink-soft">持ち駒なし</span>
        ) : (
          hand.map((p) => (
            <span key={p.label} className="relative grid h-8.5 w-7.5 place-items-center">
              <span className={`koma h-8 w-7 text-[17px] ${upsideDown ? "rotate-180" : ""}`}>
                <span className="pt-[10%]">{p.label}</span>
              </span>
              {p.count > 1 && (
                <span className="absolute -right-1 -bottom-0.5 h-4.25 min-w-4.25 rounded-full bg-ink px-1 text-center text-[0.68rem] leading-4.25 font-black text-bg">
                  {p.count}
                </span>
              )}
            </span>
          ))
        )}
      </div>
    </div>
  );
}
