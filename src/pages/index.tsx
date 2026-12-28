import { GameSearch } from "../components/games/GameFilters";
import { GameList, ListStats, useGameList, type GameListData } from "../components/games/GameList";
import { Landing } from "../components/landing/Landing";
import { PasteDialog, SaveButton, SaveResult, useSaveKif } from "../components/games/SaveKif";
import { activeFilterCount } from "../games/filters";
import type { Props } from "./index.server";

export default function HomePage({ user, loginError, loggedOut, list }: Props) {
  return user && list ? (
    <Games data={list} />
  ) : (
    <Landing loginError={loginError} loggedOut={loggedOut} />
  );
}

function Games({ data }: { data: GameListData }) {
  const list = useGameList(data);
  const save = useSaveKif({ onChange: list.reload });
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
      {(list.stats === null || list.stats.total > 0 || activeFilterCount(list.filter) > 0) && (
        <GameSearch filter={list.filter} summary={list.stats && <ListStats stats={list.stats} />} />
      )}
      <GameList list={list} />
      {/* スマホでは親指で押せるよう、画面の下に置く。一覧の終わりでは本文の後ろに収まる */}
      <div className="sticky-bar mt-6 md:hidden">
        <SaveButton save={save} className="w-full" />
      </div>
    </section>
  );
}
