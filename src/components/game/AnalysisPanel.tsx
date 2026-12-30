import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GraphData } from "../../analysis/graph";
import { graphSummary } from "../../analysis/graph";
import { expectedEngines } from "../../analysis/engine-config";
import { CURRENT_LIMIT_MS, PASS_MOVETIMES, targetKey } from "../../analysis/runner";
import {
  describeScore,
  formatScoreCompact,
  MARK_LABEL,
  MARK_SYMBOL,
  type Score,
} from "../../analysis/score";
import type { AnalysisView } from "../../analysis/useAnalysis";
import { pvTextsOnLine } from "../../shogi/pv";
import { ChevronLeftIcon, ChevronRightIcon } from "../icons";
import { button } from "../ui";
import { EvalGraph } from "./EvalGraph";
import { MarkBadge, MarkDot } from "./MarkBadge";
import type { AnalysisPosition } from "./useGameBoard";

function megabytes(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

/** 読み筋を盤で見ているときの状態 */
export type PvPlayback = {
  /** 開いたときの読み筋（日本語） */
  texts: readonly string[];
  /** 何手目まで指した局面を見ているか（0 は読んだ局面） */
  index: number;
};

/** 今の局面を読む時間の上限（秒） */
const CURRENT_LIMIT_S = CURRENT_LIMIT_MS / 1000;

/** スマホで、解析の欄の 2 列（評価値の行・解析のボタン）をまたぐ行 */
const wide = "max-md:col-span-2";
/** スマホで、解析のボタンの左に置く行（評価値と最善手） */
const firstCell = "max-md:col-start-1 max-md:row-start-1";
/** スマホで、評価値の行の右に置く解析のボタン */
const actionCell = "max-md:col-start-2 max-md:row-start-1 max-md:justify-self-end";

/** 読み筋を出す手数。これより先は省く */
export const PV_LIMIT = 12;

/** 読み筋の 1 手（押すとその手まで盤で見る）。狭い画面では余白を詰めて 1 行に多く並べる */
const pvChip =
  "inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-1 font-heading text-[0.88rem] font-extrabold tabular-nums transition min-[400px]:px-1.5 pointer-coarse:min-h-11";

/**
 * 今の局面の評価。じっくり読んだ結果（途中でも）を優先し、なければ（長く読んだ結果を優先して）全体の解析の結果を使う。
 * 解析の欄と、スマホの再生の操作の欄（今の手の横）で同じものを出す。
 */
export function currentEval(
  view: AnalysisView,
  graph: GraphData | null,
  position: AnalysisPosition | null,
) {
  const { evals, current } = view;
  const key = position?.target ? targetKey(position.target) : null;
  const ply = position?.ply ?? null;
  const live = key !== null && current?.key === key ? current.eval : null;
  const shown = live ?? (ply !== null ? (graph?.evals[ply] ?? evals?.[ply] ?? null) : null);
  // mark は、この局面に来るまでに指した手（ply 手目）の印。盤の下・再生の操作の欄の、手の名前の横に出す
  const mark = ply !== null ? (graph?.marks[ply] ?? null) : null;
  // 本譜でこの局面から次に指した手（ply + 1 手目）。最善手と並べて出し、印もこちらに付ける
  const nextUsi = ply !== null ? (view.moves[ply + 1] ?? null) : null;
  const played =
    ply !== null && nextUsi && position
      ? {
          ply: ply + 1,
          usi: nextUsi,
          text: pvTextsOnLine(position.line, position.origin, [nextUsi])[0] ?? null,
          mark: graph?.marks[ply + 1] ?? null,
          // その手を指したあとの局面の評価値（全体の解析・長く読んだ結果）
          score: (graph?.evals[ply + 1] ?? evals?.[ply + 1] ?? null)?.score ?? null,
        }
      : null;
  return { key, ply, shown, mark, played };
}

/** 最善手・本譜の手の欄の、手と評価値の字の大きさ */
function moveCellText(large: boolean) {
  return large ? "text-[0.95rem]" : "text-[0.85rem]";
}

/**
 * 最善手と、それを指したときの評価値（＝この局面の評価値）。言葉を上、手と評価値を下に出す（本譜の手の欄と同じ形）
 */
function BestCell({
  text,
  usi,
  score,
  onPlay,
  large = false,
}: {
  text: string | undefined;
  usi: string | undefined;
  score: Score | null | undefined;
  onPlay: ((usi: string) => void) | null;
  /** PC の欄（少し大きく出す） */
  large?: boolean;
}) {
  const compact = formatScoreCompact(score);
  return (
    <div className="grid min-w-0 leading-[1.1]">
      <span className="text-[0.68rem] text-ink-soft">最善</span>
      <span className={`flex min-w-0 items-baseline gap-1.5 ${moveCellText(large)}`}>
        <BestMove text={text} usi={usi} onPlay={onPlay} className="-ml-1" />
        <strong
          className="shrink-0 font-heading font-black tabular-nums"
          title={describeScore(score) ?? undefined}
        >
          {compact ?? "—"}
          {compact && <span className="sr-only">（評価値 {describeScore(score)}）</span>}
        </strong>
      </span>
    </div>
  );
}

/**
 * 本譜でこの局面から次に指した手と、その手を指したあとの評価値・悪手や疑問手の印（最善手の横に、同じ形で出す）。
 * 印はこの局面から指した手のものなので、ここに付ける
 */
function PlayedMove({
  played,
  best,
  large = false,
}: {
  played: NonNullable<ReturnType<typeof currentEval>["played"]>;
  /** 最善手（USI）。本譜の手と同じなら「最善」と添える */
  best: string | undefined;
  /** PC の欄（少し大きく出す） */
  large?: boolean;
}) {
  const score = formatScoreCompact(played.score);
  return (
    <p className="grid min-w-0 leading-[1.1]">
      <span className="flex min-w-0 items-center gap-1 text-[0.68rem] text-ink-soft">
        <span className="shrink-0">本譜</span>
        {played.mark ? (
          <MarkBadge
            mark={played.mark}
            prefix={`${played.ply}手目は`}
            short={!large}
            className="shrink-0 py-px text-[0.62rem] leading-none"
          />
        ) : (
          best === played.usi && <span className="shrink-0 font-bold">＝最善</span>
        )}
      </span>
      <span className={`flex min-w-0 items-baseline gap-1.5 ${moveCellText(large)}`}>
        <strong className="truncate font-heading font-black">{played.text ?? "—"}</strong>
        {score && (
          <strong
            className="shrink-0 font-heading font-black tabular-nums"
            title={describeScore(played.score) ?? undefined}
          >
            {score}
            <span className="sr-only">（指したあと {describeScore(played.score)}）</span>
          </strong>
        )}
      </span>
    </p>
  );
}

/**
 * 解析（評価値のグラフ・今の局面の最善手と読み筋）。
 * 解析はこのブラウザの中だけで行い、結果もこのブラウザに保存する（サーバーには送らない）。
 * 分岐・編集した局面の結果は保存しない。
 */
export function AnalysisPanel({
  view,
  graph,
  total,
  position,
  graphPly,
  branchPly,
  onSelect,
  pv,
  onOpenPv,
  onPvIndex,
  onClosePv,
  closeLabel,
  onPlayBest,
  passDepth,
  className = "",
}: {
  view: AnalysisView;
  graph: GraphData | null;
  total: number;
  /** 解析する局面（棋譜の読み込み中は null） */
  position: AnalysisPosition | null;
  /** グラフで今の手として示す本譜の手数 */
  graphPly: number;
  /** 分岐を見ているなら、分岐した本譜の手数（グラフに印を付ける） */
  branchPly: number | null;
  /** グラフで押した手数に移る。null なら動かさない（盤面の編集中） */
  onSelect: ((ply: number) => void) | null;
  /** 読み筋を盤で見ているなら、その状態 */
  pv: PvPlayback | null;
  onOpenPv: (moves: readonly string[], index: number) => void;
  onPvIndex: (index: number) => void;
  onClosePv: () => void;
  /** 最善手を押したとき、その手を盤で指す（分岐にする）。続けて押すと、読んだ最善手で進め続けられる */
  onPlayBest?: (usi: string) => void;
  /** 全体の解析の深さ（1 局面の時間）を選ぶ欄。なければ出さない */
  passDepth?: { value: number; onChange: (ms: number) => void };
  /** 読み筋を閉じるボタンの言葉（本譜に戻る・分岐に戻る） */
  closeLabel: string;
  className?: string;
}) {
  const { engine, evals, current, verifying } = view;
  const { key, ply, shown, played } = currentEval(view, graph, position);
  const pvMoves = (shown?.pv ?? []).slice(0, PV_LIMIT);
  const pvTexts = position && shown ? pvTextsOnLine(position.line, position.origin, pvMoves) : [];
  const pvTruncated = (shown?.pv.length ?? 0) > PV_LIMIT;
  // 盤で見るときは、ここに並べる 12 手で切らず、エンジンが返した読み筋を（指せる手まで）全部たどれるようにする
  const fullPv = playablePv(position, shown?.pv);
  const thinking =
    engine.status === "ready" && key !== null && current?.key === key && !current.final;
  const unavailable = position && !position.target ? position.unavailable : null;

  return (
    // スマホでは欄が低いので、解析のボタンを評価値の行の右に並べる（ほかの行は 2 列をまたぐ）
    <section
      className={`grid w-full gap-2 card px-4 pt-3 pb-3.5 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:pt-2 ${className}`}
      aria-labelledby="analysis-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 max-md:contents">
        {/* スマホでは上の切り替えに「解析」と、再生の操作の欄に「分岐」と出ているので、見た目には出さない */}
        <h2 id="analysis-title" className="text-[0.95rem] font-black max-md:sr-only">
          解析
          {ply === null && position?.target && (
            <span className="ml-2 rounded-full bg-variation-soft px-2 py-0.5 align-[0.1em] text-[0.72rem] font-black text-variation">
              分岐の局面
            </span>
          )}
        </h2>
        <AnalyzeToggle
          view={view}
          total={total}
          disabled={!position}
          className={`${button("primary", "sm")} ${actionCell}`}
        />
      </div>

      {engine.status === "idle" && !evals && (
        <p className={`text-[0.8rem] text-ink-soft ${wide}`}>
          このブラウザの中で将棋エンジンを動かして、評価値のグラフと最善手を出します。初めは約 6MB
          を読み込みます。
        </p>
      )}
      {engine.status === "loading" && (
        <div className={`grid gap-1 ${wide}`} aria-live="polite">
          <progress
            className="h-2 w-full accent-primary"
            max={engine.progress?.total ?? 1}
            value={engine.progress?.loaded ?? 0}
            aria-label="エンジンの読み込み"
          />
          <p className="text-[0.8rem] text-ink-soft">
            {engine.progress && engine.progress.loaded >= engine.progress.total
              ? "エンジンを起動しています（初回は数十秒かかることがあります）"
              : "エンジンを読み込んでいます"}
            {engine.progress &&
              engine.progress.loaded < engine.progress.total &&
              `（${megabytes(engine.progress.loaded)} / ${megabytes(engine.progress.total)} MB）`}
          </p>
        </div>
      )}
      {engine.status === "error" && (
        <p role="alert" className={`text-[0.85rem] font-extrabold text-primary-ink ${wide}`}>
          解析できませんでした: {engine.message}
        </p>
      )}

      {(evals || engine.status === "ready") && (
        <>
          {unavailable ? (
            <p className={`text-[0.85rem] text-ink-soft ${firstCell}`}>{unavailable}</p>
          ) : (
            // 最善手と、本譜で次に指した手を、同じ形（言葉を上、手と評価値を下）で並べる
            <div className={`flex min-w-0 items-center gap-x-6 ${firstCell}`}>
              <BestCell
                text={pvTexts[0]}
                usi={pvMoves[0]}
                score={shown?.score}
                onPlay={pv ? null : (onPlayBest ?? null)}
                large
              />
              {played && <PlayedMove played={played} best={pvMoves[0]} large />}
            </div>
          )}

          {pv ? (
            <PvPlaybackView
              pv={pv}
              onPvIndex={onPvIndex}
              onClose={onClosePv}
              closeLabel={closeLabel}
            />
          ) : (
            !unavailable && (
              // スマホでは欄が低いので、グラフを先に出す（読み筋は下に回し、欄の中でスクロールして見る）
              <div className={`grid gap-1 max-md:order-1 ${wide}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[0.8rem] text-ink-soft">
                    <span id="pv-label">読み筋</span>
                    {/* 並びの中に「…」を入れると手と重なったり折り返しが変わったりするので、見出しに出す */}
                    {pvTexts.length === PV_LIMIT && pvTruncated && (
                      <span className="ml-1.5 text-[0.75rem]">（{PV_LIMIT}手まで）</span>
                    )}
                    {/* 評価値の行に出すと折り返して下が動くので、ここに出す */}
                    {thinking && <span className="ml-2 text-[0.75rem]">読んでいます…</span>}
                  </span>
                  <button
                    type="button"
                    className={`${button("secondary", "sm")} min-h-10`}
                    disabled={pvTexts.length === 0}
                    onClick={() => onOpenPv(fullPv, 1)}
                  >
                    <span aria-hidden="true">▶</span> 読み筋を見る
                  </button>
                </div>
                {/*
                  読み筋の長さで下が動かないよう、12 手（4 行）が収まる高さに決めておく。
                  手が長くて 5 行目にはみ出しても高さは変えず、スクロールもさせずに隠す。
                  スマホでは読み筋が一番下なので、高さを決めずに全部出す
                */}
                <ol
                  className="relative flex flex-wrap content-start items-center gap-x-0.5 gap-y-0.5 text-ink md:h-[9.5rem] md:overflow-hidden md:pointer-coarse:h-[11.5rem]"
                  aria-labelledby="pv-label"
                >
                  {pvTexts.length === 0 ? (
                    <li className="text-[0.85rem] text-ink-soft">—</li>
                  ) : (
                    pvTexts.map((text, i) => (
                      <li key={`${i}-${text}`}>
                        <button
                          type="button"
                          className={`${pvChip} hover:bg-pv-soft`}
                          aria-label={`読み筋の${i + 1}手目 ${text} まで盤で見る`}
                          onClick={() => onOpenPv(fullPv, i + 1)}
                        >
                          {text}
                        </button>
                      </li>
                    ))
                  )}
                </ol>
              </div>
            )
          )}

          {graph && (
            <>
              <div className={wide}>
                <EvalGraph
                  data={graph}
                  summary={graphSummary(graph.evals)}
                  total={total}
                  ply={graphPly}
                  branchPly={branchPly}
                  onSelect={onSelect}
                />
              </div>
              <div
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.75rem] text-ink-soft ${wide}`}
              >
                {(["blunder", "dubious"] as const).map((m) => (
                  <span key={m} className="inline-flex items-center gap-1">
                    <MarkDot mark={m} className="size-2.5" />
                    <span>
                      {MARK_LABEL[m]}（{MARK_SYMBOL[m]}）
                    </span>
                  </span>
                ))}
                {branchPly !== null && (
                  <span className="inline-flex items-center gap-1">
                    <span aria-hidden="true" className="h-3 w-0.5 rounded-full bg-variation" />
                    <span>分岐した手</span>
                  </span>
                )}
                {verifying && (
                  <span aria-live="polite">
                    悪手を確かめています（{verifying.done}/{verifying.total}）
                  </span>
                )}
              </div>
            </>
          )}
        </>
      )}
      {passDepth && (
        <div className={`grid gap-1 ${wide}`}>
          <span className="text-[0.8rem] text-ink-soft">全体の解析の深さ</span>
          <PassDepthPicker
            view={view}
            total={total}
            value={passDepth.value}
            onChange={passDepth.onChange}
          />
        </div>
      )}
    </section>
  );
}

function PvPlaybackView({
  pv,
  onPvIndex,
  onClose,
  closeLabel,
}: {
  pv: PvPlayback;
  onPvIndex: (index: number) => void;
  onClose: () => void;
  closeLabel: string;
}) {
  // スマホでは欄の中をスクロールしていることがあるので、開いたら見えるところまで動かす
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const ctrl =
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] border-line-strong bg-surface text-ink transition enabled:hover:border-pv enabled:hover:text-pv disabled:cursor-default disabled:opacity-35 pointer-coarse:size-11";
  return (
    <div
      ref={ref}
      className={`grid gap-1.5 rounded-xl border-[1.5px] border-pv/50 bg-pv-soft/60 px-2.5 py-2 ${wide}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.82rem] font-black text-pv" aria-live="polite">
          読み筋を盤で表示中（{pv.index}/{pv.texts.length}）
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            className={ctrl}
            onClick={() => onPvIndex(pv.index - 1)}
            disabled={pv.index === 0}
            aria-label="読み筋を1手戻る"
            title="1手戻る（←）"
          >
            <ChevronLeftIcon size={20} />
          </button>
          <button
            type="button"
            className={ctrl}
            onClick={() => onPvIndex(pv.index + 1)}
            disabled={pv.index === pv.texts.length}
            aria-label="読み筋を1手進む"
            title="1手進む（→）"
          >
            <ChevronRightIcon size={20} />
          </button>
          <button
            type="button"
            className={`${button("secondary", "sm")} min-h-10`}
            onClick={onClose}
          >
            {closeLabel}
          </button>
        </div>
      </div>
      <ol className="flex flex-wrap items-center gap-0.5" aria-label="読み筋">
        <li>
          <button
            type="button"
            aria-current={pv.index === 0 ? "step" : undefined}
            className={`${pvChip} ${pv.index === 0 ? "bg-pv text-surface" : "text-ink-soft hover:bg-pv-soft"}`}
            onClick={() => onPvIndex(0)}
          >
            読んだ局面
          </button>
        </li>
        {pv.texts.map((text, i) => (
          <li key={`${i}-${text}`}>
            <button
              type="button"
              aria-current={pv.index === i + 1 ? "step" : undefined}
              className={`${pvChip} ${pv.index === i + 1 ? "bg-pv text-surface" : "hover:bg-pv-soft"}`}
              onClick={() => onPvIndex(i + 1)}
            >
              {text}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** 読み筋のうち、今の局面から続けて指せる手まで（盤で見るのに使う。指せない手が混じったらそこで切る） */
function playablePv(
  position: AnalysisPosition | null,
  pv: readonly string[] | undefined,
): string[] {
  if (!position || !pv) return [];
  const moves = [...pv];
  return moves.slice(0, pvTextsOnLine(position.line, position.origin, moves).length);
}

/** 小さい解析の欄のボタン */
const miniButton =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border-[1.5px] px-2.5 font-heading text-[0.8rem] font-black whitespace-nowrap transition disabled:cursor-default disabled:opacity-40";

/**
 * スマホ向けの小さい解析の欄。スクロールさせず、評価値・最善手・読み筋（1 行）だけを小さく出す
 * （評価値のグラフは出さない。手は棋譜のメニューから選ぶ）。
 */
export function CompactAnalysis({
  view,
  graph,
  total,
  position,
  pv,
  onOpenPv,
  onPvIndex,
  onClosePv,
  closeLabel,
  onPlayBest,
  hint = null,
  onAdoptPv,
  fill = false,
  className = "",
}: Omit<
  Parameters<typeof AnalysisPanel>[0],
  "graphPly" | "branchPly" | "onSelect" | "passDepth"
> & {
  /**
   * 親の残りの高さまでのばす（スマホで盤の下にすき間ができるとき、読み筋を何行も出す）。
   * 高さは親の大きさだけで決まり、読み筋の長さでは変わらない
   */
  fill?: boolean;
  /** 読み筋の最後で ▶ を押したとき、その読み筋を分岐にする（そこから先を最善手で続けて読む） */
  onAdoptPv?: () => void;
  /** 分岐・本譜の最後で、▶ の働きを伝える一言 */
  hint?: string | null;
}) {
  const { engine, evals, current } = view;
  const { key, shown, played } = currentEval(view, graph, position);
  // のばしたときは、読み筋を全部渡して入るだけ出す（入らない手は行ごと隠す）
  const pvMoves = fill ? (shown?.pv ?? []) : (shown?.pv ?? []).slice(0, PV_LIMIT);
  const pvTexts = position && shown ? pvTextsOnLine(position.line, position.origin, pvMoves) : [];
  const fullPv = playablePv(position, shown?.pv);
  const pvLines = useWholeLines<HTMLDivElement>();
  const thinking =
    engine.status === "ready" && key !== null && current?.key === key && !current.final;
  const unavailable = position && !position.target ? position.unavailable : null;
  const started = evals !== null || engine.status === "ready";

  return (
    <section
      // 高さを決めておき、解析の前・読み込み中・読み筋を見ているときで、欄の高さ（と上の盤の位置）が変わらないようにする
      className={`flex ${fill ? "min-h-[5.125rem] flex-1" : "h-[5.125rem] min-h-0"} flex-col gap-1 overflow-hidden card px-2.5 py-1.5 ${className}`}
      aria-label="解析"
    >
      <div className="flex min-w-0 items-center gap-2 text-[0.8rem]">
        {started && !unavailable && engine.status !== "error" ? (
          // 最善手と、本譜で次に指した手を、同じ形（言葉を上、手と評価値を下）で並べる
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <BestCell
              text={pvTexts[0]}
              usi={pvMoves[0]}
              score={shown?.score}
              onPlay={pv ? null : (onPlayBest ?? null)}
            />
            {played && <PlayedMove played={played} best={pvMoves[0]} />}
          </div>
        ) : (
          <p
            role={engine.status === "error" ? "alert" : undefined}
            className={`min-w-0 flex-1 truncate ${engine.status === "error" ? "font-extrabold text-primary-ink" : "text-ink-soft"}`}
          >
            {engine.status === "error"
              ? `解析できませんでした: ${engine.message}`
              : (unavailable ??
                (engine.status === "loading"
                  ? engine.progress && engine.progress.loaded < engine.progress.total
                    ? `エンジンを読み込んでいます（${megabytes(engine.progress.loaded)} / ${megabytes(engine.progress.total)} MB）`
                    : "エンジンを起動しています（初回は数十秒かかることがあります）"
                  : (hint ?? "ブラウザの中で解析します（初回は約 6MB）")))}
          </p>
        )}
        <AnalyzeToggle
          view={view}
          total={total}
          disabled={!position}
          className={`${miniButton} border-primary bg-primary text-on-primary`}
        />
      </div>

      {started && pv ? (
        <div className="flex h-8 min-w-0 shrink-0 items-center gap-1.5 rounded-md bg-pv-soft/70 pl-1.5">
          <span className="shrink-0 text-[0.75rem] font-black text-pv" aria-live="polite">
            読み筋 {pv.index}/{pv.texts.length}
          </span>
          <span className="min-w-0 flex-1 truncate font-heading text-[0.8rem] font-extrabold">
            {pv.index > 0 ? pv.texts[pv.index - 1] : "読んだ局面"}
          </span>
          <button
            type="button"
            className={`${miniButton} h-8 w-11 border-line-strong bg-surface px-0 text-ink`}
            onClick={() => onPvIndex(pv.index - 1)}
            disabled={pv.index === 0}
            aria-label="読み筋を1手戻る"
          >
            <ChevronLeftIcon size={22} />
          </button>
          <button
            type="button"
            className={`${miniButton} h-8 w-11 border-line-strong bg-surface px-0 text-ink`}
            onClick={() => (pv.index === pv.texts.length ? onAdoptPv?.() : onPvIndex(pv.index + 1))}
            disabled={pv.index === pv.texts.length && !onAdoptPv}
            aria-label={
              pv.index === pv.texts.length ? "読み筋を分岐にして続きを読む" : "読み筋を1手進む"
            }
          >
            <ChevronRightIcon size={22} />
          </button>
          <button
            type="button"
            className={`${miniButton} h-8 border-line-strong bg-surface px-2 text-[0.75rem] text-ink`}
            onClick={onClosePv}
          >
            {closeLabel}
          </button>
        </div>
      ) : (
        started &&
        !unavailable && (
          // 読み筋は、入るだけの行に収める（はみ出した手は行ごと隠す）。押すとその手まで盤で見る。
          // のばさないときは 1 行で、読み筋を盤で見ているときの行（上）と同じ高さにし、切り替えても欄の高さが変わらないようにする
          <div ref={pvLines.ref} className="flex min-h-8 flex-1 flex-col">
            <ol
              className="flex h-8 shrink-0 flex-wrap content-start items-center gap-x-1 overflow-hidden text-[0.78rem] leading-8"
              aria-label={thinking ? "読み筋（読んでいます）" : "読み筋"}
            >
              <li className="shrink-0 text-ink-soft">
                読み筋{thinking ? "…" : ""}
                {shown?.depth ? (
                  <span className="ml-1 text-[0.7rem] tabular-nums">深さ{shown.depth}</span>
                ) : null}
              </li>
              {pvTexts.length === 0 ? (
                <li className="min-w-0 truncate text-ink-soft">{hint ?? "—"}</li>
              ) : (
                pvTexts.map((text, i) => (
                  <li key={`${i}-${text}`}>
                    <button
                      type="button"
                      className="cursor-pointer rounded px-0.5 font-heading font-extrabold tabular-nums hover:bg-pv-soft"
                      aria-label={`読み筋の${i + 1}手目 ${text} まで盤で見る`}
                      onClick={() => onOpenPv(fullPv, i + 1)}
                    >
                      {text}
                    </button>
                  </li>
                ))
              )}
            </ol>
          </div>
        )
      )}
    </section>
  );
}

/** 読み筋の 1 行の高さ（leading-8） */
const PV_LINE_REM = 2;

/**
 * 箱の高さを測り、中の読み筋（最初の子）の高さを、1 行の高さの倍数に切り下げた高さにする（行の途中で切れて、手が半分だけ見えないように）。
 * 測る前に読み筋の高さを 1 行に戻す。親が高さを決めない並び（スマホを横に向けたときなど）では、箱の高さは中身で決まるので、
 * 前に決めた高さのまま縦長に残らないようにする
 */
function useWholeLines<T extends HTMLElement>() {
  // 箱は解析を始めてから出てくるので、ref ではなく state で受け取り、出てきたら測る
  const [el, ref] = useState<T | null>(null);
  useLayoutEffect(() => {
    const list = el?.firstElementChild;
    if (!el || !(list instanceof HTMLElement) || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const line = PV_LINE_REM * parseFloat(getComputedStyle(document.documentElement).fontSize);
      list.style.height = "";
      const lines = Math.max(1, Math.floor((el.clientHeight + 0.5) / line));
      list.style.height = `${lines * line}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return { ref };
}

/**
 * 最善手。押せるときは、押すとその手を盤で指す（分岐にする）。
 * 読み筋を盤で見ているあいだは、見ている局面と読んだ局面が違うので押せない
 */
function BestMove({
  text,
  usi,
  onPlay,
  className = "",
}: {
  text: string | undefined;
  usi: string | undefined;
  onPlay: ((usi: string) => void) | null;
  className?: string;
}) {
  if (!text || !usi || !onPlay) {
    return (
      <strong className={`truncate font-heading font-black ${className}`}>{text ?? "—"}</strong>
    );
  }
  return (
    <button
      type="button"
      className={`min-w-0 cursor-pointer truncate rounded-md px-1 font-heading font-black text-pv underline decoration-pv/40 decoration-2 underline-offset-3 transition hover:bg-pv-soft ${className}`}
      aria-label={`最善手 ${text} を盤で指す`}
      title="押すと、この手を盤で指します（続けて押すと最善手で進め続けます）"
      onClick={() => onPlay(usi)}
    >
      {text}
    </button>
  );
}

/**
 * 解析の入り切りのボタン。押すと解析を始めて「解析中」（押された状態）になり、もう一度押すと止める。
 * 全体の解析をしているあいだは、読み終えた局面の数も出す
 */
function AnalyzeToggle({
  view,
  total,
  disabled,
  className,
}: {
  view: AnalysisView;
  total: number;
  disabled: boolean;
  className: string;
}) {
  const { engine, passRunning, passStage, verifying, resting } = view;
  const on = engine.status === "loading" || engine.status === "ready";
  // 読み込み中は、ボタンそのものを左から塗って進み具合を見せる（読み終えたら起動を待つあいだ点滅させる）
  const progress = engine.status === "loading" ? engine.progress : null;
  const loadedRatio =
    progress && progress.total > 0 ? Math.min(1, progress.loaded / progress.total) : 0;
  const booting = engine.status === "loading" && progress !== null && loadedRatio >= 1;
  const label =
    engine.status === "loading"
      ? booting
        ? "起動中…"
        : `準備中 ${Math.round(loadedRatio * 100)}%`
      : !on
        ? "解析する"
        : resting
          ? "停止中"
          : passRunning && passStage && !verifying
            ? `解析中 ${passStage.done}/${total + 1}`
            : "解析中";
  return (
    <button
      type="button"
      aria-pressed={on}
      title={
        resting
          ? view.current
            ? `この局面は${CURRENT_LIMIT_S}秒読んだので止めています。別の局面に移ると、また読みます（押すと解析をやめます）`
            : "全体の解析を読み終え、今は読む局面がないので止めています（押すと解析をやめます）"
          : on
            ? "押すと解析を止めます"
            : "このブラウザの中で解析します"
      }
      className={`${className} gap-1.5 aria-pressed:border-pv aria-pressed:bg-pv-soft aria-pressed:text-pv aria-pressed:hover:bg-pv-soft ${booting ? "motion-safe:animate-pulse" : ""}`}
      style={
        engine.status === "loading"
          ? {
              backgroundImage: `linear-gradient(to right, color-mix(in srgb, var(--color-pv) 32%, transparent) ${loadedRatio * 100}%, transparent ${loadedRatio * 100}%)`,
            }
          : undefined
      }
      onClick={on ? view.stop : view.start}
      disabled={!on && disabled}
    >
      {on && (
        <span
          aria-hidden="true"
          className={`size-2 shrink-0 rounded-full ${resting ? "bg-ink-soft" : "bg-pv motion-safe:animate-pulse"}`}
        />
      )}
      <span className="tabular-nums">{label}</span>
    </button>
  );
}

/** 秒にして読みやすく書く（0.2秒・10秒） */
function seconds(ms: number): string {
  return `${Number((ms / 1000).toFixed(1))}秒`;
}

/** 全体の解析にかかるおおよその時間（約50秒・約3分） */
function estimate(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 90 ? `約${s}秒` : `約${Math.round(s / 60)}分`;
}

/**
 * 全体の解析の深さ（1 局面に使う時間）を選ぶ。のばしたら、その時間に満たない局面を読み直す。
 * かかる時間の目安は、並べて読むエンジンの数で割る。今の局面は、これとは別に、同じ局面を最大 CURRENT_LIMIT_MS まで読み続ける
 */
export function PassDepthPicker({
  view,
  total,
  value,
  onChange,
  className = "",
}: {
  view: AnalysisView;
  /** 手数（局面の数は total + 1） */
  total: number;
  value: number;
  onChange: (ms: number) => void;
  className?: string;
}) {
  const positions = total + 1;
  const { evalMs, passStage } = view;
  // エンジンを読み込む前は、このブラウザで並べられる数の見込みを使う（サーバーで描くときと合わせるため、描いたあとに読む）
  const [guess, setGuess] = useState(1);
  useEffect(() => setGuess(expectedEngines()), []);
  const engines = view.engines ?? guess;
  // グラフは、どの局面も少なくともこの時間で読んだ結果（まだ読んでいない局面があれば 0）
  const graphMs = evalMs && evalMs.length > 0 ? Math.min(...evalMs) : 0;
  const parallel = engines > 1 ? `、${engines} 局面ずつ並べて` : "";
  return (
    <div className={`grid gap-1.5 ${className}`}>
      <div className="flex gap-1" role="radiogroup" aria-label="全体の解析で 1 局面を読む時間">
        {PASS_MOVETIMES.map((ms) => (
          <button
            key={ms}
            type="button"
            role="radio"
            aria-checked={value === ms}
            onClick={() => onChange(ms)}
            className="grid min-h-10 flex-1 cursor-pointer place-items-center rounded-lg border-[1.5px] border-line-strong bg-surface px-1 py-0.5 font-heading text-[0.82rem] leading-tight font-black text-ink transition hover:border-pv aria-checked:border-pv aria-checked:bg-pv-soft aria-checked:text-pv"
          >
            {seconds(ms)}
            <span className="text-[0.68rem] font-bold opacity-75">
              {estimate((ms * positions) / engines)}〜
            </span>
          </button>
        ))}
      </div>
      <p className="text-[0.75rem] text-ink-soft" aria-live="polite">
        {passStage
          ? `1 局面 ${seconds(passStage.ms)}ずつ${parallel}読んでいます（${passStage.done}/${positions}）。`
          : graphMs >= value
            ? `グラフは 1 局面 ${seconds(graphMs)}ずつ読んだ結果です。`
            : `「解析する」を押すと、1 局面 ${seconds(value)}ずつ${parallel}読みます。`}
      </p>
      <p className="text-[0.75rem] text-ink-soft">
        長いほど評価値のグラフと悪手の印が正確になりますが、時間がかかり、電池も使います（時間の目安は、見ている局面を読むぶん、もう少しかかります）。全体の解析は、ページを閉じずに離れても続けます。見ている局面は、これとは別に、同じ局面を最大
        {CURRENT_LIMIT_S}秒まで読み続けます（ページを閉じずに離れても、{CURRENT_LIMIT_S}
        秒で止まります）。
      </p>
    </div>
  );
}
