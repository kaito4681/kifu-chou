import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { graphData } from "../../analysis/graph";
import type { MoveMark } from "../../analysis/score";
import { PASS_MOVETIME_MS, PASS_MOVETIMES } from "../../analysis/runner";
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
  CloseIcon,
  DownloadIcon,
  MenuIcon,
  EditIcon,
  FlipIcon,
  UndoIcon,
} from "../icons";
import { ShogiBoard, type BoardPlayer } from "../shogi/ShogiBoard";
import { isOneMoveAhead, type ShownSequence } from "../shogi/types";
import { graphSummary } from "../../analysis/graph";
import { MARK_LABEL, MARK_SYMBOL } from "../../analysis/score";
import { EvalGraph } from "./EvalGraph";
import { AnalysisPanel, CompactAnalysis, currentEval, PassDepthPicker } from "./AnalysisPanel";
import { BoardEditor } from "./BoardEditor";
import { MarkBadge, MarkDot } from "./MarkBadge";
import { useGameBoard } from "./useGameBoard";
import { VariationPanel } from "./VariationPanel";
import { button, notice } from "../ui";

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

/** スマホの小さいボタン（再生の操作など） */
const miniBase =
  "grid h-9 shrink-0 cursor-pointer place-items-center rounded-lg border-[1.5px] transition disabled:cursor-default disabled:opacity-35";
const mini = `${miniBase} border-line-strong bg-surface text-ink enabled:hover:border-primary enabled:hover:text-primary-ink`;
const miniMain = `${miniBase} border-primary bg-primary text-on-primary enabled:hover:bg-primary-hover`;

