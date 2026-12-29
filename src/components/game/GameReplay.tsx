import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { graphData } from "../../analysis/graph";
import type { MoveMark } from "../../analysis/score";
import { useAnalysis } from "../../analysis/useAnalysis";
import { downloadBaseName } from "../../games/labels";
import type { GameDetail } from "../../games/types";
import { exportCsa, exportKif } from "../../shogi/export";
import { parseKif, type KifRecord } from "../../shogi/kif";
import type { GameMeta } from "../../shogi/types";
import { buildReplay, formatElapsed, type Replay } from "../../shogi/replay";
import {
  ChevronFirstIcon,
  ChevronLastIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  EditIcon,
  FlipIcon,
  UndoIcon,
} from "../icons";
import { ShogiBoard, type BoardPlayer } from "../shogi/ShogiBoard";
import { describeScore, winRate, type Score } from "../../analysis/score";
import { SIDE_MARK } from "../../games/labels";
import type { Side } from "../../shogi/types";
import { AnalysisPanel, currentEval } from "./AnalysisPanel";
import { BoardEditor } from "./BoardEditor";
import { MarkBadge } from "./MarkBadge";
import { useGameBoard } from "./useGameBoard";
import { VariationPanel } from "./VariationPanel";
import { button, flatOnMobile, notice } from "../ui";

type Loaded =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; record: KifRecord; meta: GameMeta; replay: Replay };

function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ctrl =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] border-line-strong bg-surface text-ink transition enabled:hover:border-primary enabled:hover:text-primary-ink disabled:cursor-default disabled:opacity-35";
const ctrlMain =
  "grid h-12 w-14 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-on-primary transition enabled:hover:bg-primary-hover disabled:cursor-default disabled:opacity-35 max-md:h-11 max-[400px]:w-12 min-[400px]:w-15";

/** 棋譜の 1 手。指で押す端末では、隣の手を押し間違えないよう高くする */
const moveRow =
  "grid min-h-9.5 w-full cursor-pointer grid-cols-[2.6em_1fr_auto] items-center gap-2 rounded-lg px-2.5 py-1 text-left tabular-nums pointer-coarse:min-h-11 max-md:grid-cols-[1.7em_minmax(0,1fr)_auto] max-md:gap-1.5 max-md:px-1.5";

/** スマホで下の欄に出すもの（広い画面ではすべて並べる） */
type Tab = "moves" | "analysis" | "variation" | "info";

const MODE_CHIP = {
  variation: "bg-variation text-surface",
  pv: "bg-pv text-surface",
  edit: "bg-primary text-on-primary",
} as const;

/**
 * 盤面の再生・盤で指す（分岐）・読み筋・盤面の編集・棋譜・ダウンロード。
 * KIF の読み込みはブラウザだけで行う（サーバーで描くときは空の盤を出す）。
 */
