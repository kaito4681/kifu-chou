import { signInWithGoogle } from "../auth/client";
import { AppIcon } from "../components/AppIcon";
import { GameList, ListStats, useGameList, type GameListData } from "../components/games/GameList";
import { PasteDialog, SaveButton, SaveResult, useSaveKif } from "../components/games/SaveKif";
import { notice, primaryButton } from "../components/ui";
import type { Props } from "./index.server";

export default function HomePage({ user, loginError, loggedOut, list }: Props) {
  return user && list ? (
    // loader が読み直したら（同じページへ移ったときなど）、読んだ続きを捨てて最初からにする
    <Games key={list.now} data={list} />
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

function Games({ data }: { data: GameListData }) {
  const list = useGameList(data);
  const save = useSaveKif({ onSaved: list.reload });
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
      {list.stats && list.stats.total > 0 && (
        <div className="mt-4">
          <ListStats stats={list.stats} />
        </div>
      )}
      <GameList list={list} justSavedId={save.savedId} />
      {/* スマホでは親指で押せるよう、画面の下に置く。一覧の終わりでは本文の後ろに収まる */}
      <div className="sticky-bar mt-6 md:hidden">
        <SaveButton save={save} className="w-full" />
      </div>
    </section>
  );
}
