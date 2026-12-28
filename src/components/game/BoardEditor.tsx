import { useMemo } from "react";
import { PieceType, Position, Square } from "tsshogi";
import {
  BOX_PIECE_TYPES,
  boxCounts,
  HAND_PIECE_TYPES,
  sideToMove,
  type BoxPieceType,
} from "../../shogi/editor";
import type { HandPieceType } from "../../shogi/play";
import { colorOf, pieceLabel, sideOf } from "../../shogi/replay";
import type { Side } from "../../shogi/types";
import { dropValue, isUpsideDown, type PieceLook } from "../shogi/types";
import { button } from "../ui";
import { handPieceName, type DragSource, type EditorState } from "./useGameBoard";

const SIDES: readonly Side[] = ["sente", "gote"];
const SIDE_NAME: Record<Side, string> = { sente: "☗先手", gote: "☖後手" };

/** 切り替えのボタン（押している方に色を付ける） */
const toggle =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] px-3.5 font-heading text-[0.85rem] font-black transition aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary not-aria-pressed:border-line-strong not-aria-pressed:bg-surface not-aria-pressed:hover:border-primary";

const small =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] border-line-strong bg-surface font-black text-ink transition enabled:hover:border-primary disabled:cursor-default disabled:opacity-35 pointer-coarse:size-11";

export type EditorActions = {
  undo: () => void;
  preset: (preset: "standard" | "tsume" | "empty") => void;
  setTurn: (side: Side) => void;
  setPlaceSide: (side: Side) => void;
  changeHand: (side: Side, piece: HandPieceType, delta: 1 | -1) => void;
  togglePromotion: () => void;
  flipOwner: () => void;
  toBox: () => void;
  toHand: (side: Side) => void;
  tapBox: (piece: BoxPieceType) => void;
};

/**
 * 盤面の編集の道具（選んだ駒の操作・駒箱・持ち駒・手番・初期配置）。
 * 駒は盤の上でドラッグするか、押してから置きたいところを押して動かす。
 */
