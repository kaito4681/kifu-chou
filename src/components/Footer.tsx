import { AppIcon } from "./AppIcon";

function currentYear(): string {
  return new Intl.DateTimeFormat("en", { timeZone: "Asia/Tokyo", year: "numeric" }).format(
    new Date(),
  );
}

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line pt-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-[0.85rem] text-ink-soft">
      <div className="container-page flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <span className="inline-flex items-center gap-2 font-heading text-base font-black tracking-[0.01em] text-ink">
            <AppIcon size={28} decorative className="shrink-0" />
            棋譜帳
          </span>
          <p className="mt-2">棋譜管理アプリ</p>
        </div>
        <div className="grid gap-0.5 text-[0.78rem] md:text-right">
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
