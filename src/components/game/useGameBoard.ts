/**
 * 対局のページの盤の状態（本譜・分岐・読み筋・編集）と、盤を押したり駒を動かしたりしたときの動き。
 * 決まりや手順の扱いは src/shogi（play.ts・board-view.ts・editor.ts）に任せ、ここではつなぐだけにする。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { PieceType, Position, promotedPieceType, Square, standardPieceName } from "tsshogi";
import type { CurrentTarget } from "../../analysis/runner";
import {
  adoptPv,
  branchPv,
  analysisSpot,
  closePv,
  discardVariation,
  goToMainPly,
  goToPvIndex,
  goToVariationIndex,
  INITIAL_VIEW,
  isPlayableMainPly,
  openPv,
  playMove,
  resumeVariation,
  returnToMain,
  shownLine,
  startEditedVariation,
  step,
  stepToEnd,
  variationLine,
  type BoardView,
} from "../../shogi/board-view";
import {
  changeHand,
  cyclePiece,
  EDIT_PRESETS,
  flipOwner,
  moveEditPiece,
  setSideToMove,
  togglePromotion,
  validateEdit,
  type BoxPieceType,
  type EditPreset,
  type EditSource,
  type EditTarget,
} from "../../shogi/editor";
import type { KifRecord } from "../../shogi/kif";
import { lineTexts, lineUsiPosition, playLine, sfenKey, type Line } from "../../shogi/line";
import {
  createMove,
  isOwnPiece,
  legalTargets,
  promotionChoice,
  type HandPieceType,
  type MoveSource,
} from "../../shogi/play";
import { pvTextsOnLine } from "../../shogi/pv";
import {
  pieceLabel,
  positionFrame,
  sideOf,
  type Frame,
  type Replay,
  type SquareRef,
} from "../../shogi/replay";
import type { Side } from "../../shogi/types";
import { usiMoves } from "../../shogi/usi";
import type { BoardInteraction, PromotionPrompt } from "../shogi/ShogiBoard";
import type { BoardSource, DropTarget, PieceLook } from "../shogi/types";
import { usePieceDrag } from "../shogi/usePieceDrag";

/** お知らせを出しておく時間（ミリ秒） */
const TOAST_MS = 1800;

/** ドラッグできるもの。盤上・持ち駒に加えて、編集のときは駒箱の駒 */
export type DragSource = BoardSource | { kind: "box"; piece: BoxPieceType; side: Side };

export type EditorState = {
  sfen: string;
  /** 元に戻すための、前の局面（新しいものが最後） */
  history: string[];
  selected: EditSource | null;
  /** 駒箱から置く駒の持ち主 */
  placeSide: Side;
  /** 編集を始めたときの局面（変えていなければ、完了しても分岐にしない） */
  startSfen: string;
  /** 編集を始めたときの本譜の手数 */
  startPly: number;
  /** 完了できなかった理由 */
  errors: string[];
  /** 編集を始める前の盤の表示（読み筋を見ていたなら読み筋のまま）。何も変えずに終えたら戻す */
  viewBefore: BoardView;
};

/** 解析の欄に渡す、今の局面（読み筋を見ているときも、読んだ局面） */
export type AnalysisPosition = {
  /** 今の局面の解析の対象。読めない局面（編集中・玉のない局面）なら null */
  target: CurrentTarget | null;
  /** 読めない理由（target が null のとき） */
  unavailable: string | null;
  /** 本譜の局面なら手数、分岐なら null */
  ply: number | null;
  line: Line;
  origin: number;
};

function sameSource(a: DragSource | EditSource | null, b: DragSource | EditSource): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === "square" && b.kind === "square")
    return a.square.file === b.square.file && a.square.rank === b.square.rank;
  if (a.kind === "hand" && b.kind === "hand") return a.side === b.side && a.piece === b.piece;
  if (a.kind === "box" && b.kind === "box") return a.piece === b.piece && a.side === b.side;
  return false;
}

/** 盤で押したものを、指し手の「どこから」にする */
function toMoveSource(source: BoardSource): MoveSource {
  return source.kind === "square"
    ? source
    : { kind: "hand", side: source.side, piece: source.piece as HandPieceType };
}

function toEditSource(source: DragSource): EditSource {
  if (source.kind === "hand") return { ...source, piece: source.piece as HandPieceType };
  return source;
}

