import { Link } from "@void/react";
import { ArrowLeftIcon } from "./icons";

/** ページの左上の「棋譜一覧」へ戻るリンク */
export function BackLink() {
  return (
    <Link
      href="/"
      className="-ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-[0.9rem] font-extrabold text-ink-soft no-underline"
    >
      <ArrowLeftIcon size={18} />
      棋譜一覧
    </Link>
  );
}
