import { Link } from "@void/react";
import { useState } from "react";
import type { Href } from "void/routes";
import { filterToQuery } from "../../games/filters";
import { listHref } from "./GameFilters";
import {
  OUTCOME_LABEL,
  REASON_LABEL,
  SIDE_LABEL,
  SIDE_MARK,
  SOURCE_LABEL,
  TIME_CONTROL_LABEL,
  formatJstDay,
  formatJstTime,
  jstDateKey,
} from "../../games/labels";
import { myOutcome, type RowOutcome } from "../../games/outcome";
import type { GameFilter, GameListPage, GameStats, GameSummary } from "../../games/types";
import { OutcomeBadge, Tag, secondaryButton } from "./bits";

export type GameListData = GameListPage & {
  filter: GameFilter;
  cursor: string | null;
  filterKey: string;
  now: number;
};

type LoadedPage = { cursor: string | null; games: GameSummary[]; nextCursor: string | null };

/**
 * 「もっと見る」で読んだ続きを、それまでの一覧の後ろにつなげる。
 * 続きはクエリ文字列の cursor で読むので、条件を変えたときや読み直したときは最初からにする。
 */
function useLoadedPages(list: GameListData): LoadedPage[] {
  const [state, setState] = useState({ source: list, pages: [toPage(list)] });
  if (state.source !== list) {
    const last = state.pages.at(-1);
    const continues =
      list.cursor !== null &&
      list.filterKey === state.source.filterKey &&
      list.cursor === last?.nextCursor;
    const pages = continues ? [...state.pages, toPage(list)] : [toPage(list)];
    setState({ source: list, pages });
    return pages;
  }
  return state.pages;
}

function toPage(list: GameListData): LoadedPage {
  return { cursor: list.cursor, games: list.games, nextCursor: list.nextCursor };
}

