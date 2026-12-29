import { Link } from "@void/react";
import { AppIcon } from "./AppIcon";

function currentYear(): string {
  return new Intl.DateTimeFormat("en", { timeZone: "Asia/Tokyo", year: "numeric" }).format(
    new Date(),
  );
}

export function Footer() {
  return (
    <footer
      data-site-chrome
      className="mt-16 border-t border-line pt-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-[0.85rem] text-ink-soft"
    >
      <div className="container-page flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <span className="inline-flex items-center gap-2 font-heading text-base font-black tracking-[0.01em] text-ink">
            <AppIcon size={28} decorative className="shrink-0" />
            棋譜帳
          </span>
          <p className="mt-2">将棋ウォーズの棋譜を残すアプリ</p>
          <nav aria-label="フッター" className="mt-1">
            <Link
              href="/usage"
              className="-ml-1 inline-flex min-h-11 items-center px-1 font-extrabold text-ink-soft"
            >
              使い方
            </Link>
            <Link
              href="/licenses"
              className="ml-3 inline-flex min-h-11 items-center px-1 font-extrabold text-ink-soft"
            >
              ライセンス
            </Link>
          </nav>
        </div>
        <div className="grid gap-0.5 text-[0.78rem] md:text-right">
          <p>
            棋譜帳は個人が作った非公式のアプリで、HEROZ 株式会社・将棋ウォーズとは関係ありません。
          </p>
          <p>「将棋ウォーズ」は HEROZ 株式会社の商標または登録商標です。</p>
          <p>
            <small className="text-[smaller]" suppressHydrationWarning>
              © {currentYear()} 棋譜帳
            </small>
          </p>
        </div>
      </div>
    </footer>
  );
}
