import { Link } from "@void/react";
import { useEffect, useId, useRef, useState } from "react";
import type { AppUser } from "../shared";
import { AppIcon } from "./AppIcon";
import { ThemeToggle } from "./ThemeToggle";

export type HeaderProps = {
  user: AppUser | null;
  onLogin?: () => void;
  onLogout?: () => void;
};

export function Header({ user, onLogin, onLogout }: HeaderProps) {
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
          {user ? (
            <UserMenu user={user} onLogout={onLogout} />
          ) : (
            onLogin && (
              <button
                type="button"
                className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-line-strong px-4 py-2 font-heading text-[0.88rem] leading-[1.3] font-black whitespace-nowrap text-ink transition hover:border-primary hover:text-primary"
                onClick={onLogin}
              >
                ログイン
              </button>
            )
          )}
        </div>
      </div>
    </header>
  );
}

function UserMenu({ user, onLogout }: { user: AppUser; onLogout?: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      className="relative"
      ref={rootRef}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="group inline-flex min-h-11 max-w-65 cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-line bg-surface py-1 pr-2 pl-1 text-[0.88rem] font-extrabold hover:border-line-strong md:pr-2.5"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${user.name} のメニュー`}
        onClick={() => setOpen((v) => !v)}
      >
        <Avatar user={user} />
        <span className="truncate max-md:hidden">{user.name}</span>
        <ChevronDown />
      </button>
      <div
        className="absolute top-[calc(100%+8px)] right-0 w-max max-w-[min(320px,calc(100vw-2*var(--gutter)))] min-w-55 rounded-[14px] border border-line bg-surface p-2 shadow-pop"
        id={panelId}
        hidden={!open}
      >
        <div className="mb-1.5 grid border-b border-dashed border-line px-2.5 pt-2 pb-2.5 leading-normal wrap-anywhere">
          <strong>{user.name}</strong>
          <span className="text-[0.85rem] text-ink-soft">{user.email}</span>
        </div>
        <button
          type="button"
          className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left font-extrabold hover:bg-tint hover:text-primary focus-visible:bg-tint focus-visible:text-primary"
          onClick={() => {
            setOpen(false);
            onLogout?.();
          }}
        >
          <LogOutIcon />
          ログアウト
        </button>
      </div>
    </div>
  );
}

function Avatar({ user }: { user: AppUser }) {
  return (
    <span
      className="grid size-8.5 shrink-0 place-items-center overflow-hidden rounded-full bg-win-soft font-heading font-black text-win"
      aria-hidden="true"
    >
      {user.image ? (
        <img
          className="size-full object-cover"
          src={user.image}
          alt=""
          width={34}
          height={34}
          referrerPolicy="no-referrer"
        />
      ) : (
        initialOf(user.name)
      )}
    </span>
  );
}

function initialOf(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : "?";
}

function ChevronDown() {
  return (
    <svg
      className="shrink-0 text-ink-soft transition-transform group-aria-expanded:rotate-180"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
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
