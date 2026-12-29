/**
 * 画面で共通に使う部品の見た目。
 * ボタンと札は角を丸めきった形、入力欄と内側の枠は rounded-xl、ページの上の箱は card（rounded-card）にそろえる。
 * 押せるものは高さを 44px 以上にする。
 */

const buttonBase =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full font-heading font-black whitespace-nowrap no-underline transition disabled:cursor-default disabled:opacity-50";

const buttonVariant = {
  // a:hover の文字色（朱色）で白い文字が消えないよう、hover でも文字色を決めておく
  primary: "bg-primary text-on-primary hover:text-on-primary not-disabled:hover:bg-primary-hover",
  secondary:
    "border-[1.5px] border-line-strong bg-surface text-ink not-disabled:hover:border-primary not-disabled:hover:text-primary-ink",
} as const;

const buttonSize = {
  md: "px-5 py-2",
  sm: "px-4 py-1.5 text-[0.88rem]",
} as const;

export function button(
  variant: keyof typeof buttonVariant = "secondary",
  size: keyof typeof buttonSize = "md",
): string {
  return `${buttonBase} ${buttonVariant[variant]} ${buttonSize[size]}`;
}

export const primaryButton = button("primary");
export const secondaryButton = button("secondary");

/** 丸いアイコンだけのボタン（ヘッダーのテーマ切り替えなど） */
export const roundIconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] border-line-strong bg-surface text-ink transition hover:border-primary hover:text-primary-ink";

/** 枠のないアイコンだけのボタン（閉じる×など） */
export const iconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-ink-soft transition hover:bg-tint hover:text-ink";

/** 文の中に置く、リンクの見た目のボタン */
export const linkButton =
  "inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-1 font-extrabold text-primary-ink underline decoration-1 underline-offset-4 hover:decoration-2";

/** 1 行の入力欄 */
export const field =
  "min-h-11 min-w-0 rounded-xl border-[1.5px] border-line-strong bg-surface px-3.5 py-1.5 text-base text-ink transition placeholder:text-ink-soft focus-visible:border-primary";

/** ページの上に出すお知らせの帯 */
export const notice = {
  info: "rounded-card border-[1.5px] border-line-strong bg-surface",
  ok: "rounded-card border-[1.5px] border-win bg-win-soft/50",
  error: "rounded-card border-[1.5px] border-primary bg-primary-soft/60",
} as const;

/** スマホで、外側の箱（card）の中に入れたときに枠と影を消す（箱の中に箱を重ねない） */
export const flatOnMobile =
  "max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none";
