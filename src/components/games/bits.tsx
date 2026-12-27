import type { ReactNode } from "react";
import { OUTCOME_LABEL, OUTCOME_MARK } from "../../games/labels";
import type { RowOutcome } from "../../games/outcome";

const OUTCOME_STYLE: Readonly<Record<RowOutcome, string>> = {
  win: "bg-win-soft text-win",
  loss: "bg-loss-soft text-loss",
  draw: "bg-draw-soft text-draw",
  unknown: "border-[1.5px] border-dashed border-line-strong bg-tint text-ink-soft",
  others: "bg-tint text-ink-soft",
  unanswered: "border-[1.5px] border-dashed border-primary bg-primary-soft text-primary",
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

/** 小さな札（持ち時間・手番・出どころ）。 */
export function Tag({
  children,
  tone = "plain",
}: {
  children: ReactNode;
  tone?: "plain" | "accent";
}) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 text-[0.78rem] leading-[1.6] font-extrabold whitespace-nowrap ${
        tone === "accent" ? "bg-primary-soft text-primary" : "bg-tint text-ink-soft"
      }`}
    >
      {children}
    </span>
  );
}

export const primaryButton =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-5 py-2 font-heading font-black text-on-primary transition hover:bg-primary-hover hover:text-on-primary disabled:cursor-default disabled:opacity-60";

export const secondaryButton =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border-[1.5px] border-line-strong bg-surface px-5 py-2 font-heading font-black text-ink transition hover:border-primary hover:text-primary disabled:cursor-default disabled:opacity-60";

export const linkButton =
  "inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-1 font-extrabold text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover";

export const iconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-ink-soft transition hover:bg-tint hover:text-ink";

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
