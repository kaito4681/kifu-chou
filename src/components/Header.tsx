import { Link, useRouter } from "@void/react";
import { useEffect, useId, useRef, useState } from "react";
import type { AppUser } from "../shared";
import { AppIcon } from "./AppIcon";
import { CloseIcon, HelpIcon, ListIcon, LogInIcon, LogOutIcon, MenuIcon, UserIcon } from "./icons";
import { ThemeToggle } from "./ThemeToggle";
import { button, roundIconButton } from "./ui";

export type HeaderProps = {
  user: AppUser | null;
  onLogin?: () => void;
};

/** 今のページなら Link が aria-current="page" を付けるので、枠と文字を朱色にする */
const headerButton = `${button("secondary", "sm")} aria-[current=page]:border-primary aria-[current=page]:text-primary-ink`;

/** スマホのメニューの 1 行。Link は今のページなら aria-current="page" を付けるので、それで色を変える */
const menuItem =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left font-heading font-black text-ink no-underline transition hover:bg-tint hover:text-ink aria-[current=page]:bg-primary-soft/60 aria-[current=page]:text-primary-ink";

export function Header({ user, onLogin }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // スマホでは、ヘッダーはページの一番上でだけ見せ、スクロールしたら右上のメニューのボタンだけを残す。
  // ヘッダーが見えなくなったら、ボタンを下のものと見分けられるよう影を付ける
  const [floating, setFloating] = useState(false);
  useEffect(() => {
    const header = headerRef.current;
    const button = menuButtonRef.current;
    if (!header || !button) return;
    // ボタンの下の端より上までヘッダーが隠れたら（ノッチのある iPhone ではセーフエリアの分だけ下になる。
    // rootMargin には env() を書けないので、ボタンの位置を測って決める）
    const bottom = Math.round(button.getBoundingClientRect().bottom) || 52;
    const observer = new IntersectionObserver(([entry]) => setFloating(!entry?.isIntersecting), {
      rootMargin: `-${bottom}px 0px 0px 0px`,
    });
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // ページが変わったらメニューを閉じる（描画中に前のパスと比べて state を直す）
  const { path } = useRouter();
  const [shownPath, setShownPath] = useState(path);
  if (path !== shownPath) {
    setShownPath(path);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    // 上の段の表示の切り替えではなく、メニューの最初の項目に移す
    panelRef.current?.querySelector<HTMLElement>("nav a, nav button")?.focus();

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    }
    // 画面が広くなってメニューのボタンが消えたら閉じる（--breakpoint-md と同じ値）
    const wide = window.matchMedia("(min-width: 45rem)");
    function onWide() {
      if (wide.matches) setMenuOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    wide.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", onWide);
    };
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    // メニューのボタンとメニューは <header> の外に置く。スマホの対局の画面ではヘッダーの帯を隠すが、
    // ボタンは画面の右上に固定して残すため
    <>
      <header
        ref={headerRef}
        data-site-chrome
        className="relative z-20 border-b border-line bg-bg pt-[env(safe-area-inset-top,0px)] md:sticky md:top-0 md:bg-bg/88 md:backdrop-blur-[10px]"
      >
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
            <div className="flex items-center gap-2 max-md:hidden">
              {user && (
                <Link href="/" className={headerButton}>
                  <ListIcon size={18} />
                  対局一覧
                </Link>
              )}
              <Link href="/usage" className={headerButton}>
                <HelpIcon size={18} />
                使い方
              </Link>
              {user && (
                <Link href="/mypage" className={headerButton}>
                  <UserIcon size={18} />
                  マイページ
                </Link>
              )}
              {user ? (
                <form method="post" action="/logout">
                  <button type="submit" className={headerButton}>
                    <LogOutIcon size={18} />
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
            {/* メニューのボタンは画面に固定するので、ヘッダーの中にはその場所だけを空けておく */}
            <span className="size-11 shrink-0 md:hidden" aria-hidden="true" />
          </div>
        </div>
      </header>
      <button
        ref={menuButtonRef}
        type="button"
        data-floating={floating || undefined}
        data-site-menu-button
        className={`${roundIconButton} fixed top-[calc(env(safe-area-inset-top,0px)+0.5rem)] right-[max(var(--gutter),env(safe-area-inset-right,0px))] z-40 transition-shadow data-floating:shadow-pop md:hidden`}
        aria-label="メニュー"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
      </button>
      <div
        ref={panelRef}
        id={menuId}
        hidden={!menuOpen}
        // ページのどこにいても開けるよう、画面の上に固定する（上の段はヘッダーと同じ高さにして、右上のボタンを重ねる）
        className="fixed inset-x-0 top-0 z-30 border-b border-line bg-bg pt-[env(safe-area-inset-top,0px)] shadow-pop md:hidden"
      >
        {/* 上の段はヘッダーと同じ並び（右上のボタンの場所は空ける）。ヘッダーの帯を隠す画面でも、ここで表示を切り替えられる */}
        <div className="container-page flex h-15 items-center gap-2">
          <span className="inline-flex items-center gap-2 font-heading text-[1.15rem] font-black">
            <AppIcon size={36} decorative className="shrink-0" />
            棋譜帳
          </span>
          <span className="ml-auto">
            <ThemeToggle />
          </span>
          <span className="size-11 shrink-0" aria-hidden="true" />
        </div>
        <nav
          aria-label="メニュー"
          className="container-page max-h-[calc(100dvh-3.75rem-env(safe-area-inset-top,0px))] overflow-y-auto pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
        >
          <ul className="grid gap-1">
            {user && (
              <li>
                <Link href="/" className={menuItem} onClick={closeMenu}>
                  <ListIcon size={20} />
                  対局一覧
                </Link>
              </li>
            )}
            <li>
              <Link href="/usage" className={menuItem} onClick={closeMenu}>
                <HelpIcon size={20} />
                使い方
              </Link>
            </li>
            {user && (
              <li>
                <Link href="/mypage" className={menuItem} onClick={closeMenu}>
                  <UserIcon size={20} />
                  マイページ
                </Link>
              </li>
            )}
            {user ? (
              <li>
                <form method="post" action="/logout">
                  <button type="submit" className={menuItem}>
                    <LogOutIcon size={20} />
                    ログアウト
                  </button>
                </form>
              </li>
            ) : (
              onLogin && (
                <li>
                  <button
                    type="button"
                    className={menuItem}
                    onClick={() => {
                      closeMenu();
                      onLogin();
                    }}
                  >
                    <LogInIcon size={20} />
                    ログイン
                  </button>
                </li>
              )
            )}
          </ul>
        </nav>
      </div>
    </>
  );
}
