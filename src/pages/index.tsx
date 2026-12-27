import { signInWithGoogle } from "../auth/client";
import { activeFilterCount } from "../games/filters";
import { AppIcon } from "../components/AppIcon";
import { GameSearch } from "../components/games/GameFilters";
import { GameList, ListStats, type GameListData } from "../components/games/GameList";
import {
  PasteDialog,
  SaveButton,
  SaveHelp,
  SaveResult,
  useSaveKif,
} from "../components/games/SaveKif";
import type { Props } from "./index.server";

export default function HomePage({ user, loginError, loggedOut, list }: Props) {
  return user && list ? (
    <Games list={list} />
  ) : (
    <Landing loginError={loginError} loggedOut={loggedOut} />
  );
}

function Landing({ loginError, loggedOut }: { loginError: string | null; loggedOut: boolean }) {
  return (
    <section className="container-page max-w-205 pt-12 pb-8">
      {loginError && (
        <p
          role="alert"
          className="mb-6 rounded-[14px] border border-primary bg-primary-soft px-4 py-3 text-center font-extrabold text-primary"
        >
          {loginError}
        </p>
      )}
      {loggedOut && !loginError && (
        <p
          role="status"
          className="mb-6 rounded-[14px] border border-line bg-surface px-4 py-3 text-center font-extrabold text-ink-soft"
        >
          ログアウトしました。
        </p>
      )}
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
        <button
          type="button"
          className="mt-4 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-primary px-6 py-2 font-heading font-black text-on-primary transition hover:bg-primary-hover"
          onClick={() => void signInWithGoogle()}
        >
          Google でログイン
        </button>
      </div>
    </section>
  );
}

function Games({ list }: { list: GameListData }) {
  const save = useSaveKif();
  return (
    <section className="container-page max-w-205 pt-8 md:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[clamp(1.3rem,1rem+1.5vw,1.8rem)] font-bold">棋譜一覧</h1>
        <div className="hidden md:block">
          <SaveButton save={save} />
        </div>
      </div>
      <SaveHelp save={save} />
      <SaveResult save={save} />
      <PasteDialog save={save} />
      {/* 対局がひとつもなければ、探すものがないので出さない */}
      {(list.stats.total > 0 || activeFilterCount(list.filter) > 0) && (
        <GameSearch filter={list.filter} summary={<ListStats stats={list.stats} />} />
      )}
      <GameList list={list} justSavedId={save.savedId} />
      {/* スマホでは親指で押せるよう、画面の下に置く。一覧の終わりでは本文の後ろに収まる */}
      <div className="sticky bottom-0 z-10 -mx-(--gutter) mt-6 border-t border-line bg-surface/92 px-(--gutter) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-[10px] md:hidden">
        <SaveButton save={save} className="w-full" />
      </div>
    </section>
  );
}
