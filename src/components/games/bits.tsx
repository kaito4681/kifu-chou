import type { ReactNode } from "react";
import { OUTCOME_LABEL, OUTCOME_MARK } from "../../games/labels";
import type { RowOutcome } from "../../games/outcome";

const OUTCOME_STYLE: Readonly<Record<RowOutcome, string>> = {
  win: "bg-win-soft text-win",
  loss: "bg-loss-soft text-loss",
  draw: "bg-draw-soft text-draw",
  unknown: "border-[1.5px] border-dashed border-line-strong bg-tint text-ink-soft",
  others: "bg-tint text-ink-soft",
  unanswered: "border-[1.5px] border-dashed border-primary bg-primary-soft text-primary-ink",
};

/** 結果を文字で書くときの色 */
export const OUTCOME_TEXT: Readonly<Record<RowOutcome, string>> = {
  win: "text-win",
  loss: "text-loss",
  draw: "text-draw",
  unknown: "text-ink-soft",
  others: "text-ink-soft",
  unanswered: "text-primary-ink",
};

/**
 * 自分から見た結果の印（勝・負・分…）。読み上げでは「勝ち」などと読む。
 * 横に結果を文字でも書くときは decorative にして、二度読ませない。
 */
export function OutcomeBadge({
  outcome,
  size = "md",
  decorative = false,
}: {
  outcome: RowOutcome;
  size?: "md" | "lg";
  decorative?: boolean;
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-xl font-heading font-black ${
        size === "lg"
          ? "size-11 text-[1.2rem] md:size-14 md:text-[1.5rem]"
          : "size-11 text-[1.2rem]"
      } ${OUTCOME_STYLE[outcome]}`}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": OUTCOME_LABEL[outcome] })}
    >
      {OUTCOME_MARK[outcome]}
    </span>
  );
}

/** 小さな札（持ち時間・出どころ）。 */
export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-0.5 rounded-md bg-tint px-1.5 text-[0.78rem] leading-[1.6] font-extrabold whitespace-nowrap text-ink-soft">
      {children}
    </span>
  );
}

/** 自分の側を示す小さな札 */
export function MeTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`shrink-0 rounded-full bg-primary-soft px-2 text-[0.72rem] leading-[1.7] font-black text-primary-ink ${className}`}
    >
      あなた
    </span>
  );
}

/** 閉じる（×）の印 */
export function CloseIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
