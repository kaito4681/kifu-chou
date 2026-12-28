import type { GraphData } from "../../analysis/graph";
import { graphSummary } from "../../analysis/graph";
import { targetKey } from "../../analysis/runner";
import { describeScore, formatScoreCompact, MARK_LABEL, MARK_SYMBOL } from "../../analysis/score";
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

/** 読み筋を出す手数。これより先は省く */
export const PV_LIMIT = 12;

/** 読み筋の 1 手（押すとその手まで盤で見る）。狭い画面では余白を詰めて 1 行に多く並べる */
const pvChip =
  "inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-1 font-heading text-[0.88rem] font-extrabold tabular-nums transition min-[400px]:px-1.5 pointer-coarse:min-h-11";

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
  /** 読み筋を閉じるボタンの言葉（本譜に戻る・分岐に戻る） */
  closeLabel: string;
}) {
  const { engine, evals, current, passRunning, verifying } = view;
  const key = position?.target ? targetKey(position.target) : null;
  const ply = position?.ply ?? null;
  // 今の局面は、じっくり読んだ結果（途中でも）を優先し、なければ（長く読んだ結果を優先して）全体の解析の結果を見せる
  const live = key !== null && current?.key === key ? current.eval : null;
  const shown = live ?? (ply !== null ? (graph?.evals[ply] ?? evals?.[ply] ?? null) : null);
  // 1 行に収めるため短く書く（詰みは `☗12手詰`。くわしい書き方は title と読み上げで伝える）
  const score = formatScoreCompact(shown?.score);
  const pvMoves = (shown?.pv ?? []).slice(0, PV_LIMIT);
  const pvTexts = position && shown ? pvTextsOnLine(position.line, position.origin, pvMoves) : [];
  const pvTruncated = (shown?.pv.length ?? 0) > PV_LIMIT;
  const done = evals ? evals.filter((e) => e !== null).length : 0;
  const mark = ply !== null ? (graph?.marks[ply] ?? null) : null;
  const thinking =
    engine.status === "ready" && key !== null && current?.key === key && !current.final;
  const unavailable = position && !position.target ? position.unavailable : null;

  return (
    <section className="grid w-full gap-2 card px-4 pt-3 pb-3.5" aria-labelledby="analysis-title">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="analysis-title" className="text-[0.95rem] font-black">
          解析
          {ply === null && position && (
            <span className="ml-2 rounded-full bg-variation-soft px-2 py-0.5 align-[0.1em] text-[0.72rem] font-black text-variation">
              分岐の局面
            </span>
          )}
        </h2>
        {engine.status === "ready" && passRunning ? (
          <button type="button" className={button("secondary", "sm")} onClick={view.stopPass}>
            {verifying ? "止める" : `止める（${done} / ${total + 1}）`}
          </button>
        ) : (
          <button
            type="button"
            className={button("primary", "sm")}
            onClick={view.start}
            disabled={!position || engine.status === "loading"}
          >
            {engine.status === "loading" ? "準備中…" : "解析する"}
          </button>
        )}
      </div>

      {engine.status === "idle" && !evals && (
        <p className="text-[0.8rem] text-ink-soft">
          このブラウザの中で将棋エンジンを動かして、評価値のグラフと最善手を出します。初めは約 5MB
          を読み込みます。
        </p>
      )}
      {engine.status === "loading" && (
        <div className="grid gap-1" aria-live="polite">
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
        <p role="alert" className="text-[0.85rem] font-extrabold text-primary-ink">
          解析できませんでした: {engine.message}
        </p>
      )}

      {(evals || engine.status === "ready") && (
        <>
          {unavailable ? (
            <p className="text-[0.85rem] text-ink-soft">{unavailable}</p>
          ) : (
            // 印の有無で折り返すと下の欄が動くので、1 行に収める（最善手が長ければ省略する）
            <div className="flex min-w-0 flex-nowrap items-baseline gap-x-3 sm:gap-x-4">
              <p className="flex shrink-0 items-baseline gap-1.5">
                <span className="text-[0.8rem] text-ink-soft">評価値</span>
                <strong
                  className="font-heading text-[1.1rem] font-black tabular-nums"
                  title={describeScore(shown?.score) ?? undefined}
                >
                  {score ?? "—"}
                </strong>
                {score && <span className="sr-only">（{describeScore(shown?.score)}）</span>}
              </p>
              <p className="flex min-w-0 items-baseline gap-1.5">
                <span className="shrink-0 text-[0.8rem] text-ink-soft">最善手</span>
                <strong className="truncate font-heading font-black">{pvTexts[0] ?? "—"}</strong>
              </p>
              {mark && (
                <MarkBadge mark={mark} prefix={`${ply}手目は`} className="shrink-0 text-[0.8rem]" />
              )}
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
              <div className="grid gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[0.8rem] text-ink-soft">
                    <span id="pv-label">読み筋</span>
                    {/* 評価値の行に出すと折り返して下が動くので、ここに出す */}
                    {thinking && <span className="ml-2 text-[0.75rem]">読んでいます…</span>}
                  </span>
                  <button
                    type="button"
                    className={`${button("secondary", "sm")} min-h-10`}
                    disabled={pvTexts.length === 0}
                    onClick={() => onOpenPv(pvMoves.slice(0, pvTexts.length), 1)}
                  >
                    <span aria-hidden="true">▶</span> 読み筋を見る
                  </button>
                </div>
                {/*
                  読み筋の長さで下が動かないよう、12 手（4 行）が収まる高さに決めておく。
                  手が長くて 5 行目にはみ出しても高さは変えず、スクロールもさせずに隠す
                */}
                <ol
                  className="relative flex h-[9.5rem] flex-wrap content-start items-center gap-x-0.5 gap-y-0.5 overflow-hidden text-ink pointer-coarse:h-[11.5rem]"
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
                          onClick={() => onOpenPv(pvMoves.slice(0, pvTexts.length), i + 1)}
                        >
                          {text}
                        </button>
                      </li>
                    ))
                  )}
                  {pvTexts.length === PV_LIMIT && pvTruncated && (
                    // 並びに入れると折り返しが変わって手がずれるので、枠の右下に重ねる
                    <li
                      className="pointer-events-none absolute right-1 bottom-0 text-ink-soft"
                      aria-label="この先は省略"
                    >
                      …
                    </li>
                  )}
                </ol>
              </div>
            )
          )}

          {graph && (
            <>
              <EvalGraph
                data={graph}
                summary={graphSummary(graph.evals)}
                total={total}
                ply={graphPly}
                branchPly={branchPly}
                onSelect={onSelect}
              />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.75rem] text-ink-soft">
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
  const ctrl =
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] border-line-strong bg-surface text-ink transition enabled:hover:border-pv enabled:hover:text-pv disabled:cursor-default disabled:opacity-35 pointer-coarse:size-11";
  return (
    <div className="grid gap-1.5 rounded-xl border-[1.5px] border-pv/50 bg-pv-soft/60 px-2.5 py-2">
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