function groupByDay(games: GameSummary[]): [string, GameSummary[]][] {
  const groups = new Map<string, GameSummary[]>();
  for (const game of games) {
    const key = jstDateKey(game.startedAt);
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  return [...groups.entries()];
}

export function GameList({
  list,
  justSavedId,
}: {
  list: GameListData;
  justSavedId: string | null;
}) {
  const pages = useLoadedPages(list);
  const games = pages.flatMap((p) => p.games);
  const nextCursor = pages.at(-1)?.nextCursor ?? null;
  const startsMidway = pages[0]?.cursor !== null;
  const filtered = Object.values(list.filter).some((v) => v !== null);

  if (list.stats.total === 0) {
    return filtered ? <NoMatch filter={list.filter} /> : <NoGames />;
  }

  return (
    <div className="mt-4 grid gap-5">
      {startsMidway && (
        <p className="text-[0.88rem]">
          <Link
            href={listHref(list.filter)}
            className="font-extrabold text-primary underline underline-offset-4"
          >
            新しい対局から見る
          </Link>
        </p>
      )}
      {groupByDay(games).map(([day, dayGames]) => (
        <section key={day} aria-labelledby={`day-${day}`}>
          <h2
            id={`day-${day}`}
            className="mb-1.5 ml-1.5 font-body text-[0.82rem] font-extrabold text-ink-soft"
          >
            {formatJstDay(dayGames[0].startedAt, list.now)}
          </h2>
          <ul className="divide-y divide-line overflow-hidden card">
            {dayGames.map((game) => (
              <li key={game.id}>
                <GameRow game={game} isNew={game.id === justSavedId} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {nextCursor && (
        <div className="grid justify-items-center">
          <Link
            href={listHref(list.filter, nextCursor)}
            preserveScroll
            preserveState
            replace
            className={secondaryButton}
          >
            もっと見る
          </Link>
        </div>
      )}
    </div>
  );
}

const OUTCOME_TEXT: Readonly<Record<RowOutcome, string>> = {
  win: "text-win",
  loss: "text-loss",
  draw: "text-draw",
  unknown: "text-ink-soft",
  others: "text-ink-soft",
  unanswered: "text-primary",
};

/**
 * 一覧の 1 局。スマホでは 2 行（相手と時刻／結果と手番・持ち時間）、
 * 広い画面では手番・持ち時間・時刻を列にそろえ、上下の行と見比べやすくする。
 */
function GameRow({ game, isNew }: { game: GameSummary; isNew: boolean }) {
  const outcome = myOutcome(game);
  const mine = game.mySide === "sente" || game.mySide === "gote" ? game.mySide : null;
  const opponent =
    mine === "sente"
      ? { name: game.goteName, rank: game.goteRank }
      : mine === "gote"
        ? { name: game.senteName, rank: game.senteRank }
        : null;

  return (
    <Link
      href={`/games/${game.id}` as Href}
      className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 py-2.5 text-ink no-underline transition-colors hover:bg-tint hover:text-ink focus-visible:-outline-offset-3 md:grid-cols-[auto_minmax(0,1fr)_4.5rem_3.5rem_3.25rem] md:gap-x-4 md:px-4 ${
        isNew ? "bg-win-soft/60" : ""
      }`}
    >
      <span className="row-span-2">
        <OutcomeBadge outcome={outcome} decorative />
      </span>

      <span className="col-start-2 row-start-1 flex min-w-0 items-baseline gap-1.5">
        {opponent ? (
          <>
            <span className="truncate font-extrabold">{opponent.name}</span>
            {opponent.rank && (
              <span className="shrink-0 text-[0.8rem] font-bold text-ink-soft">
                {opponent.rank}
              </span>
            )}
          </>
        ) : (
          <span className="truncate font-extrabold">
            {SIDE_MARK.sente}
            {game.senteName}
            <span className="mx-1 text-[0.8rem] font-bold text-ink-soft">対</span>
            {SIDE_MARK.gote}
            {game.goteName}
          </span>
        )}
        {isNew && (
          <span className="shrink-0 self-center rounded-full bg-win-soft px-2 text-[0.72rem] leading-[1.7] font-extrabold text-win">
            保存した
          </span>
        )}
      </span>

      <span className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-baseline gap-x-2 text-[0.84rem] leading-[1.6]">
        <span className="whitespace-nowrap">
          <span className={`font-extrabold ${OUTCOME_TEXT[outcome]}`}>
            {OUTCOME_LABEL[outcome]}
          </span>
          <span className="text-ink-soft">・{REASON_LABEL[game.resultReason]}</span>
        </span>
        <span className="whitespace-nowrap text-ink-soft tabular-nums">{game.moveCount}手</span>
        {/* 将棋ウォーズがほとんどなので、それ以外のときだけ出す */}
        {game.source !== "shogiwars" && <Tag>{SOURCE_LABEL[game.source]}</Tag>}
      </span>

      <time
        dateTime={new Date(game.startedAt).toISOString()}
        className="col-start-3 row-start-1 text-right font-heading text-[0.9rem] font-bold text-ink-soft tabular-nums md:col-start-5 md:row-span-2"
      >
        {formatJstTime(game.startedAt)}
      </time>

      <span className="col-start-3 row-start-2 flex justify-end gap-2 text-[0.84rem] leading-[1.6] font-bold whitespace-nowrap text-ink-soft md:contents">
        <span className="md:col-start-3 md:row-span-2 md:row-start-1">
          {mine && (
            <>
              <span aria-hidden="true">{SIDE_MARK[mine]}</span>
              {SIDE_LABEL[mine]}
            </>
          )}
        </span>
        <span className="md:col-start-4 md:row-span-2 md:row-start-1">
          {TIME_CONTROL_LABEL[game.timeControl]}
        </span>
      </span>
    </Link>
  );
}

/** 絞り込みに合う対局の数と勝敗 */
export function ListStats({ stats }: { stats: GameStats }) {
  const decided = stats.win + stats.loss;
  const rate = decided > 0 ? Math.round((stats.win / decided) * 100) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1" role="status">
      <span>
        <strong className="font-heading text-[1.15rem] font-black">{stats.total}</strong> 局
      </span>
      <span className="font-extrabold">
        <span className="text-win">{stats.win}勝</span>{" "}
        <span className="text-loss">{stats.loss}敗</span>
        {stats.draw > 0 && <span className="text-draw"> {stats.draw}分</span>}
      </span>
      <span className="text-ink-soft" title="引き分け・不明・他人の対局を除いた勝率">
        勝率 <strong className="text-ink">{rate === null ? "—" : `${rate}%`}</strong>
      </span>
    </div>
  );
}

function NoMatch({ filter }: { filter: GameFilter }) {
  return (
    <div className="mt-4 grid justify-items-center gap-2 card px-5 py-10 text-center">
      <h2 className="text-[1.1rem] font-bold">条件に合う対局がありません</h2>
      <p className="text-ink-soft">
        絞り込みの条件（{Object.keys(filterToQuery(filter)).length} 件）を変えてみてください。
      </p>
      <Link href="/" className={`${secondaryButton} mt-3`}>
        条件をクリア
      </Link>
    </div>
  );
}

function NoGames() {
  return (
    <div className="mt-4 grid justify-items-center gap-2 card px-5 py-10 text-center">
      <h2 className="text-[1.1rem] font-bold">まだ対局がありません</h2>
      <p className="max-w-[30em] [word-break:auto-phrase] text-ink-soft">
        将棋ウォーズなどで棋譜（KIF）をコピーして、「クリップボードから読み込む」を押すと、ここに並びます。
      </p>
    </div>
  );
}
