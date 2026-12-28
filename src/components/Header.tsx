import { Link } from "@void/react";
import type { AppUser } from "../shared";
import { AppIcon } from "./AppIcon";
import { UserIcon } from "./icons";
import { ThemeToggle } from "./ThemeToggle";
import { button } from "./ui";

export type HeaderProps = {
  user: AppUser | null;
  onLogin?: () => void;
};

const headerButton = button("secondary", "sm");

export function Header({ user, onLogin }: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/88 pt-[env(safe-area-inset-top,0px)] backdrop-blur-[10px]">
      <div className="container-page flex h-15 items-center gap-4">
        <Link
          href="/"
          className="group inline-flex min-h-11 items-center gap-2 font-heading text-[1.15rem] font-black tracking-[0.01em] no-underline hover:text-inherit"
          aria-label="棋譜帳 トップへ"
        >
          <AppIcon
            size={36}
            decorative
            className="shrink-0 origin-[47%_97%] motion-safe:group-hover:animate-hop motion-safe:group-focus-visible:animate-hop"
          />
          棋譜帳
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {user && (
            <Link
              href="/mypage"
              className={`${headerButton} max-md:w-11 max-md:px-0`}
              aria-label="マイページ"
            >
              <UserIcon size={18} />
              <span className="max-md:hidden">マイページ</span>
            </Link>
          )}
          {user ? (
            <form method="post" action="/logout">
              <button type="submit" className={headerButton}>
                <LogOutIcon />
                ログアウト
              </button>
            </form>
          ) : (
            onLogin && (
              <button type="button" className={headerButton} onClick={onLogin}>
                ログイン
              </button>
            )
          )}
        </div>
      </div>
    </header>
  );
}

function LogOutIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}
