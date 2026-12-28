import { useId, useRef } from "react";
import type { GraphData } from "../../analysis/graph";
import { GRAPH_LIMIT } from "../../analysis/score";
import { MarkDot } from "./MarkBadge";

/** グラフの中の座標。横は手数、縦は評価値（上が先手） */
const HEIGHT = 2 * GRAPH_LIMIT;

/** 点数のある局面をつないだ線。点数のない局面で線を切る */
function linePaths(values: readonly (number | null)[]): string[] {
  const paths: string[] = [];
  let current = "";
  values.forEach((v, x) => {
    if (v === null) {
      if (current) paths.push(current);
      current = "";
      return;
    }
    current += `${current ? "L" : "M"}${x} ${GRAPH_LIMIT - v} `;
  });
  if (current) paths.push(current);
  return paths;
}

/** 真ん中の線から評価値までを塗る形（点数のない局面は 0 とみなす） */
function areaPath(values: readonly (number | null)[]): string {
  const last = values.length - 1;
  const points = values.map((v, x) => `L${x} ${GRAPH_LIMIT - (v ?? 0)}`).join(" ");
  return `M0 ${GRAPH_LIMIT} ${points} L${last} ${GRAPH_LIMIT} Z`;
}

/**
 * 評価値のグラフ（先手から見た値、±3000 で切る。詰みは端に描く）。悪手・疑問手には点を打つ。
 * 押した・なぞった位置の手数に移る（onSelect がなければ動かさない）。キーボードでは再生のボタンやスライダーで動かす。
 */
export function EvalGraph({
  data,
  summary,
  total,
  ply,
  branchPly = null,
  onSelect,
}: {
  data: GraphData;
  /** 読み上げ用の要約 */
  summary: string;
  /** 棋譜の手数（解析が途中までのときも、横幅はこの手数に合わせる） */
  total: number;
  ply: number;
  /** 分岐を見ているなら、分岐した手数（印を付ける） */
  branchPly?: number | null;
  /** 押した手数に移る。null なら押しても動かさない（盤面の編集中） */
  onSelect: ((ply: number) => void) | null;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const id = useId();
  const dragging = useRef(false);
  const width = Math.max(1, total);
  const values = data.values.slice(0, total + 1);
  const current = values[ply] ?? null;

  const select = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!onSelect || !rect || rect.width === 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSelect(Math.round(ratio * total));
  };

  const dot = (x: number, y: number) => ({
    left: `${(x / width) * 100}%`,
    top: `${((GRAPH_LIMIT - y) / HEIGHT) * 100}%`,
  });

  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${summary}${branchPly !== null ? `。${branchPly}手目から分岐しています` : ""}${onSelect ? "。グラフを押すと、その手数の局面に移ります" : ""}`}
        className={`block h-28 w-full touch-pan-y ${onSelect ? "cursor-pointer" : ""} rounded-xl border-[1.5px] border-line-strong bg-surface sm:h-32`}
        onPointerDown={(e) => {
          if (!onSelect) return;
          dragging.current = true;
          // 枠の外までなぞっても追えるようにする（捕まえられないときは押した位置だけで動かす）
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // 何もしない
          }
          select(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging.current) select(e.clientX);
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {/* 先手がよい側（上）と後手がよい側（下）で色を分ける */}
        <clipPath id={`${id}-upper`}>
          <rect x={0} y={0} width={width} height={GRAPH_LIMIT} />
        </clipPath>
        <clipPath id={`${id}-lower`}>
          <rect x={0} y={GRAPH_LIMIT} width={width} height={GRAPH_LIMIT} />
        </clipPath>
        {values.length > 1 && (
          <>
            <path d={areaPath(values)} clipPath={`url(#${id}-upper)`} className="fill-primary/25" />
            <path d={areaPath(values)} clipPath={`url(#${id}-lower)`} className="fill-loss/25" />
          </>
        )}
        <line
          x1={0}
          x2={width}
          y1={GRAPH_LIMIT}
          y2={GRAPH_LIMIT}
          className="stroke-line-strong"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {linePaths(values).map((d) => (
          <path
            key={d}
            d={d}
            fill="none"
            className="stroke-ink"
            strokeWidth={1.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {branchPly !== null ? (
          <line
            x1={branchPly}
            x2={branchPly}
            y1={0}
            y2={HEIGHT}
            className="stroke-variation"
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <line
            x1={ply}
            x2={ply}
            y1={0}
            y2={HEIGHT}
            className="stroke-ink-soft"
            strokeDasharray="3 3"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {branchPly !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 -translate-x-1/2 rounded-full bg-variation px-1.5 text-[0.65rem] leading-[1.4] font-black text-surface"
          style={{ left: `${Math.max(6, Math.min(94, (branchPly / width) * 100))}%` }}
        >
          分岐
        </span>
      )}
      {/* 円は縦横の縮み方が違うと潰れるので、SVG の外に重ねる */}
      {data.marks.slice(0, total + 1).map((mark, n) => {
        const v = values[n];
        if (!mark || v === null || v === undefined) return null;
        return (
          <MarkDot
            key={n}
            mark={mark}
            className={`pointer-events-none absolute -translate-1/2 ring-1 ring-surface ${
              mark === "blunder" ? "size-3" : "size-2.5"
            }`}
            style={dot(n, v)}
          />
        );
      })}
      {current !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-2.5 -translate-1/2 rounded-full border-2 border-surface bg-ink"
          style={dot(ply, current)}
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 left-2 text-[0.7rem] font-bold text-ink-soft"
      >
        ☗先手
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1 left-2 text-[0.7rem] font-bold text-ink-soft"
      >
        ☖後手
      </span>
    </div>
  );
}
