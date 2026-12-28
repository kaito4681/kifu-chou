import { describeScore, formatScore, formatSettings } from "../../analysis/display";
import type { GameAnalysis } from "../../analysis/types";
import type { KifRecord } from "../../shogi/kif";
import { pvToText } from "../../shogi/pv";
import { EvalGraph } from "./EvalGraph";

const ANALYSIS_DOC = "https://github.com/kaito4681/shogi-wars-kifu/blob/main/docs/analysis.md";

/**
 * 解析結果（評価値・最善手・読み筋とグラフ）。手数は再生と同じものを使う。
 * 解析はこのアプリでは行わない。利用者のパソコンで tools/analyze を動かして送る（docs/analysis.md）。
 */
export function AnalysisPanel({
  analysis,
  record,
  total,
  ply,
  onSelect,
}: {
  analysis: GameAnalysis | null;
  /** 読み込んだ棋譜。読み込み中は null（読み筋を文字にできないので USI のまま出さず、空にする） */
  record: KifRecord | null;
  total: number;
  ply: number;
  onSelect: (ply: number) => void;
}) {
  if (!analysis) {
    return (
      <p className="w-full max-w-140 text-center text-[0.8rem] text-ink-soft">
        評価値のグラフは、自分のパソコンで解析ツールを動かすと出ます（
        <a href={ANALYSIS_DOC} target="_blank" rel="noreferrer" className="underline">
          使い方
        </a>
        ）。
      </p>
    );
  }
  const current = analysis.plies[ply];
  const score = formatScore(current);
  const pv = record && current ? pvToText(record, ply, current.pv) : [];
  const settings = formatSettings(analysis.settings);
  return (
    <section
      className="grid w-full max-w-140 gap-2 card px-4 pt-3 pb-3.5"
      aria-labelledby="analysis-title"
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="analysis-title" className="text-[0.95rem] font-black">
          解析
        </h2>
        <p className="flex items-baseline gap-1.5">
          <span className="text-[0.8rem] text-ink-soft">評価値</span>
          <strong
            className="font-heading text-[1.1rem] font-black tabular-nums"
            title={describeScore(current) ?? undefined}
          >
            {score ?? "—"}
          </strong>
          {score && <span className="sr-only">（{describeScore(current)}）</span>}
        </p>
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="text-[0.8rem] text-ink-soft">最善手</span>
          <strong className="font-heading font-black">{pv[0] ?? "—"}</strong>
        </p>
      </div>
      <p className="min-h-[1.5em] text-[0.85rem] break-words text-ink-soft">
        <span className="mr-1.5">読み筋</span>
        <span className="text-ink">{pv.length > 0 ? pv.join(" ") : "—"}</span>
      </p>
      <EvalGraph plies={analysis.plies} total={total} ply={ply} onSelect={onSelect} />
      <p className="text-[0.75rem] text-ink-soft">
        先手から見た値です（上が先手よし）。グラフを押すとその手に移ります。
        <br />
        {analysis.engine}
        {settings && `・${settings}`}
      </p>
    </section>
  );
}
