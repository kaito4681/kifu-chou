import { useState } from "react";
import { signInWithGoogle } from "../auth/client";
import { notice, primaryButton } from "../components/ui";
import { activeFilterCount } from "../games/filters";
import { AppIcon } from "../components/AppIcon";
import { GameSearch } from "../components/games/GameFilters";
import { GameList, ListStats, type GameListData } from "../components/games/GameList";
import { PasteDialog, SaveButton, SaveResult, useSaveKif } from "../components/games/SaveKif";
import type { GameStats } from "../games/types";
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
          className={`mb-6 px-4 py-3 text-center font-extrabold text-primary-ink ${notice.error}`}
        >
          {loginError}
        </p>
      )}
      {loggedOut && !loginError && (
        <p
          role="status"
          className={`mb-6 px-4 py-3 text-center font-extrabold text-ink-soft ${notice.info}`}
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
        <p className="mt-2 rounded-full bg-primary-soft px-3 py-0.5 font-heading text-[0.85rem] font-black tracking-widest text-primary-ink">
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
          className={`${primaryButton} mt-4`}
          onClick={() => void signInWithGoogle()}
        >
          Google でログイン
        </button>
      </div>
    </section>
  );
}

/**
 * 一覧の数と勝敗。続きのページは数え直さないので、最初のページで受け取った値を使い続ける。
 * 続きのページの URL を直接開いたときは分からないので null。
 */
function useListStats(list: GameListData): GameStats | null {
  const [kept, setKept] = useState(list.stats);
  if (list.stats !== null && list.stats !== kept) {
    setKept(list.stats);
    return list.stats;
  }
  return list.stats ?? kept;
}

function Games({ list }: { list: GameListData }) {
  const save = useSaveKif();
  const stats = useListStats(list);
  return (
    <section className="container-page max-w-205 pt-8 md:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">棋譜一覧</h1>
        <div className="hidden md:block">
          <SaveButton save={save} />
        </div>
      </div>
      <SaveResult save={save} />
      <PasteDialog save={save} />
      {/* 対局がひとつもなければ、探すものがないので出さない */}
      {(stats === null || stats.total > 0 || activeFilterCount(list.filter) > 0) && (
        <GameSearch filter={list.filter} summary={stats && <ListStats stats={stats} />} />
      )}
      <GameList list={list} stats={stats} justSavedId={save.savedId} />
      {/* スマホでは親指で押せるよう、画面の下に置く。一覧の終わりでは本文の後ろに収まる */}
      <div className="sticky-bar mt-6 md:hidden">
        <SaveButton save={save} className="w-full" />
      </div>
    </section>
  );
}
