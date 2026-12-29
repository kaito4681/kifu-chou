import { useEffect, useRef } from "react";
import type { Variation } from "../../shogi/board-view";
import { button } from "../ui";

const chip =
  "inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-1.5 font-heading text-[0.88rem] font-extrabold tabular-nums transition pointer-coarse:min-h-11";

/**
 * 盤で指した分岐の手順。今の手に色を付け、押すとその手に移る。
 * 本譜に戻っても分岐は覚えておくので、「分岐に戻る」で続きから見られる。
 */
export function VariationPanel({
  variation,
  texts,
  active,
  onSelect,
  onReturn,
  onResume,
  onDiscard,
  shown = false,
  className = "",
}: {
  variation: Variation;
  /** 分岐の指し手（日本語） */
  texts: readonly string[];
  /** 分岐を盤で見ているか */
  active: boolean;
  onSelect: (index: number) => void;
  onReturn: () => void;
  onResume: () => void;
  onDiscard: () => void;
  /** スマホで分岐の欄が選ばれているか（隠れているあいだはスクロールできないので、開いたときに動かす） */
  shown?: boolean;
  className?: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const from = variation.edited ? "編集した局面から" : `本譜の${variation.branchPly}手目から`;
  const number = (i: number) => (variation.edited ? i + 1 : variation.branchPly + i + 1);

  // 今の手が見えるよう、欄の中だけをスクロールする
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-index="${variation.index}"]`);
    if (!list || !row) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: top - list.clientHeight / 2 + row.offsetHeight / 2 });
    }
  }, [variation.index, shown]);

  return (
    <section
      className={`grid gap-2 card px-4 pt-3 pb-3 max-md:pt-2 ${active ? "ring-2 ring-variation/60" : ""} ${className}`}
      aria-labelledby="variation-title"
    >
      {/* スマホでは欄が低いので折り返さず、どこからの分岐かの説明を省略する */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 max-md:flex-nowrap max-md:gap-x-2">
        <h2
          id="variation-title"
          className="flex min-w-0 items-baseline gap-2 text-[0.95rem] font-black"
        >
          <span className="shrink-0 text-variation">分岐</span>
          <span className="min-w-0 truncate text-[0.78rem] font-bold text-ink-soft">
            {from}・{texts.length}手
          </span>
        </h2>
        <div className="flex shrink-0 items-center gap-1.5">
          {active ? (
            <button
              type="button"
              className={`${button("secondary", "sm")} min-h-10 max-md:px-3`}
              onClick={onReturn}
            >
              本譜に戻る
            </button>
          ) : (
            <button
              type="button"
              className={`${button("secondary", "sm")} min-h-10 max-md:px-3`}
              onClick={onResume}
            >
              分岐に戻る
            </button>
          )}
          <button
            type="button"
            className={`${button("secondary", "sm")} min-h-10 max-md:px-3`}
            onClick={onDiscard}
            aria-label="分岐を消す"
          >
            消す
          </button>
        </div>
      </div>
      <ol
        ref={listRef}
        className="flex max-h-40 flex-wrap items-center gap-0.5 overflow-y-auto overscroll-contain"
        aria-label="分岐の手順"
      >
        <li data-index={0}>
          <button
            type="button"
            aria-current={active && variation.index === 0 ? "step" : undefined}
            className={`${chip} ${active && variation.index === 0 ? "bg-variation text-surface" : "text-ink-soft hover:bg-variation-soft"}`}
            onClick={() => onSelect(0)}
          >
            {variation.edited ? "編集した局面" : "分岐の前"}
          </button>
        </li>
        {texts.map((text, i) => {
          const current = active && variation.index === i + 1;
          return (
            <li key={`${i}-${text}`} data-index={i + 1}>
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                className={`${chip} ${current ? "bg-variation text-surface" : "hover:bg-variation-soft"}`}
                onClick={() => onSelect(i + 1)}
              >
                <span className={`text-[0.72rem] ${current ? "opacity-85" : "text-ink-soft"}`}>
                  {number(i)}
                </span>
                {text}
              </button>
            </li>
          );
        })}
      </ol>
      {texts.length === 0 && (
        <p className="text-[0.8rem] text-ink-soft">盤の駒を動かすと、ここに手順が並びます。</p>
      )}
    </section>
  );
}