export function GameReplay({
  game,
  aside = null,
  info = null,
}: {
  game: GameDetail;
  /** 右の列（スマホでは下の欄）の一番上に出すもの */
  aside?: ReactNode;
  /**
   * スマホの「情報」の欄に出すもの（対局の情報・一覧へ戻るリンク・削除）。
   * 広い画面ではページが盤の上と下に出すので、ここでは出さない
   */
  info?: { summary: ReactNode; footer: ReactNode } | null;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  // 既定は自分の側を下にする。自分が分からなければ先手を下にする
  const [flipped, setFlipped] = useState(game.mySide === "gote");
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let cancelled = false;
    void parseKif(game.kif).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setLoaded({ status: "error", message: result.error.message });
        return;
      }
      setLoaded({
        status: "ready",
        record: result.record,
        meta: result.meta,
        replay: buildReplay(result.record, game.kif),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [game.kif]);

  const record = loaded.status === "ready" ? loaded.record : null;
  const replay = loaded.status === "ready" ? loaded.replay : null;
  const total = replay ? replay.moves.length : game.moveCount;
  const board = useGameBoard({ record, replay, flipped });
  const { view, editor, nav } = board;
  const ply = view.mainPly;
  const variation = view.variation;
  const inVariation = view.inVariation && variation !== null;
  const mode = editor ? "edit" : view.pv ? "pv" : inVariation ? "variation" : "game";

  const analysis = useAnalysis({
    gameId: game.id,
    movesHash: game.movesHash,
    record,
    replay,
    target: board.analysis?.target ?? null,
  });
  const { evals, deep, sides, moves } = analysis;
  const graph = useMemo(
    () => (evals ? graphData({ pass: evals, deep: deep ?? [], sides, moves }) : null),
    [evals, deep, sides, moves],
  );

  // スマホで下の欄に出すもの。分岐を指し始めたら分岐の欄、読み筋を盤で見始めたら解析の欄に切り替える
  const [tab, setTab] = useState<Tab>("moves");
  const [seenMode, setSeenMode] = useState(mode);
  // 今の mode になったときの分岐（編集を終えたときに、新しい分岐ができたかを見分ける）
  const [seenVariation, setSeenVariation] = useState(variation);
  if (mode !== seenMode) {
    setSeenMode(mode);
    setSeenVariation(variation);
    // 読み筋や編集を閉じて元の分岐に戻っただけなら、見ていた欄のままにする
    // （読み筋から駒を動かしたり、編集を終えたりして新しい分岐ができたときは、分岐の欄に切り替える）
    const back = (seenMode === "pv" || seenMode === "edit") && variation === seenVariation;
    if (mode === "variation" && !back) setTab("variation");
    else if (mode === "pv") setTab("analysis");
  }
  const showVariation = variation !== null && !editor;
  const shownTab: Tab = tab === "variation" && !showVariation ? "moves" : tab;
  const tabs: { id: Tab; label: string }[] = [
    { id: "moves", label: "棋譜" },
    { id: "analysis", label: "解析" },
    ...(showVariation ? [{ id: "variation" as const, label: "分岐" }] : []),
    { id: "info", label: "情報" },
  ];
  /** スマホで、選んでいない欄を隠す（広い画面ではすべて並べる） */
  const panel = (id: Tab) => (shownTab === id ? "" : "max-md:hidden");

  // キーボード: ← → で 1 手ずつ（読み筋・分岐・本譜の、見ているものの中で）、Esc で閉じる
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // ボタンと同じく、棋譜を読み込むまで（読めなかったときも）動かさない
    if (!replay) return;
    const target = e.target as HTMLElement | null;
    // 入力欄やスライダーでは、矢印キーをその部品に任せる
    if (target?.closest("input, textarea, select, [contenteditable]")) return;
    if (e.key === "Escape") {
      if (board.escape()) e.preventDefault();
      return;
    }
    if (editor) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Home") nav.toEnd("first");
    else if (e.key === "End") nav.toEnd("last");
    else if (delta) nav.step(delta);
    else return;
    e.preventDefault();
  };
  // 毎回の描画で最新の状態を見る関数に差し替え、登録は 1 回だけにする
  const onKeyRef = useRef(onKey);
  useEffect(() => {
    onKeyRef.current = onKey;
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // 今の手が見えるよう、棋譜の欄の中だけをスクロールする（ページ全体は動かさない）
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-ply="${ply}"]`);
    if (!list || !row) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: top - list.clientHeight / 2 + row.offsetHeight / 2 });
    }
    // スマホで棋譜の欄を開き直したときも、今の手まで動かす（隠れているあいだは動かせない）
  }, [ply, replay, shownTab]);

  const players: Record<"sente" | "gote", BoardPlayer> = {
    sente: { name: game.senteName, rank: game.senteRank, isMe: game.mySide === "sente" },
    gote: { name: game.goteName, rank: game.goteRank, isMe: game.mySide === "gote" },
  };
  const mainMove = ply > 0 ? replay?.moves[ply - 1] : undefined;
  const fileBase = downloadBaseName(game);

  // 今どこを見ているか（再生の欄と盤の読み上げで使う）
  const status = statusOf();
  function statusOf(): { chip: string | null; where: string; move: string | null } {
    if (editor) return { chip: "編集中", where: "駒を動かして局面を作ります", move: null };
    if (view.pv) {
      const i = view.pv.index;
      return {
        chip: "読み筋",
        where: `${i} / ${board.pvTexts.length}手`,
        move: i > 0 ? (board.pvTexts[i - 1] ?? null) : "読んだ局面",
      };
    }
    if (inVariation && variation) {
      const i = variation.index;
      const n = variation.edited ? i : variation.branchPly + i;
      return {
        chip: "分岐",
        where: i === 0 ? (variation.edited ? "編集した局面" : `本譜${n}手目`) : `${n}手目`,
        move: i > 0 ? (board.variationTexts[i - 1] ?? null) : null,
      };
    }
    return {
      chip: null,
      where: ply === 0 ? "開始局面" : `${ply}手目`,
      move: mainMove?.text ?? null,
    };
  }
  const boardLabel =
    loaded.status !== "ready"
      ? "盤面（読み込み中）"
      : `盤面: ${status.chip ? `${status.chip} ` : ""}${status.where}${status.move ? ` ${status.move} のあと` : ""}`;
  const atEnd = mode === "game" && replay !== null && ply === total;

  // 1 手戻る・進むが押せるか（見ているものの中で）
  const position = view.pv
    ? { index: view.pv.index, last: view.pv.moves.length }
    : inVariation && variation
      ? { index: variation.index, last: variation.moves.length }
      : { index: ply, last: total };
  const canBack = replay !== null && !editor && position.index > 0;
  const canForward = replay !== null && !editor && position.index < position.last;
  const returnLabel = view.pv && inVariation ? "分岐に戻る" : "本譜に戻る";
  // 編集中は ← → と同じく手数を変えない（キャンセルしたら編集を始めた局面に戻るように）
  const selectPly = editor ? null : nav.goToMainPly;

  // スマホでは、盤の下に今の局面の形勢を、再生の操作の欄に印を出す（解析の欄を開かなくても見えるように）
  const now = currentEval(analysis, graph, board.analysis);

  const flipButton = (className: string) => (
    <button
      type="button"
      className={`${ctrl} aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg ${className}`}
      onClick={() => setFlipped((v) => !v)}
      aria-pressed={flipped}
      aria-label="盤を反転"
      title="盤を反転"
    >
      <FlipIcon size={20} />
    </button>
  );
  const editButton = (className: string) => (
    <button
      type="button"
      className={`${ctrl} ${className}`}
      onClick={board.editorActions.start}
      disabled={!replay || !board.playable}
      aria-label="盤面を編集"
      title="盤面を編集"
    >
      <EditIcon size={20} />
    </button>
  );

  /**
   * 今の局面と再生の操作（編集中は編集の操作）。広い画面では盤の下、スマホでは指で押しやすいよう画面の一番下に置く。
   * スマホでは 1 行にまとめる: 最初へ・1 手戻る・今の手（印）・1 手進む・最後へ。
   * 盤の反転と編集は下の欄の切り替えの横に、本譜・分岐に戻るボタンは分岐・解析の欄に置く
   * （編集中は、枠の色と編集の道具の説明で分かるので、今の状態の行を出さずに道具の場所を空ける）。
   * 画面の幅でどちらか一方だけを CSS で出す
   */
  const playbar = (className: string) => (
    <div
      className={`board-fit grid w-full gap-1.5 max-md:max-w-none ${editor ? "" : "max-md:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] max-md:items-center max-md:gap-1"} ${className}`}
    >
      <div
        className={`flex min-h-10 items-center gap-2 md:min-h-11 ${editor ? "max-md:hidden" : "max-md:order-3 max-md:justify-center"}`}
        aria-live="polite"
      >
        <p
          className={`flex min-w-0 flex-1 items-baseline gap-2 font-heading font-black ${editor ? "" : "max-md:flex-wrap max-md:justify-center max-md:gap-x-1.5 max-md:gap-y-0 max-md:text-center max-md:leading-tight"}`}
        >
          {status.chip && (
            <span
              className={`shrink-0 self-center rounded-full px-2 text-[0.75rem] leading-[1.6rem] max-md:leading-[1.3rem] ${MODE_CHIP[mode as keyof typeof MODE_CHIP]}`}
            >
              {status.chip}
            </span>
          )}
          <span className="shrink-0 text-[0.85rem] text-ink-soft max-md:text-[0.78rem]">
            {status.where}
          </span>
          {!editor && now.mark && (
            <span aria-hidden="true" className="shrink-0 self-center md:hidden">
              <MarkBadge mark={now.mark} prefix={`${now.ply}手目は`} className="text-[0.68rem]" />
            </span>
          )}
          <span
            className={`truncate text-[1.05rem] md:text-[1.15rem] ${editor ? "" : "max-md:basis-full max-md:text-[1rem]"}`}
          >
            {status.move ??
              (mode === "game" ? (
                <>
                  <span className={ply === 0 ? "max-md:hidden" : ""}>—</span>
                  {/* スマホでは盤の下に説明を置く場所がないので、開始局面のときだけここで伝える */}
                  {ply === 0 && (
                    <span className="text-[0.7rem] font-bold text-ink-soft md:hidden">
                      駒を動かすと分岐を指せます
                    </span>
                  )}
                </>
              ) : (
                ""
              ))}
          </span>
          {atEnd && replay?.ending && (
            <span className="shrink-0 rounded-full bg-primary-soft px-2.5 text-[0.85rem] text-primary-ink max-md:text-[0.75rem]">
              {replay.ending}
            </span>
          )}
        </p>
        {(mode === "variation" || mode === "pv") && (
          <button
            type="button"
            className={`${button("secondary", "sm")} min-h-10 shrink-0 px-3 md:min-h-11 ${editor ? "" : "max-md:hidden"}`}
            onClick={view.pv ? nav.closePv : nav.returnToMain}
          >
            {returnLabel}
          </button>
        )}
        {mode === "game" && variation && (
          <button
            type="button"
            className={`${button("secondary", "sm")} min-h-10 shrink-0 px-3 text-variation max-md:hidden md:min-h-11`}
            onClick={nav.resumeVariation}
          >
            分岐に戻る
          </button>
        )}
      </div>

      {editor ? (
        <div className="flex items-center justify-center gap-2" role="group" aria-label="編集">
          <button
            type="button"
            className={ctrl}
            onClick={board.editorActions.undo}
            disabled={editor.history.length === 0}
            aria-label="元に戻す"
            title="元に戻す"
          >
            <UndoIcon size={20} />
          </button>
          <button
            type="button"
            className={button("secondary")}
            onClick={board.editorActions.cancel}
          >
            キャンセル
          </button>
          <button type="button" className={button("primary")} onClick={board.editorActions.finish}>
            完了
          </button>
        </div>
      ) : (
        <div
          className="flex items-center justify-center gap-1.5 max-md:contents min-[400px]:gap-2"
          role="group"
          aria-label="再生"
        >
          <button
            type="button"
            className={`${ctrl} max-[400px]:size-10 max-md:order-1`}
            onClick={() => nav.toEnd("first")}
            disabled={!canBack}
            aria-label="最初へ"
            title="最初へ（Home）"
          >
            <ChevronFirstIcon size={22} />
          </button>
          <button
            type="button"
            className={`${ctrlMain} max-md:order-2`}
            onClick={() => nav.step(-1)}
            disabled={!canBack}
            aria-label="1手戻る"
            title="1手戻る（←）"
          >
            <ChevronLeftIcon size={26} />
          </button>
          <button
            type="button"
            className={`${ctrlMain} max-md:order-4`}
            onClick={() => nav.step(1)}
            disabled={!canForward}
            aria-label="1手進む"
            title="1手進む（→）"
          >
            <ChevronRightIcon size={26} />
          </button>
          <button
            type="button"
            className={`${ctrl} max-[400px]:size-10 max-md:order-5`}
            onClick={() => nav.toEnd("last")}
            disabled={!canForward}
            aria-label="最後へ"
            title="最後へ（End）"
          >
            <ChevronLastIcon size={22} />
          </button>
          {flipButton("ml-1 max-md:hidden min-[400px]:ml-2")}
          {editButton("max-md:hidden")}
        </div>
      )}
    </div>
  );

  return (
    // スマホ（縦向き）では、盤・再生の操作・下の欄を縦に並べて画面の高さに収め、下の欄の中だけをスクロールする
    <div className="grid items-start gap-4 max-md:flex max-md:flex-col max-md:items-stretch max-md:gap-2 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-7 phone:min-h-0 phone:flex-1">
      <section
        className={`grid min-w-0 gap-2.5 max-md:-mt-1 max-md:flex max-md:flex-col max-md:gap-1.5 lg:sticky lg:top-19 ${editor ? "phone:min-h-0 phone:flex-1" : "max-md:shrink-0"}`}
        aria-label="盤面"
      >
        <ShogiBoard
          frame={board.frame}
          players={players}
          flipped={flipped}
          label={boardLabel}
          interaction={board.interaction}
          promotion={board.promotionPrompt}
          shake={board.shake}
          toast={board.toast}
          tone={mode}
          clearTopRight
        />
        {board.drag.ghost}

        {loaded.status === "error" && (
          <p
            role="alert"
            className={`w-full px-4 py-3 text-center font-extrabold text-primary-ink ${notice.error}`}
          >
            棋譜を読み込めませんでした（{loaded.message}）
          </p>
        )}

        {playbar("max-md:hidden")}

        {editor ? (
          // スマホでは盤の下の残りの高さに収め、その中でスクロールする
          <div className="min-w-0 phone:min-h-40 phone:flex-1 phone:overflow-y-auto phone:overscroll-contain">
            <BoardEditor
              editor={editor}
              flipped={flipped}
              actions={board.editorActions}
              drag={board.drag.handlers}
              consumeClick={board.drag.consumeClick}
            />
          </div>
        ) : (
          // スマホでは高さが足りないので出さない（棋譜の欄の手やグラフを押して移る）
          <div className="board-fit grid w-full gap-1 max-md:hidden">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={total}
                value={ply}
                disabled={!replay}
                onChange={(e) => nav.goToMainPly(Number(e.target.value))}
                aria-label="本譜の手数"
                className="seek-range h-7 min-w-0 flex-1"
                style={{ "--progress": `${total ? (ply / total) * 100 : 0}%` } as CSSProperties}
              />
              <label className="inline-flex items-center gap-1.5 text-[0.85rem] font-bold whitespace-nowrap text-ink-soft">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={total}
                  value={ply}
                  disabled={!replay}
                  onChange={(e) => {
                    const n = e.target.valueAsNumber;
                    if (Number.isInteger(n)) nav.goToMainPly(n);
                  }}
                  aria-label="本譜の手数を入力して移動"
                  className="min-h-11 w-[4.2em] rounded-xl border-[1.5px] border-line-strong bg-surface px-1.5 py-0.5 text-center text-base font-extrabold text-ink transition focus-visible:border-primary disabled:opacity-50"
                />
                <span>/ {total}手</span>
              </label>
            </div>
            <p className="text-center text-[0.75rem] text-ink-soft">
              <span className="[@media(hover:none)]:hidden">
                <Kbd>←</Kbd> <Kbd>→</Kbd> で1手ずつ・
              </span>
              駒を動かすと分岐を指せます
            </p>
          </div>
        )}
      </section>

      {!editor && (
        <EvalStrip
          score={now.shown?.score ?? null}
          top={flipped ? "sente" : "gote"}
          bottom={flipped ? "gote" : "sente"}
          className="md:hidden"
        />
      )}

      {/*
        広い画面では右の列（狭ければ盤の下）にすべての欄を並べる。
        スマホでは 1 つの箱にまとめ、上の切り替えで選んだ欄だけを出す（編集中は編集の道具を出すので隠す）
      */}
      <aside
        className={`grid min-w-0 gap-4 max-md:relative max-md:flex max-md:h-[min(30rem,85svh)] max-md:flex-col max-md:gap-0 max-md:overflow-hidden max-md:card phone:h-auto phone:min-h-28 phone:flex-1 ${editor ? "max-md:hidden" : ""}`}
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-line px-1.5 py-0.5 md:hidden">
          <div className="flex min-w-0 flex-1 gap-0.5" role="group" aria-label="下に出す欄">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={shownTab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-10 flex-1 cursor-pointer rounded-full px-1 font-heading text-[0.88rem] font-black whitespace-nowrap transition not-aria-pressed:text-ink-soft not-aria-pressed:hover:bg-tint aria-pressed:bg-ink aria-pressed:text-bg ${t.id === "variation" ? "not-aria-pressed:text-variation" : ""}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {flipButton("max-md:size-10")}
          {editButton("max-md:size-10")}
        </div>

        {aside && (
          <div className="min-w-0 max-md:max-h-[60%] max-md:shrink-0 max-md:overflow-y-auto max-md:overscroll-contain max-md:border-b max-md:border-line">
            {aside}
          </div>
        )}

        {variation && !editor && (
          <div
            className={`min-w-0 max-md:min-h-0 max-md:flex-1 max-md:overflow-y-auto max-md:overscroll-contain ${panel("variation")}`}
          >
            <VariationPanel
              variation={variation}
              texts={board.variationTexts}
              active={inVariation}
              onSelect={nav.goToVariationIndex}
              onReturn={nav.returnToMain}
              onResume={nav.resumeVariation}
              onDiscard={nav.discardVariation}
              shown={shownTab === "variation"}
              className={`${flatOnMobile} max-md:ring-0`}
            />
          </div>
        )}

        <div
          className={`min-w-0 max-md:min-h-0 max-md:flex-1 max-md:overflow-y-auto max-md:overscroll-contain ${panel("analysis")}`}
        >
          <AnalysisPanel
            view={analysis}
            graph={graph}
            total={total}
            position={board.analysis}
            graphPly={inVariation && variation ? variation.branchPly : ply}
            branchPly={variation && inVariation && !variation.edited ? variation.branchPly : null}
            onSelect={selectPly}
            pv={view.pv ? { texts: board.pvTexts, index: view.pv.index } : null}
            onOpenPv={nav.openPv}
            onPvIndex={nav.goToPvIndex}
            onClosePv={nav.closePv}
            closeLabel={returnLabel}
            className={flatOnMobile}
          />
        </div>

        <section
          className={`overflow-hidden card max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col ${flatOnMobile} ${panel("moves")}`}
          aria-labelledby="moves-title"
        >
          <h2 id="moves-title" className="px-4 pt-3 pb-2 text-[0.95rem] font-black max-md:sr-only">
            棋譜
          </h2>
          {/* スマホでは 2 列（先手・後手）に並べて、低い欄でも多くの手が見えるようにする */}
          <ol
            ref={listRef}
            className="max-h-[50vh] overflow-y-auto overscroll-contain border-t border-line px-2 pb-2 max-md:grid max-md:max-h-none max-md:min-h-0 max-md:flex-1 max-md:auto-rows-min max-md:grid-cols-2 max-md:gap-x-1 max-md:pt-1 lg:max-h-[min(30rem,calc(100dvh-24rem))]"
          >
            <MoveRow
              ply={0}
              text="開始局面"
              current={mode === "game" && ply === 0}
              onSelect={selectPly}
              wide
            />
            {/* 駒落ちのように後手から指す対局でも、左の列を先手・右の列を後手にそろえる */}
            {replay?.moves[0]?.side === "gote" && (
              <li aria-hidden="true" className="hidden max-md:block" />
            )}
            {replay?.moves.map((m) => (
              <MoveRow
                key={m.ply}
                ply={m.ply}
                text={m.text}
                time={replay.hasTime ? formatElapsed(m.elapsedMs) : undefined}
                current={mode === "game" && ply === m.ply}
                shaded={m.side === "gote"}
                mark={graph?.marks[m.ply] ?? null}
                branch={variation !== null && !variation.edited && variation.branchPly === m.ply}
                onSelect={selectPly}
              />
            ))}
            {replay?.ending && (
              <li>
                <button
                  type="button"
                  className={`${moveRow} enabled:hover:bg-tint disabled:cursor-default`}
                  disabled={!selectPly}
                  onClick={() => selectPly?.(total)}
                >
                  <span className="text-right text-[0.78rem] text-ink-soft">{total + 1}</span>
                  <span className="text-[0.95rem] font-extrabold text-primary-ink">
                    {replay.ending}
                  </span>
                </button>
              </li>
            )}
          </ol>
        </section>

        <div
          className={`grid min-w-0 gap-4 max-md:min-h-0 max-md:flex-1 max-md:content-start max-md:gap-0 max-md:overflow-y-auto max-md:overscroll-contain md:contents ${panel("info")}`}
        >
          {info && <div className="grid gap-1 px-4 pt-1 md:hidden">{info.summary}</div>}
          <section
            className={`card px-4 pt-3 pb-3.5 ${flatOnMobile}`}
            aria-labelledby="downloads-title"
          >
            <h2 id="downloads-title" className="pb-2 text-[0.95rem] font-black">
              ダウンロード
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["KIF", "kif", (r: KifRecord) => `\uFEFF${exportKif(r)}`],
                  ["CSA", "csa", (r: KifRecord, meta: GameMeta) => exportCsa(r, meta)],
                ] as const
              ).map(([label, ext, make]) => (
                <button
                  key={ext}
                  type="button"
                  disabled={loaded.status !== "ready"}
                  onClick={() => {
                    if (loaded.status === "ready")
                      downloadText(`${fileBase}.${ext}`, make(loaded.record, loaded.meta));
                  }}
                  className={button("secondary", "sm")}
                >
                  <DownloadIcon size={18} />
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[0.8rem] text-ink-soft">
              ほかの将棋ソフトで読み込めます（分岐は含みません）。
            </p>
          </section>
          {info && <div className="grid gap-1 px-4 pb-4 md:hidden">{info.footer}</div>}
        </div>
      </aside>

      {playbar("md:hidden")}
    </div>
  );
}

/**
 * スマホで盤の下に出す、今の局面の形勢（左が盤の上側、右が盤の下側。数字はそれぞれの側から見た評価値）。
 * 解析の欄を開かなくても、どちらがよいかがひと目で分かるように
 */
function EvalStrip({
  score,
  top,
  bottom,
  className = "",
}: {
  /** 先手から見た点数。まだなければ null */
  score: Score | null;
  top: Side;
  bottom: Side;
  className?: string;
}) {
  const share = score ? winRate(score, bottom) : 0.5;
  return (
    <div
      className={`flex shrink-0 items-center gap-2 font-heading text-[0.78rem] font-black tabular-nums ${className}`}
      role="img"
      aria-label={`形勢: ${describeScore(score) ?? "まだ解析していません"}`}
    >
      <span className="w-[4.6em] shrink-0 truncate text-ink-soft">
        <span aria-hidden="true">{SIDE_MARK[top]}</span> {povScore(score, top)}
      </span>
      <span className="flex h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-tint">
        {score && (
          <>
            <span
              className="h-full bg-ink-soft/55 transition-[width] duration-300"
              style={{ width: `${(1 - share) * 100}%` }}
            />
            <span className="h-full flex-1 bg-primary transition-[width] duration-300" />
          </>
        )}
      </span>
      <span className="w-[4.6em] shrink-0 truncate text-right">
        {povScore(score, bottom)} <span aria-hidden="true">{SIDE_MARK[bottom]}</span>
      </span>
    </div>
  );
}

/** side から見た評価値の短い書き方（`+86`、`-86`、`7手詰`）。点数がなければ `—` */
function povScore(score: Score | null, side: Side): string {
  if (!score) return "—";
  const sign = side === "sente" ? 1 : -1;
  if (score.mate !== null) return sign * score.mate > 0 ? `${Math.abs(score.mate)}手詰` : "";
  const cp = sign * score.cp;
  return cp > 0 ? `+${cp}` : String(cp);
}

function MoveRow({
  ply,
  text,
  time,
  current,
  shaded = false,
  mark = null,
  branch = false,
  wide = false,
  onSelect,
}: {
  ply: number;
  text: string;
  time?: string;
  current: boolean;
  shaded?: boolean;
  /** 解析で付いた悪手・疑問手の印 */
  mark?: MoveMark | null;
  /** 覚えている分岐が、この手のあとから分かれているか */
  branch?: boolean;
  /** スマホの 2 列の並びで、1 行を使う（開始局面） */
  wide?: boolean;
  /** 押した手数に移る。null なら押せない（盤面の編集中） */
  onSelect: ((ply: number) => void) | null;
}) {
  return (
    <li data-ply={ply} className={wide ? "max-md:col-span-2" : undefined}>
      <button
        type="button"
        aria-current={current ? "step" : undefined}
        disabled={!onSelect}
        onClick={() => onSelect?.(ply)}
        className={`${moveRow} disabled:cursor-default ${
          current
            ? "bg-primary text-on-primary"
            : shaded
              ? "bg-tint/50 enabled:hover:bg-tint"
              : "enabled:hover:bg-tint"
        }`}
      >
        <span className={`text-right text-[0.78rem] ${current ? "opacity-85" : "text-ink-soft"}`}>
          {ply}
        </span>
        {/*
          スマホの 2 列の並びでは 1 列が狭いので、手は 1 行に収めて（長ければ省略して）、
          印は記号だけにし、印や分岐の札が入らなければ次の行に回す（隣の列にはみ出さないように）
        */}
        <span className="text-[0.95rem] font-extrabold max-md:flex max-md:min-w-0 max-md:flex-wrap max-md:items-center max-md:gap-x-1">
          <span className="max-md:min-w-0 max-md:truncate">{text}</span>
          {mark && (
            <MarkBadge
              mark={mark}
              short
              className={`align-[0.1em] text-[0.7rem] md:ml-1.5 ${current ? "ring-2 ring-on-primary" : ""}`}
            />
          )}
          {branch && (
            <Tagline current={current}>
              <span aria-hidden="true">↳</span>分岐
            </Tagline>
          )}
        </span>
        {/* スマホの 2 列の並びでは、狭い画面だと手が折り返すので、消費時間を出さない */}
        <span
          className={`text-[0.75rem] max-[400px]:hidden ${current ? "opacity-85" : "text-ink-soft"}`}
        >
          {time}
        </span>
      </button>
    </li>
  );
}

function Tagline({ children, current }: { children: ReactNode; current: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full bg-variation px-1.5 align-[0.1em] text-[0.7rem] leading-[1.5] font-black text-surface md:ml-1.5 ${current ? "ring-2 ring-on-primary" : ""}`}
    >
      {children}
    </span>
  );
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-block rounded-[5px] border border-b-2 border-line-strong bg-surface px-1.5 font-body text-[0.72rem]">
      {children}
    </kbd>
  );
}
