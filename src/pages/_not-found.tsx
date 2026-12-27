import { Link } from "@void/react";
import type { ErrorPageProps } from "@void/react";

export default function NotFoundPage({ error }: ErrorPageProps) {
  return (
    <section className="container-page max-w-205 pt-12 pb-8">
      <div className="grid justify-items-center gap-3 card px-6 py-12 text-center">
        <p className="font-heading text-[2rem] font-black text-ink-soft">404</p>
        <h1 className="text-[clamp(1.2rem,1rem+1vw,1.5rem)] font-bold">
          {error.message && error.message !== "Not Found"
            ? error.message
            : "ページが見つかりません"}
        </h1>
        <p className="text-ink-soft">URL が間違っているか、削除された可能性があります。</p>
        <Link
          href="/"
          className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 py-2 font-heading font-black text-on-primary no-underline transition hover:bg-primary-hover hover:text-on-primary"
        >
          トップへ
        </Link>
      </div>
    </section>
  );
}