/** 全体の解析の深さ（1 局面の時間）を覚えておく localStorage のキー */
const PASS_DEPTH_KEY = "kifu-chou:pass-depth";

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
    // 開始日時のない棋譜（詰めバト）は、保存したときに決めた開始日時を使う
    void parseKif(game.kif, { fallbackStartedAt: game.startedAt }).then((result) => {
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
  }, [game.kif, game.startedAt]);

  const record = loaded.status === "ready" ? loaded.record : null;
  const replay = loaded.status === "ready" ? loaded.replay : null;
  const total = replay ? replay.moves.length : game.moveCount;
  const board = useGameBoard({ record, replay, flipped });
  const { view, editor, nav } = board;
  const ply = view.mainPly;
  const variation = view.variation;
  const inVariation = view.inVariation && variation !== null;
  const mode = editor ? "edit" : view.pv ? "pv" : inVariation ? "variation" : "game";

  // 全体の解析の深さ（1 局面に使う時間）。このブラウザに覚えておく
  const [passDepthMs, setPassDepthMs] = useState<number>(PASS_MOVETIME_MS);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(PASS_DEPTH_KEY));
      if ((PASS_MOVETIMES as readonly number[]).includes(saved)) setPassDepthMs(saved);
    } catch {
      // 読めなければ既定の深さのまま
    }
  }, []);
  const changePassDepth = (ms: number) => {
    setPassDepthMs(ms);
    try {
      localStorage.setItem(PASS_DEPTH_KEY, String(ms));
    } catch {
      // 覚えられなくても、このページのあいだは使う
    }
  };

  const analysis = useAnalysis({
    gameId: game.id,
    movesHash: game.movesHash,
    record,
    replay,
    target: board.analysis?.target ?? null,
    passMovetimeMs: passDepthMs,
  });
  const { evals, deep, sides, moves } = analysis;
  const graph = useMemo(
    () => (evals ? graphData({ pass: evals, deep: deep ?? [], sides, moves }) : null),
    [evals, deep, sides, moves],
  );

  // スマホのメニュー（盤の反転・編集・ダウンロード・対局の情報）
  const menuRef = useRef<HTMLDialogElement>(null);
  const closeMenu = () => menuRef.current?.close();
  // 開いたまま広い画面（横向きなど）になったら閉じる。メニューは広い画面では出さないので、
  // 見えないモーダルが残ってページが押せなくなるのを防ぐ（--breakpoint-md と同じ値）
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 45rem)");
    const onWide = () => {
      if (wide.matches) menuRef.current?.close();
    };
    wide.addEventListener("change", onWide);
    return () => wide.removeEventListener("change", onWide);
  }, []);

  // キーボード: ← → で 1 手ずつ（読み筋・分岐・本譜の、見ているものの中で）、Esc で閉じる
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // メニューを開いているあいだは、盤を動かさない（Esc はメニューを閉じるだけにする）
    if (menuRef.current?.open) return;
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
    else if (delta === 1) forward();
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
  }, [ply, replay]);

  const players: Record<"sente" | "gote", BoardPlayer> = {
    sente: { name: game.senteName, rank: game.senteRank, isMe: game.mySide === "sente" },
    gote: { name: game.goteName, rank: game.goteRank, isMe: game.mySide === "gote" },
  };
  const mainMove = ply > 0 ? replay?.moves[ply - 1] : undefined;
  const fileBase = downloadBaseName(game);

  // 盤に見せている手順が、前に見せていた手順に 1 手足しただけか（1 手進めた・盤で 1 手指した）。
  // そのときだけ直前の手の駒を動かして見せる（戻った・手を飛ばした・編集したときは動かさない）
  const shownSeq: ShownSequence | null =
    !editor && board.shown
      ? {
          root: board.shown.line.rootSfen,
          moves: board.shown.line.moves.slice(0, board.shown.ply),
        }
      : null;
  const seqRef = useRef<{ frame: typeof board.frame; seq: ShownSequence | null; stepped: boolean }>(
    {
      frame: board.frame,
      seq: shownSeq,
      stepped: false,
    },
  );
  if (seqRef.current.frame !== board.frame) {
    const stepped = isOneMoveAhead(seqRef.current.seq, shownSeq);
    seqRef.current = { frame: board.frame, seq: shownSeq, stepped };
  }
  // 駒をドラッグして指したときは、駒はもう先のマスにあるので動かさない
  const steppedOne = seqRef.current.stepped && !board.movedByDrag;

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

  // 分岐の最後まで来たら、▶ で今の局面の最善手を盤で指して、分岐を 1 手のばす。
  // のびた局面もエンジンがそのまま読むので、▶ を押し続けると、その先どうなるかを 1 手ずつ見られる。
  // 本譜の最後（投了など）では、▶ で勝手に指さない（読み筋を押して読み筋・分岐に入ったときだけ続ける）
  const atLineEnd =
    replay !== null &&
    !editor &&
    board.playable &&
    mode === "variation" &&
    position.index === position.last;
  const bestNext = atLineEnd ? (now.shown?.pv[0] ?? null) : null;
  // 読み筋の最後では、▶ でその読み筋を分岐にする（そこから先は、上と同じく最善手で続きを指せる）
  // ただし、本譜から読み筋を開いていて分岐を覚えているときは、その分岐を黙って置き換えないよう、分岐にしない
  const atPvEnd =
    view.pv !== null &&
    view.pv.index === view.pv.moves.length &&
    view.pv.index > 0 &&
    (!view.variation || view.inVariation);
  const forward = () => {
    if (canForward) nav.step(1);
    else if (atPvEnd) nav.adoptPv();
    else if (bestNext) nav.playUsi(bestNext);
  };
  const canGoOn = canForward || atPvEnd || bestNext !== null;
  const forwardLabel = canForward
    ? "1手進む"
    : atPvEnd
      ? "読み筋を分岐にして続きを読む"
      : bestNext
        ? "最善手を指して1手進む"
        : "1手進む";
  /** ▶ が最善手を指すときは、読み筋の色の輪を付けて、ふつうの「1 手進む」と見分けられるようにする */
  const autoNext =
    !canForward && (bestNext || atPvEnd) ? "ring-3 ring-pv ring-offset-1 ring-offset-bg" : "";
  /** 分岐・本譜の最後で、▶ の働きを伝える一言 */
  // 読み終えても指す手がない局面（詰みなど）では、何も出さない
  const noMove = now.shown !== null && now.shown !== undefined && now.shown.pv.length === 0;
  const endHint =
    !atLineEnd || noMove
      ? null
      : bestNext
        ? "▶ で最善手を指して、続きを読みます"
        : analysis.engine.status === "ready"
          ? "読んでいます…（読めたら ▶ で続きを指せます）"
          : "「解析する」を押すと、▶ で最善手を続けて指せます";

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

  /** KIF・CSA のダウンロード（広い画面は右の列、スマホはメニューの中） */
  const downloads = (className: string, titleId: string) => (
    <section className={className} aria-labelledby={titleId}>
      <h2 id={titleId} className="pb-2 text-[0.95rem] font-black">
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
          {/* 今の局面に来た手（N 手目）の印。解析の欄には次の手（N+1 手目）の印を出すので、ここに出す（読み筋を見ているあいだは、盤が本譜の局面ではないので出さない） */}
          {mode === "game" && now.mark && (
            <span className="shrink-0 self-center">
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
            className={`${ctrlMain} max-md:order-4 ${autoNext}`}
            onClick={forward}
            disabled={!canGoOn}
            aria-label={forwardLabel}
            title={`${forwardLabel}（→）`}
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

  // スマホで、盤の下の名前の行の左に出す今の局面と分岐の操作。本譜の手は棋譜のメニューに、読み筋の手は解析の欄に
  // 出ているので、分岐の手・分岐の操作・印・終局のときだけ出す（今の局面の読み上げは下の欄の aria-live で行う）
  const statusButton =
    "inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md border-[1.5px] border-line-strong bg-surface px-1.5 font-heading text-[0.72rem] font-black text-ink transition hover:border-primary";
  const showPhoneStatus =
    mode === "variation" ||
    (mode === "game" && (variation !== null || now.mark !== null || (atEnd && !!replay?.ending)));
  const phoneStatus = showPhoneStatus ? (
    <div className="flex min-w-0 items-center gap-1 font-heading text-[0.8rem] font-black md:hidden">
      <span aria-hidden="true" className="flex min-w-0 items-center gap-1">
        {status.chip && (
          <span
            className={`shrink-0 rounded-full px-1.5 text-[0.68rem] leading-[1.35rem] ${MODE_CHIP[mode as keyof typeof MODE_CHIP]}`}
          >
            {status.chip}
          </span>
        )}
        {mode === "variation" && <span className="truncate">{status.move ?? status.where}</span>}
        {now.mark && <MarkBadge mark={now.mark} short className="shrink-0 text-[0.62rem]" />}
        {atEnd && replay?.ending && (
          <span className="shrink-0 rounded-full bg-primary-soft px-1.5 text-[0.68rem] text-primary-ink">
            {replay.ending}
          </span>
        )}
      </span>
      {mode === "variation" && (
        <>
          <button type="button" className={statusButton} onClick={nav.returnToMain}>
            本譜へ
          </button>
          <button
            type="button"
            className={statusButton}
            onClick={nav.discardVariation}
            aria-label="分岐を消す"
          >
            消す
          </button>
        </>
      )}
      {mode === "game" && variation && (
        <button
          type="button"
          className={`${statusButton} text-variation`}
          onClick={nav.resumeVariation}
        >
          分岐に戻る
        </button>
      )}
    </div>
  ) : null;

  // スマホの棋譜は、選択肢のメニュー（<select>）から選んで移る
  const moveSelect = (
    <select
      // 分岐・読み筋を見ているあいだは、本譜の手ではなく「分岐を表示中」を選んだ状態にする
      // （本譜のどの手を選んでも値が変わり、その手に戻れるように）
      value={mode === "game" || mode === "edit" ? ply : -1}
      disabled={!replay}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (n >= 0) nav.goToMainPly(n);
      }}
      aria-label="棋譜（選んだ手に移る）"
      className="h-9 min-w-0 flex-1 cursor-pointer truncate rounded-lg border-[1.5px] border-line-strong bg-surface px-2 font-heading text-[0.85rem] font-black text-ink transition focus-visible:border-primary disabled:opacity-50"
    >
      {mode !== "game" && mode !== "edit" && (
        <option value={-1} disabled>
          {mode === "pv" ? "読み筋を表示中" : "分岐を表示中"}
        </option>
      )}
      <option value={0}>0 開始局面</option>
      {replay?.moves.map((m) => {
        const mark = graph?.marks[m.ply];
        return (
          <option key={m.ply} value={m.ply}>
            {m.ply} {m.text}
            {mark ? ` ${MARK_SYMBOL[mark]}` : ""}
            {replay.ending && m.ply === total ? `（${replay.ending}）` : ""}
          </option>
        );
      })}
    </select>
  );

  /**
   * スマホの下の欄（画面の一番下に寄せる）: 小さい操作の行（メニュー・棋譜・再生）と、スクロールしない小さい解析の欄。
   * 分岐の操作は盤の下の名前の行の左に、読み筋の操作は解析の欄の中に出す（この欄の高さを変えないため）
   */
  const phoneDock = (
    // 盤の下にすき間ができる画面では、解析の欄をのばして読み筋を何行も出す（のばしきれない分は、上にすき間を残して下に寄せる）
    <div className="mt-auto flex min-h-0 flex-col justify-end gap-1.5 md:hidden phone:flex-1">
      {/* 読み上げ用の今の局面（見た目は盤の下の名前の行の左に出している） */}
      <p className="sr-only" aria-live="polite">
        {status.chip ? `${status.chip} ` : ""}
        {status.where} {status.move ?? ""}
      </p>
      <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="再生">
        <button
          type="button"
          className={`${mini} w-10`}
          onClick={() => menuRef.current?.showModal()}
          aria-label="メニュー（盤の反転・編集・ダウンロード・対局の情報）"
        >
          <MenuIcon size={18} />
        </button>
        {moveSelect}
        <button
          type="button"
          className={`${mini} w-9`}
          onClick={() => nav.toEnd("first")}
          disabled={!canBack}
          aria-label="最初へ"
        >
          <ChevronFirstIcon size={18} />
        </button>
        <button
          type="button"
          className={`${miniMain} w-11`}
          onClick={() => nav.step(-1)}
          disabled={!canBack}
          aria-label="1手戻る"
        >
          <ChevronLeftIcon size={20} />
        </button>
        <button
          type="button"
          className={`${miniMain} w-11 ${autoNext}`}
          onClick={forward}
          disabled={!canGoOn}
          aria-label={forwardLabel}
        >
          <ChevronRightIcon size={20} />
        </button>
        <button
          type="button"
          className={`${mini} w-9`}
          onClick={() => nav.toEnd("last")}
          disabled={!canForward}
          aria-label="最後へ"
        >
          <ChevronLastIcon size={18} />
        </button>
      </div>

      {aside && <div className="max-h-44 shrink-0 overflow-y-auto overscroll-contain">{aside}</div>}

      <CompactAnalysis
        view={analysis}
        graph={graph}
        total={total}
        position={board.analysis}
        pv={view.pv ? { texts: board.pvTexts, index: view.pv.index } : null}
        // スマホでは、読み筋を押したら読み筋をそのまま分岐にする（▶ で先へ進め、最後からは最善手で続けられる）
        onOpenPv={nav.branchPv}
        onPvIndex={nav.goToPvIndex}
        onClosePv={nav.closePv}
        closeLabel={returnLabel}
        onPlayBest={nav.playUsi}
        onAdoptPv={nav.adoptPv}
        hint={endHint}
        fill
      />
    </div>
  );

  /** スマホのメニュー（画面の下から出す）。盤の反転・編集・ダウンロード・対局の情報・削除・一覧へ戻る */
  const menuItem =
    "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 font-heading font-black text-ink transition hover:bg-tint disabled:cursor-default disabled:opacity-40";
  const phoneMenu = (
    <dialog
      ref={menuRef}
      aria-label="メニュー"
      onClick={(e) => {
        // 外側（背景）を押したら閉じる
        if (e.target === e.currentTarget) closeMenu();
      }}
      className="m-0 mt-auto max-h-[85svh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl bg-bg p-0 text-ink shadow-pop backdrop:bg-ink/40 md:hidden"
    >
      <div className="grid gap-1 px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-heading text-[1rem] font-black">メニュー</h2>
          <button
            type="button"
            className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-tint"
            onClick={closeMenu}
            aria-label="閉じる"
          >
            <CloseIcon size={20} />
          </button>
        </div>
        <button
          type="button"
          className={menuItem}
          aria-pressed={flipped}
          onClick={() => {
            setFlipped((v) => !v);
            closeMenu();
          }}
        >
          <FlipIcon size={20} />
          盤を反転{flipped ? "（反転中）" : ""}
        </button>
        <button
          type="button"
          className={menuItem}
          disabled={!replay || !board.playable}
          onClick={() => {
            closeMenu();
            board.editorActions.start();
          }}
        >
          <EditIcon size={20} />
          盤面を編集
        </button>
        <section
          className="mt-2 grid gap-1.5 rounded-xl bg-tint/60 px-3 pt-2.5 pb-3"
          aria-labelledby="graph-title-phone"
        >
          <h2 id="graph-title-phone" className="text-[0.95rem] font-black">
            評価値のグラフ
          </h2>
          {graph ? (
            <>
              <EvalGraph
                data={graph}
                summary={graphSummary(graph.evals)}
                total={total}
                ply={inVariation && variation ? variation.branchPly : ply}
                branchPly={
                  variation && inVariation && !variation.edited ? variation.branchPly : null
                }
                onSelect={selectPly}
              />
              <p className="text-[0.75rem] text-ink-soft">
                押すかなぞると、その手数の局面に移ります。
                {(["blunder", "dubious"] as const).map((m) => (
                  <span key={m} className="ml-2 inline-flex items-center gap-1">
                    <MarkDot mark={m} className="size-2.5" />
                    {MARK_LABEL[m]}
                  </span>
                ))}
              </p>
            </>
          ) : (
            <p className="text-[0.8rem] text-ink-soft">
              解析すると、ここに評価値のグラフが出ます。
            </p>
          )}
        </section>
        <section
          className="mt-2 grid gap-1.5 rounded-xl bg-tint/60 px-3 pt-2.5 pb-3"
          aria-labelledby="depth-title-phone"
        >
          <h2 id="depth-title-phone" className="text-[0.95rem] font-black">
            全体の解析の深さ
          </h2>
          <PassDepthPicker
            view={analysis}
            total={total}
            value={passDepthMs}
            onChange={changePassDepth}
          />
        </section>
        {downloads("mt-2 rounded-xl bg-tint/60 px-3 pt-2.5 pb-3", "downloads-title-phone")}
        {info && (
          <div className="mt-2 grid gap-1 rounded-xl bg-tint/60 px-3 py-2.5">
            {info.summary}
            {info.footer}
          </div>
        )}
      </div>
    </dialog>
  );

  return (
    // スマホ（縦向き）では、盤・再生の操作・下の欄を縦に並べて画面の高さに収め、下の欄の中だけをスクロールする
    <div
      data-editing={editor ? "" : undefined}
      data-asking={aside && !editor ? "" : undefined}
      className="grid items-start gap-4 max-md:flex max-md:flex-col max-md:items-stretch max-md:gap-2 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-7 phone:min-h-0 phone:flex-1"
    >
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
          bottomStart={editor ? null : phoneStatus}
          animateLastMove={steppedOne}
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
          <div className="min-w-0 phone:min-h-0 phone:flex-1 phone:overflow-y-auto phone:overscroll-contain">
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
            {endHint && (
              <p className="text-center text-[0.75rem] font-bold text-pv" aria-live="polite">
                {endHint}
              </p>
            )}
          </div>
        )}
      </section>

      {/* 広い画面では右の列（狭ければ盤の下）にすべての欄を並べる。スマホでは下の小さい欄とメニューに分けて出す */}
      <aside className="grid min-w-0 gap-4 max-md:hidden">
        {aside && <div className="min-w-0">{aside}</div>}

        {variation && !editor && (
          <div className="min-w-0">
            <VariationPanel
              variation={variation}
              texts={board.variationTexts}
              active={inVariation}
              onSelect={nav.goToVariationIndex}
              onReturn={nav.returnToMain}
              onResume={nav.resumeVariation}
              onDiscard={nav.discardVariation}
            />
          </div>
        )}

        <div className="min-w-0">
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
            onPlayBest={nav.playUsi}
            passDepth={{ value: passDepthMs, onChange: changePassDepth }}
          />
        </div>

        <section className="overflow-hidden card" aria-labelledby="moves-title">
          <h2 id="moves-title" className="px-4 pt-3 pb-2 text-[0.95rem] font-black">
            棋譜
          </h2>
          <ol
            ref={listRef}
            className="max-h-[50vh] overflow-y-auto overscroll-contain border-t border-line px-2 pb-2 lg:max-h-[min(30rem,calc(100dvh-24rem))]"
          >
            <MoveRow
              ply={0}
              text="開始局面"
              current={mode === "game" && ply === 0}
              onSelect={selectPly}
              wide
            />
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

        {downloads("card px-4 pt-3 pb-3.5", "downloads-title")}
      </aside>

      {editor ? playbar("md:hidden") : phoneDock}
      {phoneMenu}
    </div>
  );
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
