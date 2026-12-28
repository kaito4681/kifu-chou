import type { GraphData } from "../../analysis/graph";
import { graphSummary } from "../../analysis/graph";
import { describeScore, formatScore, MARK_LABEL, MARK_SYMBOL } from "../../analysis/score";
import type { AnalysisView } from "../../analysis/useAnalysis";
import type { KifRecord } from "../../shogi/kif";
import { pvToText } from "../../shogi/pv";
import { button } from "../ui";
import { EvalGraph } from "./EvalGraph";
import { MarkBadge, MarkDot } from "./MarkBadge";

function megabytes(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

/**
 * 解析（評価値のグラフ・今の局面の最善手と読み筋）。
 * 解析はこのブラウザの中だけで行い、結果もこのブラウザに保存する（サーバーには送らない）。
 */
export function AnalysisPanel({
  view,
  graph,
  record,
  total,
  ply,
  onSelect,
}: {
  view: AnalysisView;
  graph: GraphData | null;
  /** 読み込んだ棋譜。読み込み中は null */
  record: KifRecord | null;
  total: number;
  ply: number;
  onSelect: (ply: number) => void;
}) {
  const { engine, evals, current, passRunning, verifying } = view;
  // 今の局面は、じっくり読んだ結果（途中でも）を優先し、なければ（長く読んだ結果を優先して）全体の解析の結果を見せる
  const shown =
    (current?.ply === ply ? current.eval : null) ?? graph?.evals[ply] ?? evals?.[ply] ?? null;
  const score = formatScore(shown?.score);
  const pv = record && shown ? pvToText(record, ply, shown.pv) : [];
  const done = evals ? evals.filter((e) => e !== null).length : 0;
  const mark = graph?.marks[ply] ?? null;
  const thinking = engine.status === "ready" && current?.ply === ply && !current.final;

  return (
    <section
      className="grid w-full max-w-140 gap-2 card px-4 pt-3 pb-3.5"
      aria-labelledby="analysis-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="analysis-title" className="text-[0.95rem] font-black">
          解析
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
            disabled={!record || engine.status === "loading"}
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
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="flex items-baseline gap-1.5">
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
              <span className="text-[0.8rem] text-ink-soft">最善手</span>
              <strong className="font-heading font-black">{pv[0] ?? "—"}</strong>
            </p>
            {mark && <MarkBadge mark={mark} prefix={`${ply}手目は`} className="text-[0.8rem]" />}
            {thinking && <span className="text-[0.75rem] text-ink-soft">読んでいます…</span>}
          </div>
          <p className="min-h-[1.5em] text-[0.85rem] break-words text-ink-soft">
            <span className="mr-1.5">読み筋</span>
            <span className="text-ink">{pv.length > 0 ? pv.join(" ") : "—"}</span>
          </p>
          {graph && (
            <>
              <EvalGraph
                data={graph}
                summary={graphSummary(graph.evals)}
                total={total}
                ply={ply}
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