const SIDE_NAME: Record<Side, string> = { sente: "☗先手", gote: "☖後手" };

export function useGameBoard({
  record,
  replay,
  flipped,
}: {
  record: KifRecord | null;
  replay: Replay | null;
  flipped: boolean;
}) {
  const main = useMemo<Line | null>(
    () => (record ? { rootSfen: record.initialPosition.sfen, moves: usiMoves(record) } : null),
    [record],
  );
  const [view, setViewState] = useState<BoardView>(INITIAL_VIEW);
  // 駒をドラッグして指した直後の局面。駒はもう先のマスまで持っていってあるので、直前の手の駒を動かして見せない
  const [droppedView, setDroppedView] = useState<BoardView | null>(null);
  const [selected, setSelected] = useState<BoardSource | null>(null);
  const [promotion, setPromotion] = useState<{ source: MoveSource; to: SquareRef } | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null);
  const [shake, setShake] = useState(0);
  const toastId = useRef(0);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const notify = (message: string, wobble = false) => {
    toastId.current += 1;
    setToast({ message, id: toastId.current });
    if (wobble) setShake((n) => n + 1);
  };

  /** 見ている局面を変える（選んだ駒と成りの問い合わせは閉じる） */
  const setView = (next: BoardView) => {
    setViewState(next);
    setSelected(null);
    setPromotion(null);
  };

  const shown = useMemo(() => (main ? shownLine(view, main) : null), [view, main]);

  // 盤で指せる局面か（反則で終わった対局の、反則手のあとの局面は指せない。board-view.ts の isPlayableMainPly）
  const playable = useMemo(
    () =>
      editor !== null ||
      view.inVariation ||
      view.pv !== null ||
      !main ||
      isPlayableMainPly(main, view.mainPly),
    [editor, view.inVariation, view.pv, main, view.mainPly],
  );

  // 見ている局面（tsshogi）と、表示用のデータ
  const current = useMemo((): { position: Position; frame: Frame } | null => {
    if (editor) {
      const position = Position.newBySFEN(editor.sfen) ?? new Position();
      return { position, frame: positionFrame(position, null) };
    }
    if (!main || !replay || !shown) return null;
    const { position, played } = playLine(shown.line, shown.ply);
    const onMain = !view.inVariation && !view.pv;
    // 本譜は作っておいた局面を使う（手数の数え方・印を本譜の再生とそろえる）
    const frame = onMain ? (replay.frames[view.mainPly] ?? null) : null;
    return { position, frame: frame ?? positionFrame(position, played.at(-1) ?? null) };
  }, [editor, main, replay, shown, view.inVariation, view.pv, view.mainPly]);

  const position = current?.position ?? null;

  // 分岐の指し手を日本語で（分岐の手前の手を直前の手として `同` を付ける）
  const variation = view.variation;
  const variationTexts = useMemo(
    () => (variation ? lineTexts(variationLine(variation), variation.base.length) : []),
    [variation],
  );

  const pvTexts = useMemo(
    () => (view.pv && shown ? pvTextsOnLine(shown.line, shown.origin, view.pv.moves) : []),
    [view.pv, shown],
  );

  // 解析する局面（読み筋を見ているときは、読んだ局面のまま）
  const analysis = useMemo((): AnalysisPosition | null => {
    if (!main || !shown) return null;
    const base = { line: shown.line, origin: shown.origin };
    if (editor) {
      return { ...base, target: null, unavailable: "編集中は解析を止めています", ply: null };
    }
    const spot = analysisSpot(view, main);
    if (spot.kind === "unavailable") {
      const unavailable =
        spot.reason === "illegal"
          ? "反則の手のあとの局面は解析しません"
          : "玉が両方ともそろっていない局面は解析しません";
      return { ...base, target: null, unavailable, ply: null };
    }
    if (spot.kind === "main") {
      return { ...base, target: { kind: "ply", ply: spot.ply }, unavailable: null, ply: spot.ply };
    }
    const { line, n } = spot;
    const at = playLine(line, n).position;
    return {
      line,
      origin: n,
      target: {
        kind: "position",
        key: sfenKey(at.sfen),
        position: lineUsiPosition(line, n),
        side: sideOf(at.color),
      },
      unavailable: null,
      ply: null,
    };
  }, [main, shown, editor, view]);

  // 盤で指す
  const targets = useMemo(() => {
    if (editor || !position || !selected) return [];
    return legalTargets(position, toMoveSource(selected));
  }, [editor, position, selected]);

  const commit = (source: MoveSource, to: SquareRef, promote: boolean, byDrag = false) => {
    if (!main || !position) return;
    const move = createMove(position, source, to, promote);
    const next = move && playMove(view, main, move.usi);
    if (!next) {
      notify("その手は指せません", true);
      setSelected(null);
      return;
    }
    setView(next);
    setDroppedView(byDrag ? next : null);
  };

  const attemptMove = (source: BoardSource, to: SquareRef, byDrag = false) => {
    if (!position) return;
    const from = toMoveSource(source);
    const choice = promotionChoice(position, from, to);
    if (choice === null) {
      notify(isOwnPiece(position, from) ? "そこには動かせません" : "その駒は動かせません", true);
      setSelected(null);
      return;
    }
    if (choice === "optional") {
      setSelected(source);
      setPromotion({ source: from, to });
      return;
    }
    commit(from, to, choice === "must", byDrag);
  };

  const tapPlay = (source: BoardSource) => {
    if (!position) return;
    if (promotion) {
      setPromotion(null);
      setSelected(null);
      return;
    }
    const own = isOwnPiece(position, toMoveSource(source));
    if (selected) {
      if (sameSource(selected, source)) {
        setSelected(null);
        return;
      }
      if (own) {
        setSelected(source);
        return;
      }
      if (source.kind === "square") {
        attemptMove(selected, source.square);
        return;
      }
      setSelected(null);
      return;
    }
    if (own) {
      setSelected(source);
      if (legalTargets(position, toMoveSource(source)).length === 0) {
        notify("その駒は今は動かせません");
      }
      return;
    }
    const piece = source.kind === "square" ? position.board.at(sqOf(source.square)) : null;
    if (piece || source.kind === "hand") {
      notify(`今は${SIDE_NAME[sideOf(position.color)]}の手番です`);
    }
  };

  // 盤面の編集
  const applyEdit = (next: string | null, message = "そこには置けません") => {
    if (!editor) return;
    if (next === null) {
      notify(message, true);
      setEditor({ ...editor, selected: null });
      return;
    }
    setEditor({
      ...editor,
      sfen: next,
      history: [...editor.history, editor.sfen],
      selected: null,
      errors: [],
    });
  };

  const editMove = (source: EditSource, target: EditTarget) => {
    if (!editor) return;
    if (source.kind === "hand" && target.kind === "hand" && source.side === target.side) {
      // 同じ持ち駒の欄へ戻しただけなら何も変えない
      setEditor({ ...editor, selected: null });
      return;
    }
    const message =
      target.kind === "hand" && source.kind === "square" ? "玉は持ち駒にできません" : undefined;
    applyEdit(moveEditPiece(editor.sfen, source, target), message);
  };

  const tapEdit = (source: DragSource) => {
    if (!editor || !position) return;
    const sel = editor.selected;
    if (!sel) {
      const hasPiece = source.kind !== "square" || position.board.at(sqOf(source.square)) !== null;
      if (hasPiece) setEditor({ ...editor, selected: toEditSource(source) });
      return;
    }
    if (sameSource(sel, source)) {
      // 選んだ駒をもう一度押すと、成り → 相手の駒 → 相手の成り → 元 の順に変える
      if (source.kind === "square") {
        const next = cyclePiece(editor.sfen, source.square);
        if (next) {
          setEditor({
            ...editor,
            sfen: next,
            history: [...editor.history, editor.sfen],
            errors: [],
          });
        }
      } else {
        setEditor({ ...editor, selected: null });
      }
      return;
    }
    if (source.kind === "box") {
      setEditor({ ...editor, selected: source });
      return;
    }
    if (source.kind === "square") {
      editMove(sel, { kind: "square", square: source.square });
      return;
    }
    if (sel.kind === "hand" && sel.side === source.side) {
      setEditor({ ...editor, selected: toEditSource(source) });
      return;
    }
    editMove(sel, { kind: "hand", side: source.side });
  };

  const tap = (source: DragSource) => {
    if (editor) tapEdit(source);
    else if (source.kind !== "box") tapPlay(source);
  };

  const drag = usePieceDrag<DragSource>({
    onStart: (source) => {
      if (editor) {
        setEditor((e) => e && { ...e, selected: toEditSource(source) });
        return;
      }
      if (source.kind === "box") return;
      setPromotion(null);
      setSelected(source);
    },
    onDrop: (source, target: DropTarget | null) => {
      if (editor) {
        const sameHand =
          target?.kind === "hand" && source.kind === "hand" && source.side === target.side;
        if (!target || sameHand) {
          // 盤の外で離した・同じ持ち駒の欄へ戻したなら、何も変えずに選択を外す
          setEditor((e) => e && { ...e, selected: null });
          return;
        }
        if (!(target.kind === "square" && sameSource(source, target))) {
          editMove(toEditSource(source), target);
        }
        return;
      }
      if (source.kind === "box") return;
      if (target?.kind !== "square") {
        setSelected(null);
        return;
      }
      if (sameSource(source, target)) return; // 元のマスに戻したら、選んだままにする
      attemptMove(source, target.square, true);
    },
  });

  const canDrag = (source: BoardSource): boolean => {
    if (!position) return false;
    if (editor) return true;
    return isOwnPiece(position, toMoveSource(source));
  };

  // 指せない局面では、盤を押しても何もしない（指せる先の印も出さない）
  const interaction: BoardInteraction | null =
    current && playable
      ? {
          selected: editor ? editSelectionOnBoard(editor.selected) : selected,
          targets,
          onTap: tap,
          onTapHandArea: editor
            ? (side) => {
                if (editor.selected) editMove(editor.selected, { kind: "hand", side });
              }
            : undefined,
          drag: (source, look: PieceLook) => drag.handlers(source, look, canDrag(source)),
          consumeClick: drag.consumeClick,
          editing: editor !== null,
        }
      : null;

  const promotionPrompt: PromotionPrompt | null =
    promotion && position ? promptFor(position, promotion, commit) : null;

  /** Esc で閉じる順（成りの問い合わせ → 選んだ駒 → 編集 → 読み筋） */
  const escape = (): boolean => {
    if (promotion) {
      setPromotion(null);
      setSelected(null);
      return true;
    }
    if (editor?.selected) {
      setEditor({ ...editor, selected: null });
      return true;
    }
    if (selected) {
      setSelected(null);
      return true;
    }
    if (editor) {
      setEditor(null);
      return true;
    }
    if (view.pv) {
      setView(closePv(view));
      return true;
    }
    return false;
  };

  const editorActions = {
    start: () => {
      if (!position || !playable) return;
      const sfen = position.getSFEN(1);
      setPromotion(null);
      setSelected(null);
      const viewBefore = view;
      setViewState((v) => closePv(v));
      setEditor({
        viewBefore,
        sfen,
        history: [],
        selected: null,
        placeSide: "sente",
        startSfen: sfen,
        startPly: view.inVariation && view.variation ? view.variation.branchPly : view.mainPly,
        errors: [],
      });
    },
    cancel: () => {
      if (editor) setViewState(editor.viewBefore);
      setEditor(null);
    },
    finish: () => {
      if (!editor) return;
      const result = validateEdit(editor.sfen);
      if (!result.ok) {
        setEditor({ ...editor, errors: result.errors, selected: null });
        notify("この局面にはできません", true);
        return;
      }
      setEditor(null);
      if (sfenKey(editor.sfen) === sfenKey(editor.startSfen)) {
        setViewState(editor.viewBefore);
        return;
      }
      setView(startEditedVariation(view, editor.sfen, editor.startPly));
      if (result.warnings.length > 0) notify(result.warnings[0]);
    },
    undo: () => {
      if (!editor || editor.history.length === 0) return;
      setEditor({
        ...editor,
        sfen: editor.history[editor.history.length - 1],
        history: editor.history.slice(0, -1),
        selected: null,
        errors: [],
      });
    },
    preset: (preset: EditPreset) => applyEdit(EDIT_PRESETS[preset]),
    setTurn: (side: Side) => {
      if (editor) applyEdit(setSideToMove(editor.sfen, side));
    },
    setPlaceSide: (side: Side) => {
      if (!editor) return;
      // 駒箱の駒を選んでいたら、その駒も新しい持ち主で置くようにする（見た目と置く駒をそろえる）
      const sel = editor.selected;
      const selected = sel?.kind === "box" ? { ...sel, side } : sel;
      setEditor({ ...editor, placeSide: side, selected });
    },
    changeHand: (side: Side, piece: HandPieceType, delta: 1 | -1) => {
      if (editor) {
        applyEdit(
          changeHand(editor.sfen, side, piece, delta),
          delta > 0 ? "駒箱にその駒がありません" : "その駒は持っていません",
        );
      }
    },
    togglePromotion: () => {
      if (editor?.selected?.kind !== "square") return;
      const next = togglePromotion(editor.sfen, editor.selected.square);
      if (next) {
        setEditor({ ...editor, sfen: next, history: [...editor.history, editor.sfen], errors: [] });
      } else notify("その駒は成れません");
    },
    flipOwner: () => {
      if (editor?.selected?.kind !== "square") return;
      const next = flipOwner(editor.sfen, editor.selected.square);
      if (next) {
        setEditor({ ...editor, sfen: next, history: [...editor.history, editor.sfen], errors: [] });
      }
    },
    toBox: () => {
      if (editor?.selected && editor.selected.kind !== "box") {
        editMove(editor.selected, { kind: "box" });
      }
    },
    toHand: (side: Side) => {
      if (editor?.selected) editMove(editor.selected, { kind: "hand", side });
    },
    tapBox: (piece: BoxPieceType) => {
      if (editor) tapEdit({ kind: "box", piece, side: editor.placeSide });
    },
  };

  return {
    main,
    view,
    shown,
    frame: current?.frame ?? null,
    /** 今の局面は、盤で駒をドラッグして指した直後のものか（そのときは直前の手の駒を動かして見せない） */
    movedByDrag: droppedView !== null && droppedView === view,
    position,
    /** 盤で指したり編集を始めたりできる局面か（反則手のあとの局面は false） */
    playable,
    interaction,
    promotionPrompt,
    shake,
    toast: toast?.message ?? null,
    variationTexts,
    pvTexts,
    analysis,
    editor,
    editorActions,
    drag,
    escape,
    nav: {
      goToMainPly: (ply: number) => main && setView(goToMainPly(view, main, ply)),
      step: (delta: number) => main && setView(step(view, main, delta)),
      toEnd: (end: "first" | "last") => main && setView(stepToEnd(view, main, end)),
      goToVariationIndex: (index: number) => setView(goToVariationIndex(view, index)),
      returnToMain: () => setView(returnToMain(view)),
      resumeVariation: () => setView(resumeVariation(view)),
      discardVariation: () => setView(discardVariation(view)),
      openPv: (moves: readonly string[], index?: number) => setView(openPv(view, moves, index)),
      goToPvIndex: (index: number) => setView(goToPvIndex(view, index)),
      closePv: () => setView(closePv(view)),
      /** 読み筋をそのまま分岐にして、index 手目まで進んだ局面を見せる（スマホで読み筋を押したとき） */
      branchPv: (moves: readonly string[], index?: number) =>
        main && setView(branchPv(view, main, moves, index ?? 1)),
      /** 見ている読み筋の局面を、そのまま分岐にする */
      adoptPv: () => main && setView(adoptPv(view, main)),
      /** 今の局面で、USI の手を盤で指す（分岐の最後で、解析の最善手を続けて指すのに使う） */
      playUsi: (usi: string) => {
        const next = main && playMove(view, main, usi);
        if (next) setView(next);
        else notify("その手は指せません", true);
      },
    },
    flipped,
  };
}

function sqOf({ file, rank }: SquareRef) {
  return new Square(file, rank);
}

/** 編集で選んだ駒のうち、盤の上に印を付けるもの（駒箱の駒は盤の外に印を付ける） */
function editSelectionOnBoard(selected: EditSource | null): BoardSource | null {
  if (!selected || selected.kind === "box") return null;
  return selected;
}

function promptFor(
  position: Position,
  promotion: { source: MoveSource; to: SquareRef },
  commit: (source: MoveSource, to: SquareRef, promote: boolean) => void,
): PromotionPrompt | null {
  if (promotion.source.kind !== "square") return null;
  const piece = position.board.at(sqOf(promotion.source.square));
  if (!piece) return null;
  const side = sideOf(piece.color);
  return {
    square: promotion.to,
    side,
    plain: pieceLabel(piece.type, side),
    promoted: pieceLabel(promotedPieceType(piece.type), side),
    onChoose: (promote) => commit(promotion.source, promotion.to, promote),
  };
}

/** 持ち駒の名前（読み上げ・ボタン用） */
export function handPieceName(piece: HandPieceType | PieceType.KING): string {
  return piece === PieceType.KING ? "玉" : standardPieceName(piece);
}
