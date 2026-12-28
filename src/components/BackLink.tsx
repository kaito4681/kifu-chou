import { Link } from "@void/react";
import { ArrowLeftIcon } from "./icons";

/** ページの左上の「対局一覧」へ戻るリンク */
export function BackLink({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`-ml-1 inline-flex min-h-11 items-center gap-1 self-start px-1 text-[0.9rem] font-extrabold text-ink-soft no-underline ${className}`}
    >
      <ArrowLeftIcon size={18} />
      対局一覧
    </Link>
  );
}