export function BoardEditor({
  editor,
  flipped,
  actions,
  drag,
  consumeClick,
}: {
  editor: EditorState;
  /** 盤を反転しているか（駒箱の駒の向きを盤にそろえる） */
  flipped: boolean;
  actions: EditorActions;
  drag: (source: DragSource, look: PieceLook, enabled: boolean) => object;
  consumeClick: () => boolean;
}) {
  const box = useMemo(() => boxCounts(editor.sfen), [editor.sfen]);
  const turn = sideToMove(editor.sfen);
  const hands = useMemo(() => {
    const position = Position.newBySFEN(editor.sfen);
    const counts = (side: Side) =>
      Object.fromEntries(
        HAND_PIECE_TYPES.map((t) => [t, position?.hand(colorOf(side)).count(t) ?? 0]),
      ) as Record<HandPieceType, number>;
    return { sente: counts("sente"), gote: counts("gote") };
  }, [editor.sfen]);
  const selected = editor.selected;
  const onBoard = selected?.kind === "square";
  const selectedPiece = useMemo(() => {
    if (selected?.kind !== "square") return null;
    const position = Position.newBySFEN(editor.sfen);
    const piece = position?.board.at(new Square(selected.square.file, selected.square.rank));
    return piece ? { type: piece.type, side: sideOf(piece.color) } : null;
  }, [selected, editor.sfen]);

  return (
    <section className="grid w-full gap-3 card px-4 pt-3 pb-3.5" aria-labelledby="editor-title">
      <div>
        <h2 id="editor-title" className="text-[0.95rem] font-black">
          盤面の編集
        </h2>
        <p className="text-[0.8rem] text-ink-soft">
          駒はドラッグするか、押してから置きたいマスを押して動かします。選んだ駒をもう一度押すと「成る
          → 相手の駒 → 相手の成り駒」の順に変わります。
        </p>
      </div>

      {editor.errors.length > 0 && (
        <ul
          role="alert"
          className="grid gap-0.5 rounded-xl border-[1.5px] border-primary bg-primary-soft/60 px-3 py-2 text-[0.85rem] font-extrabold text-primary-ink"
        >
          {editor.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-1.5" role="group" aria-labelledby="editor-selected">
        <h3 id="editor-selected" className="text-[0.82rem] font-extrabold text-ink-soft">
          選んだ駒
          <span className="ml-1.5 text-ink">
            {selectedPiece
              ? `${SIDE_NAME[selectedPiece.side]}の${pieceLabel(selectedPiece.type, selectedPiece.side)}`
              : selected?.kind === "hand"
                ? `${SIDE_NAME[selected.side]}の持ち駒の${handPieceName(selected.piece)}`
                : selected?.kind === "box"
                  ? `駒箱の${handPieceName(selected.piece)}（${SIDE_NAME[selected.side]}として置く）`
                  : "なし"}
          </span>
        </h3>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className={button("secondary", "sm")}
            disabled={!onBoard}
            onClick={actions.togglePromotion}
          >
            成る・戻す
          </button>
          <button
            type="button"
            className={button("secondary", "sm")}
            disabled={!onBoard}
            onClick={actions.flipOwner}
          >
            先後を入れ替え
          </button>
          {SIDES.map((side) => (
            <button
              key={side}
              type="button"
              className={button("secondary", "sm")}
              disabled={
                !selected ||
                selectedPiece?.type === PieceType.KING ||
                (selected.kind === "box" && selected.piece === PieceType.KING) ||
                (selected.kind === "hand" && selected.side === side)
              }
              onClick={() => actions.toHand(side)}
            >
              {SIDE_NAME[side]}の持ち駒へ
            </button>
          ))}
          <button
            type="button"
            className={button("secondary", "sm")}
            disabled={!selected || selected.kind === "box"}
            onClick={actions.toBox}
          >
            駒箱へ
          </button>
        </div>
      </div>

      <div
        className="grid gap-1.5 rounded-xl border-[1.5px] border-dashed border-line-strong bg-tint/60 px-2.5 py-2"
        data-drop={dropValue({ kind: "box" })}
        role="group"
        aria-labelledby="editor-box"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="editor-box" className="text-[0.82rem] font-extrabold text-ink-soft">
            駒箱（ここへドラッグすると盤から取り除きます）
          </h3>
          <div className="flex gap-1" role="group" aria-label="駒箱から置く駒の持ち主">
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                className={`${toggle} min-h-10 px-3 text-[0.8rem]`}
                aria-pressed={editor.placeSide === side}
                onClick={() => actions.setPlaceSide(side)}
              >
                {SIDE_NAME[side]}の駒
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {BOX_PIECE_TYPES.map((piece) => {
            const count = box[piece];
            const label = pieceLabel(piece, editor.placeSide);
            const isSelected =
              selected?.kind === "box" &&
              selected.piece === piece &&
              selected.side === editor.placeSide;
            const source: DragSource = { kind: "box", piece, side: editor.placeSide };
            const upsideDown = isUpsideDown(editor.placeSide, flipped);
            const dragProps = drag(source, { label, promoted: false, upsideDown }, count > 0);
            return (
              <button
                key={piece}
                type="button"
                disabled={count === 0}
                aria-pressed={isSelected}
                aria-label={`駒箱の${handPieceName(piece)}（${count}枚）`}
                onClick={() => {
                  if (consumeClick()) actions.tapBox(piece);
                }}
                className={`relative grid h-12 w-10.5 cursor-pointer place-items-center rounded-lg transition disabled:cursor-default disabled:opacity-30 ${
                  isSelected ? "bg-primary/30 ring-2 ring-primary" : "enabled:hover:bg-board/40"
                } ${count > 0 ? "touch-none" : ""}`}
                {...dragProps}
              >
                <span
                  className={`pointer-events-none koma h-9 w-8 text-[18px] ${upsideDown ? "rotate-180" : ""}`}
                >
                  <span className="pt-[10%]">{label}</span>
                </span>
                <span className="pointer-events-none absolute -right-0.5 -bottom-0.5 h-4.25 min-w-4.25 rounded-full bg-ink px-1 text-center text-[0.68rem] leading-4.25 font-black text-bg">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-1.5">
        <h3 className="text-[0.82rem] font-extrabold text-ink-soft">持ち駒</h3>
        {SIDES.map((side) => (
          <div
            key={side}
            className="flex flex-wrap items-center gap-x-2 gap-y-1"
            role="group"
            aria-label={`${SIDE_NAME[side]}の持ち駒`}
          >
            <span className="w-12 shrink-0 text-[0.85rem] font-black">{SIDE_NAME[side]}</span>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {HAND_PIECE_TYPES.map((piece) => {
                const count = hands[side][piece];
                const name = handPieceName(piece);
                return (
                  <span key={piece} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      className={small}
                      disabled={count === 0}
                      onClick={() => actions.changeHand(side, piece, -1)}
                      aria-label={`${SIDE_NAME[side]}の${name}を1枚減らす`}
                    >
                      −
                    </button>
                    <span className="min-w-7 text-center font-heading text-[0.9rem] font-black tabular-nums">
                      {name}
                      <span className="text-[0.78rem] text-ink-soft">{count}</span>
                    </span>
                    <button
                      type="button"
                      className={small}
                      disabled={box[piece] === 0}
                      onClick={() => actions.changeHand(side, piece, 1)}
                      aria-label={`${SIDE_NAME[side]}の${name}を1枚増やす`}
                    >
                      ＋
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1.5" role="group" aria-labelledby="editor-turn">
          <span id="editor-turn" className="text-[0.82rem] font-extrabold text-ink-soft">
            手番
          </span>
          {SIDES.map((side) => (
            <button
              key={side}
              type="button"
              className={toggle}
              aria-pressed={turn === side}
              onClick={() => actions.setTurn(side)}
            >
              {SIDE_NAME[side]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-1.5" role="group" aria-labelledby="editor-presets">
        <h3 id="editor-presets" className="text-[0.82rem] font-extrabold text-ink-soft">
          並べ直す
        </h3>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className={button("secondary", "sm")}
            onClick={() => actions.preset("standard")}
          >
            平手の初期配置
          </button>
          <button
            type="button"
            className={button("secondary", "sm")}
            onClick={() => actions.preset("tsume")}
          >
            詰将棋用（玉だけ）
          </button>
          <button
            type="button"
            className={button("secondary", "sm")}
            onClick={() => actions.preset("empty")}
          >
            盤面クリア
          </button>
        </div>
      </div>
    </section>
  );
}
