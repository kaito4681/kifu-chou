import { AppIcon } from "../components/AppIcon";

export default function HomePage() {
  return (
    <section className="container-page max-w-205 pt-12 pb-8">
      <div className="grid justify-items-center gap-3 card bg-[radial-gradient(circle_at_50%_0%,var(--color-tint),transparent_70%)] px-6 pt-8 pb-12 text-center">
        <div className="grid justify-items-center pt-10" aria-hidden="true">
          <AppIcon
            size={160}
            decorative
            className="relative z-1 origin-[47%_97%] motion-safe:animate-jump"
          />
          <div className="-mt-3 h-5 w-30 -translate-x-1.5 rounded-[50%] bg-[radial-gradient(closest-side,var(--color-ground-shadow)_40%,transparent)] motion-safe:animate-jump-shadow" />
        </div>
        <p className="mt-2 rounded-full bg-primary-soft px-3 py-0.5 font-heading text-[0.85rem] font-black tracking-widest text-primary">
          開発中
        </p>
        <h1 className="text-[clamp(1.4rem,1rem+2vw,2rem)] font-bold">棋譜管理アプリ</h1>
        <p className="max-w-[34em] [word-break:auto-phrase] text-ink-soft">
          棋譜帳は、棋譜を保存し、あとから見返すためのアプリです。
          <br />
          現在開発中です。
        </p>
      </div>
    </section>
  );
}
