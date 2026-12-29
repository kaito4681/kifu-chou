import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { PieceType, standardPieceName } from "tsshogi";
import { SIDE_LABEL, SIDE_MARK } from "../../games/labels";
import {
  SQUARES,
  squareIndex,
  type BoardPiece,
  type Frame,
  type HandPiece,
  type SquareRef,
} from "../../shogi/replay";
import type { Side } from "../../shogi/types";
import { MeTag } from "../games/bits";
import { dropValue, moveAnimation, topSide, type BoardSource, type PieceLook } from "./types";

export type BoardPlayer = { name: string; rank: string | null; isMe: boolean };

/** ドラッグを受け付ける要素に付けるハンドラー（usePieceDrag の handlers） */
type DragHandlers = (source: BoardSource, look: PieceLook) => object;

/** 盤を押したり駒を動かしたりできるときの設定 */
export type BoardInteraction = {
  /** 選んでいる駒（盤上か持ち駒） */
  selected: BoardSource | null;
  /** 選んだ駒を動かせるマス */
  targets: readonly SquareRef[];
  /** マス・持ち駒を押したとき */
  onTap: (source: BoardSource) => void;
  /** 持ち駒の欄（駒のないところ）を押したとき。編集で、選んだ駒を持ち駒にするのに使う */
  onTapHandArea?: (side: Side) => void;
  /** つかめる駒に付けるドラッグのハンドラー */
  drag: DragHandlers;
  /** ドラッグの直後のクリックを捨てる */
  consumeClick: () => boolean;
  /** 編集中か（相手の駒も選べる・持ち駒の欄を落とし先にする） */
  editing: boolean;
};

/** 成るか成らないかを選ぶ吹き出し */
export type PromotionPrompt = {
  square: SquareRef;
  side: Side;
  /** 成らないときの駒の字（例: `歩`） */
  plain: string;
  /** 成ったときの駒の字（例: `と`） */
  promoted: string;
  onChoose: (promote: boolean) => void;
};

