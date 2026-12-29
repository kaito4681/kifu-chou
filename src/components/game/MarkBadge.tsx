import type { CSSProperties } from "react";
import { MARK_LABEL, MARK_SYMBOL, type MoveMark } from "../../analysis/score";

/** 印の色（棋譜の欄・グラフの点・凡例で同じものを使う） */
export const MARK_FILL: Record<MoveMark, string> = {
  blunder: "bg-blunder text-on-blunder border-blunder",
  dubious: "bg-dubious text-on-dubious border-dubious-edge",
};

/** 悪手・疑問手の札（`?? 悪手`、`? 疑問手`）。色だけでなく記号でも分かるようにする */
export function MarkBadge({
  mark,
  prefix = "",
  short = false,
  className = "",
}: {
  mark: MoveMark;
  /** 印の前に付ける言葉（`12手目は`） */
  prefix?: string;
  /** スマホでは記号だけを見せる（言葉は読み上げだけ）。狭い棋譜の欄で、隣の手に重ならないように */
  short?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 leading-[1.5] font-extrabold whitespace-nowrap ${MARK_FILL[mark]} ${className}`}
    >
      <span aria-hidden="true" className="font-black">
        {MARK_SYMBOL[mark]}
      </span>
      {/* 「6手目は」は読み上げだけ。見た目に出すと最善手の欄を押し出す */}
      {prefix && <span className="sr-only">{prefix}</span>}
      <span className={short ? "max-md:sr-only" : ""}>{MARK_LABEL[mark]}</span>
    </span>
  );
}

/** グラフの点（凡例でも使う） */
export function MarkDot({
  mark,
  className = "",
  style,
}: {
  mark: MoveMark;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-full border-[1.5px] ${MARK_FILL[mark]} ${className}`}
      style={style}
    />
  );
}