type Props = {
  /** null のあいだ（棋譜を読み込む前）は空の盤を出す */
  frame: Frame | null;
  players: Record<Side, BoardPlayer>;
  /** true なら後手を下にする */
  flipped: boolean;
  /** 盤の読み上げ用の説明（例: `12手目 ☖３三銀 のあと`） */
  label: string;
  /** 押せる盤にするときの設定（なければ見るだけ） */
  interaction?: BoardInteraction | null;
  promotion?: PromotionPrompt | null;
  /** 変わるたびに盤を少し揺らす（指せない手を指そうとしたとき） */
  shake?: number;
  /** 盤の下のほうに重ねる短いお知らせ */
  toast?: string | null;
  /** 盤の枠の色を変える（読み筋・分岐・編集を見ているとき） */
  tone?: "game" | "variation" | "pv" | "edit";
  /** スマホで、画面の右上に固定したメニューのボタンと重ならないよう、上の段の右を空ける */
  clearTopRight?: boolean;
  /** 盤の下側の名前の行の左に出すもの（スマホで今の局面を出す） */
  bottomStart?: ReactNode;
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

/** 局面（Frame）ごとの番号。同じ局面のあいだは同じ番号になる */
const frameIds = new WeakMap<Frame, number>();
let nextFrameId = 1;
function frameId(frame: Frame | null): number {
  if (!frame) return 0;
  let id = frameIds.get(frame);
  if (id === undefined) {
    id = nextFrameId++;
    frameIds.set(frame, id);
  }
  return id;
}

function same(a: SquareRef | null | undefined, b: SquareRef): boolean {
  return !!a && a.file === b.file && a.rank === b.rank;
}

/** 読み上げ用のマスの名前（例: `7六`） */
function spokenSquare({ file, rank }: SquareRef): string {
  return `${file}${RANK_KANJI[rank - 1]}`;
}

/** 読み上げ用の駒の名前（例: `先手の歩`） */
function spokenPiece(piece: BoardPiece): string {
  const name = piece.type === PieceType.KING ? "玉" : standardPieceName(piece.type);
  return `${SIDE_LABEL[piece.side]}の${name}`;
}

const TONE_OUTLINE = {
  game: "outline-board-line",
  variation: "outline-variation",
  pv: "outline-pv",
  edit: "outline-primary",
} as const;

export function ShogiBoard({
  frame,
  players,
  flipped,
  label,
  interaction = null,
  promotion = null,
  shake = 0,
  toast = null,
  tone = "game",
  clearTopRight = false,
  bottomStart = null,
}: Props) {
  const bottom: Side = flipped ? "gote" : "sente";
  const top: Side = topSide(flipped);
  // 180 度回すと、マスの並びも座標の並びもちょうど逆になる
  const order = flipped ? [...SQUARES.keys()].reverse() : [...SQUARES.keys()];
  const files = flipped ? FILE_DIGITS : [...FILE_DIGITS].reverse();
  const ranks = flipped ? [...RANK_KANJI].reverse() : RANK_KANJI;
  const targets = new Set(interaction?.targets.map(squareIndex));
  const selected = interaction?.selected ?? null;
  const checkedKing =
    frame?.check != null
      ? frame.cells.findIndex((c) => c?.type === PieceType.KING && c.side === frame.check)
      : -1;

  // キーボードでは、盤の中を矢印キーで動く（Tab で止まるのは 1 マスだけ）
  const [focusIndex, setFocusIndex] = useState(() =>
    order.indexOf(squareIndex({ file: 5, rank: 5 })),
  );
  const gridRef = useRef<HTMLDivElement>(null);
  // 矢印キーで盤の中を動くのは、Tab で盤に入ったときだけ（押して選んだあとは、矢印キーで手数を動かす）
  const keyboardNav = useRef(false);
  const lastPointer = useRef(0);

  // 揺らすたびにアニメーションをやり直す
  const [shaking, setShaking] = useState(false);
  const lastShake = useRef(shake);
  useEffect(() => {
    if (shake === lastShake.current) return;
    lastShake.current = shake;
    setShaking(false);
    const raf = requestAnimationFrame(() => setShaking(true));
    const timer = setTimeout(() => setShaking(false), 450);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [shake]);

  const onGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!keyboardNav.current || e.altKey || e.ctrlKey || e.metaKey) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[e.key];
    if (delta === undefined) return;
    const next = focusIndex + delta;
    const rowChange = Math.floor(next / 9) !== Math.floor(focusIndex / 9);
    if (next < 0 || next > 80 || (Math.abs(delta) === 1 && rowChange)) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    setFocusIndex(next);
    gridRef.current?.querySelectorAll<HTMLElement>("[data-square]")[next]?.focus();
  };

  const promotionStyle = promotion ? popoverPosition(promotion.square, flipped) : null;

  // 1 手進めたときは、直前の手の駒を元のマスから動かして見せる（戻ったときや手を飛ばしたときは動かさない）。
  // 局面ごとに番号を付け、動かすときは駒の要素を作り直してアニメーションをやり直す
  const prevFrame = useRef<Frame | null>(null);
  const shownFrame = useRef<Frame | null>(frame);
  if (shownFrame.current !== frame) {
    prevFrame.current = shownFrame.current;
    shownFrame.current = frame;
  }
  const motion = moveAnimation(prevFrame.current, frame, flipped);
  const motionKey = motion ? frameId(frame) : 0;

  return (
    // 対局者の名前は盤の上（左寄せ）と下（右寄せ）に置く。
    // 持ち駒は、広い画面では盤の左右に縦に（上側は左の列に上から、下側は右の列に下から）、
    // スマホでは盤の幅を広く使うため、盤の上と下に横に（上側は右から、下側は左から）並べる。
    // どちらも盤を 180 度回すとちょうど入れ替わる
    <div className="board-fit grid w-full gap-1 select-none md:gap-1.5">
      <PlayerBar
        side={top}
        frame={frame}
        player={players[top]}
        className={clearTopRight ? "max-md:mr-13" : ""}
      />

      <div className="grid gap-y-1 md:grid-cols-[minmax(1.75rem,1fr)_minmax(0,10fr)_minmax(1.75rem,1fr)] md:gap-x-1.5">
        <HandColumn side={top} frame={frame} upsideDown interaction={interaction} />

        <div className="grid min-w-0 grid-cols-[1fr_0.9rem] grid-rows-[1.1rem_auto] gap-x-1 md:grid-cols-[1fr_1.1rem]">
          <div
            className="grid grid-cols-9 px-1.5 text-center text-[0.62rem] leading-[1.1rem] font-bold text-ink-soft md:text-[0.72rem]"
            aria-hidden="true"
          >
            {files.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
          <div />
          <div className="relative">
            <div
              ref={gridRef}
              role={interaction ? "group" : "img"}
              aria-label={label}
              onKeyDown={interaction ? onGridKeyDown : undefined}
              onPointerDownCapture={() => {
                lastPointer.current = Date.now();
                keyboardNav.current = false;
              }}
              className={`@container relative grid grid-cols-9 rounded-lg border-[6px] border-board bg-board shadow-[var(--shadow-pop)] outline-2 -outline-offset-1 transition-[outline-color] ${TONE_OUTLINE[tone]} ${
                shaking ? "motion-safe:animate-shake" : ""
              }`}
            >
              {order.map((i, displayIndex) => {
                const sq = SQUARES[i];
                const piece = frame?.cells[i] ?? null;
                const isTo = same(frame?.lastMove?.to, sq);
                const isFrom = same(frame?.lastMove?.from, sq);
                const isSelected = selected?.kind === "square" && same(selected.square, sq);
                const isTarget = targets.has(i);
                const isChecked = i === checkedKing;
                const upsideDown = piece !== null && piece.side === top;
                const look: PieceLook | null = piece && {
                  label: piece.label,
                  promoted: piece.promoted,
                  upsideDown,
                };
                const source: BoardSource = { kind: "square", square: sq };
                const background = isSelected
                  ? "bg-primary/40"
                  : isChecked
                    ? "bg-blunder/45"
                    : isTo
                      ? "bg-last-move/25"
                      : isFrom
                        ? "bg-last-move/10"
                        : "";
                const moving = isTo && motion !== null;
                // 直前の手の印: 動かした先は朱色の枠、元のマスは点線の枠（色だけに頼らない）
                const lastMark = (isTo || isFrom) && !isSelected && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute ${
                      isTo
                        ? "inset-0 border-[3px] border-last-move"
                        : "inset-[12%] rounded-sm border-2 border-dashed border-last-move"
                    }`}
                  />
                );
                const cellClass = `relative grid aspect-[1/1.1] place-items-center border-board-line not-nth-[9n]:border-r not-nth-[n+73]:border-b ${background}`;
                const pieceNode = piece && (
                  <span
                    key={moving ? `move-${motionKey}` : "piece"}
                    className={`pointer-events-none relative z-[1] koma h-[90%] w-[84%] text-[calc(100cqi/9*0.5)] transition-[translate,scale] duration-150 ${upsideDown ? "rotate-180" : ""} ${piece.promoted ? "text-koma-red" : ""} ${isSelected ? "motion-safe:-translate-y-[6%] motion-safe:scale-105" : ""} ${moving ? (motion.kind === "slide" ? "z-[2] motion-safe:animate-move-in" : "motion-safe:animate-drop-in") : ""}`}
                    style={
                      moving && motion.kind === "slide"
                        ? ({
                            "--from-x": `calc(${motion.dx} * 100cqi / 9)`,
                            "--from-y": `calc(${motion.dy} * 100cqi / 9 * 1.1)`,
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    <span className="pt-[10%]">{piece.label}</span>
                  </span>
                );
                const marker = isTarget && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute motion-safe:animate-fade-in ${
                      piece
                        ? "inset-[6%] rounded-md border-[3px] border-primary/75"
                        : "size-[26%] rounded-full bg-primary/55"
                    }`}
                  />
                );
                if (!interaction || !frame) {
                  return (
                    <div key={i} className={cellClass}>
                      {lastMark}
                      {pieceNode}
                    </div>
                  );
                }
                const states = [
                  isSelected && "選択中",
                  isTarget && (piece ? "取れます" : "動かせます"),
                  isTo && "直前の手",
                  isChecked && "王手",
                ].filter(Boolean);
                const dragProps = look ? interaction.drag(source, look) : {};
                return (
                  <button
                    key={i}
                    type="button"
                    data-square=""
                    data-drop={dropValue(source)}
                    tabIndex={displayIndex === focusIndex ? 0 : -1}
                    aria-label={`${spokenSquare(sq)} ${piece ? spokenPiece(piece) : "空き"}${states.length ? `（${states.join("・")}）` : ""}`}
                    aria-pressed={isSelected}
                    onFocus={() => {
                      setFocusIndex(displayIndex);
                      if (Date.now() - lastPointer.current > 500) keyboardNav.current = true;
                    }}
                    onClick={() => {
                      if (interaction.consumeClick()) interaction.onTap(source);
                    }}
                    className={`${cellClass} cursor-pointer outline-none focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-primary focus-visible:ring-inset ${
                      "onPointerDown" in dragProps ? "touch-none" : ""
                    }`}
                    {...dragProps}
                  >
                    {lastMark}
                    {pieceNode}
                    {marker}
                  </button>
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

            {promotion && promotionStyle && (
              <PromotionPopover prompt={promotion} style={promotionStyle} />
            )}

            <div
              aria-live="polite"
              className="pointer-events-none absolute inset-x-0 bottom-[8%] flex justify-center px-3"
            >
              {toast && (
                <p className="rounded-full bg-ink/88 px-3.5 py-1.5 text-center text-[0.82rem] font-extrabold text-bg shadow-[var(--shadow-pop)] motion-safe:animate-fade-in">
                  {toast}
                </p>
              )}
            </div>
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

        <HandColumn side={bottom} frame={frame} interaction={interaction} />
      </div>

      <div className="flex min-w-0 items-center gap-2">
        {bottomStart && <div className="min-w-0 flex-1 md:hidden">{bottomStart}</div>}
        <PlayerBar
          side={bottom}
          frame={frame}
          player={players[bottom]}
          alignEnd
          className={
            bottomStart ? "flex-1 max-md:max-w-[45%] max-md:flex-none max-md:shrink-0" : "flex-1"
          }
        />
      </div>
    </div>
  );
}

/** 吹き出しの位置（マスの上に出す。上の 2 段は下に出す。盤の端ではみ出さないようにする） */
function popoverPosition(square: SquareRef, flipped: boolean) {
  const col = flipped ? square.file - 1 : 9 - square.file;
  const row = flipped ? 9 - square.rank : square.rank - 1;
  const left = Math.max(17, Math.min(83, ((col + 0.5) / 9) * 100));
  const below = row < 2;
  return {
    left: `${left}%`,
    top: below ? `${((row + 1) / 9) * 100}%` : `${(row / 9) * 100}%`,
    below,
  };
}

function PromotionPopover({
  prompt,
  style,
}: {
  prompt: PromotionPrompt;
  style: { left: string; top: string; below: boolean };
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  const choice =
    "grid min-h-14 min-w-18 cursor-pointer whitespace-nowrap place-items-center gap-0.5 rounded-xl px-2.5 py-1.5 font-heading font-black transition hover:bg-tint focus-visible:bg-tint";
  return (
    <div
      role="dialog"
      aria-label={`${spokenSquare(prompt.square)}で成りますか`}
      className={`absolute z-30 flex -translate-x-1/2 gap-1 rounded-2xl border-[1.5px] border-line-strong bg-surface p-1.5 shadow-[var(--shadow-pop)] motion-safe:animate-pop-in ${
        style.below ? "mt-1.5" : "-mt-1.5 -translate-y-full"
      }`}
      style={{ left: style.left, top: style.top }}
    >
      <button ref={first} type="button" className={choice} onClick={() => prompt.onChoose(true)}>
        <span className="koma h-9 w-8 text-[19px] text-koma-red" aria-hidden="true">
          <span className="pt-[10%]">{prompt.promoted}</span>
        </span>
        <span className="text-[0.8rem]">成る</span>
      </button>
      <button type="button" className={choice} onClick={() => prompt.onChoose(false)}>
        <span className="koma h-9 w-8 text-[19px]" aria-hidden="true">
          <span className="pt-[10%]">{prompt.plain}</span>
        </span>
        <span className="text-[0.8rem]">成らない</span>
      </button>
    </div>
  );
}

/** 対局者の名前の行（先手・後手の印・名前・段級・あなた・手番か王手） */
function PlayerBar({
  side,
  frame,
  player,
  alignEnd = false,
  className = "",
}: {
  side: Side;
  frame: Frame | null;
  player: BoardPlayer;
  /** 右に寄せる（盤の下側の対局者） */
  alignEnd?: boolean;
  className?: string;
}) {
  const toMove = frame?.toMove === side;
  const checked = frame?.check === side;
  return (
    <div
      className={`flex h-8 min-w-0 items-center gap-1.5 overflow-hidden text-[0.85rem] font-extrabold md:h-9 md:text-[0.9rem] ${alignEnd ? "justify-end" : ""} ${className}`}
    >
      <span
        className={side === "sente" ? "text-ink" : "text-ink-soft"}
        aria-label={SIDE_LABEL[side]}
      >
        {SIDE_MARK[side]}
      </span>
      <span className="truncate">{player.name}</span>
      {player.rank && (
        <span className="shrink-0 text-[0.78rem] font-bold text-ink-soft">{player.rank}</span>
      )}
      {player.isMe && <MeTag />}
      {checked ? (
        <span className="shrink-0 rounded-full bg-blunder px-1.5 text-[0.7rem] leading-[1.45rem] font-black text-on-blunder">
          王手
        </span>
      ) : (
        toMove && (
          <span className="shrink-0 rounded-full bg-primary-soft px-1.5 text-[0.7rem] leading-[1.45rem] font-black text-primary-ink">
            手番
          </span>
        )
      )}
    </div>
  );
}

/**
 * 盤の横に縦に並べる持ち駒（駒台）。盤の上側の対局者のものは上から、下側のものは下から並べる。
 * 駒の大きさは列の幅（盤のマスとほぼ同じ）に合わせる
 */
function HandColumn({
  side,
  frame,
  upsideDown = false,
  interaction,
}: {
  side: Side;
  frame: Frame | null;
  /** 盤の上側の対局者。盤上の駒と同じく、持ち駒も逆さに描き、上から並べる */
  upsideDown?: boolean;
  interaction: BoardInteraction | null;
}) {
  const hand: HandPiece[] = frame?.hands[side] ?? [];
  const toMove = frame?.toMove === side;
  const spoken = hand.length
    ? hand.map((p) => `${p.label}${p.count > 1 ? p.count : ""}`).join(" ")
    : "なし";
  const editing = interaction?.editing ?? false;
  const selected = interaction?.selected;

  return (
    // 広い画面では、上の 1.1rem（盤の上の筋の数字の行）を空けて、駒台の上の端を盤の上の端にそろえる。
    // 駒の大きさは、この箱の幅（広い画面では列の幅、スマホでは盤の幅の 1/9）から決める
    <div className={`@container grid min-w-0 md:pt-[1.1rem]`}>
      <div
        data-drop={dropValue({ kind: "hand", side })}
        onClick={(e) => {
          // 駒のないところを押したときだけ（駒のボタンは自分で処理する）
          if (interaction?.onTapHandArea && !(e.target as HTMLElement).closest("button")) {
            interaction.onTapHandArea(side);
          }
        }}
        role="group"
        aria-label={`${SIDE_LABEL[side]}の持ち駒: ${spoken}`}
        className={`flex min-w-0 gap-0.5 rounded-lg border-[1.5px] bg-tint max-md:min-h-[calc(100cqi/9*1.1+0.5rem)] max-md:items-center max-md:px-1 md:flex-col md:items-stretch md:py-1 ${
          upsideDown ? "max-md:justify-end md:justify-start" : "justify-start md:justify-end"
        } ${toMove ? "border-primary/45" : "border-transparent"} ${
          editing && selected ? "border-dashed border-primary/60" : ""
        }`}
      >
        {hand.length === 0 ? (
          <span className="self-center px-1 text-[0.68rem] text-ink-soft md:[writing-mode:vertical-rl]">
            なし
          </span>
        ) : (
          hand.map((p) => (
            <HandPieceButton
              key={p.type}
              side={side}
              piece={p}
              upsideDown={upsideDown}
              interaction={interaction}
            />
          ))
        )}
      </div>
    </div>
  );
}

function HandPieceButton({
  side,
  piece,
  upsideDown,
  interaction,
}: {
  side: Side;
  piece: HandPiece;
  upsideDown: boolean;
  interaction: BoardInteraction | null;
}): ReactNode {
  const body = (
    <>
      <span
        className={`pointer-events-none koma h-[90%] w-[84%] text-[calc(var(--slot)*0.5)] ${upsideDown ? "rotate-180" : ""}`}
      >
        <span className="pt-[10%]">{piece.label}</span>
      </span>
      {piece.count > 1 && (
        <span className="pointer-events-none absolute right-0 bottom-0 z-10 h-[min(1.0625rem,calc(var(--slot)*0.5))] min-w-[min(1.0625rem,calc(var(--slot)*0.5))] rounded-full bg-ink px-[min(0.25rem,calc(var(--slot)*0.08))] text-center text-[min(0.68rem,calc(var(--slot)*0.36))] leading-[min(1.0625rem,calc(var(--slot)*0.5))] font-black text-bg">
          {piece.count}
        </span>
      )}
    </>
  );
  if (!interaction) {
    return (
      <span className="relative grid aspect-[1/1.1] w-(--slot) shrink-0 place-items-center [--slot:calc(100cqi-3px)] max-md:[--slot:calc((100cqi-0.5rem)/9)]">
        {body}
      </span>
    );
  }
  const source: BoardSource = { kind: "hand", side, piece: piece.type };
  const isSelected =
    interaction.selected?.kind === "hand" &&
    interaction.selected.side === side &&
    interaction.selected.piece === piece.type;
  const dragProps = interaction.drag(source, { label: piece.label, promoted: false, upsideDown });
  return (
    <button
      type="button"
      aria-label={`${SIDE_LABEL[side]}の持ち駒の${standardPieceName(piece.type)}（${piece.count}枚）${isSelected ? "・選択中" : ""}`}
      aria-pressed={isSelected}
      onClick={() => {
        if (interaction.consumeClick()) interaction.onTap(source);
      }}
      // --slot は 1 枠の幅（広い画面では列の幅、スマホでは盤の 1 マスの幅）
      className={`relative grid aspect-[1/1.1] w-(--slot) shrink-0 cursor-pointer place-items-center rounded-md transition [--slot:calc(100cqi-3px)] max-md:[--slot:calc((100cqi-0.5rem)/9)] ${
        isSelected ? "bg-primary/30 ring-2 ring-primary" : "hover:bg-board/40"
      } ${"onPointerDown" in dragProps ? "touch-none" : ""}`}
      {...dragProps}
    >
      {body}
    </button>
  );
}
