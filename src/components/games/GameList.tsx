import { Link } from "@void/react";
import { useRef, useState } from "react";
import { fetch } from "void/client";
import type { Href } from "void/routes";
import { apiErrorMessage } from "../../api/error-message";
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
import { myOutcome } from "../../games/outcome";
import { activeFilterCount, filterToQuery } from "../../games/filters";
import type { GameFilter, GameListPage, GameStats, GameSummary } from "../../games/types";
import { notice, secondaryButton } from "../ui";
import { OUTCOME_TEXT, Tag } from "./bits";

/** ページの loader が読んだ最初のページ */
export type GameListData = GameListPage & {
  filter: GameFilter;
  /** 日付の見出しで今年かどうかを見るための今の時刻 */
  now: number;
};

type ListState = {
  /** この状態の元になった loader のデータ。絞り込みを変えるなどで変わったら最初からにする */
  source: GameListData;
  games: GameSummary[];
  nextCursor: string | null;
  /** 続きのページは数え直さないので、最初のページの値を使い続ける */
  stats: GameStats | null;
  loading: boolean;
  error: string | null;
};

function initialState(source: GameListData): ListState {
  return {
    source,
    games: source.games,
    nextCursor: source.nextCursor,
    stats: source.stats,
    loading: false,
    error: null,
  };
}

const LOAD_ERROR = "対局を読み込めませんでした。";

/**
 * 一覧の状態。最初のページは loader から受け取り、「もっと見る」と読み直しは GET /api/games で、
 * 同じ絞り込みの条件を付けて読む。
 */
export function useGameList(data: GameListData) {
  const [state, setState] = useState(() => initialState(data));
  // 古いリクエストの結果で、新しい一覧を上書きしないための番号
  const run = useRef(0);

  let current = state;
  if (state.source !== data) {
    current = initialState(data);
    setState(current);
  }

  const request = async (after: string | null) => {
    const id = ++run.current;
    const { source } = current;
    // 条件が変わって作り直した一覧や、あとから始めたリクエストの結果には手を出さない
    const update = (next: (s: ListState) => ListState) =>
      setState((s) => (s.source === source && id === run.current ? next(s) : s));
    update((s) => ({ ...s, loading: true, error: null }));
    try {
      const query = filterToQuery(source.filter);
      const page = await fetch("/api/games", { query: after ? { ...query, after } : query });
      update((s) =>
        after
          ? { ...s, games: [...s.games, ...page.games], nextCursor: page.nextCursor }
          : { ...s, games: page.games, nextCursor: page.nextCursor, stats: page.stats },
      );
    } catch (e) {
      update((s) => ({ ...s, error: apiErrorMessage(e, {}, LOAD_ERROR) }));
    } finally {
      update((s) => ({ ...s, loading: false }));
    }
  };

  return {
    games: current.games,
    nextCursor: current.nextCursor,
    stats: current.stats,
    filter: data.filter,
    now: data.now,
    loading: current.loading,
    error: current.error,
    loadMore: () => (current.nextCursor ? request(current.nextCursor) : Promise.resolve()),
    /** 最初のページから読み直す。保存した対局は一番新しいことが多いので、読んだ続きは捨てる */
    reload: () => request(null),
  };
}

export type GameListState = ReturnType<typeof useGameList>;

function groupByDay(games: GameSummary[]): [string, GameSummary[]][] {
  const groups = new Map<string, GameSummary[]>();
  for (const game of games) {
    const key = jstDateKey(game.startedAt);
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  return [...groups.entries()];
}

export function GameList({ list }: { list: GameListState }) {
  const { games, nextCursor } = list;

  // 最初の 1 局を保存したあとの読み直しが失敗したときも、エラーを出す
  if (games.length === 0 && nextCursor === null) {
    return (
      <>
        {activeFilterCount(list.filter) > 0 ? <NoMatch filter={list.filter} /> : <NoGames />}
        <LoadError error={list.error} className="mt-4" />
      </>
    );
  }

  return (
    <div className="mt-4 grid gap-5">
      <div className="overflow-x-auto card">
        <table className="w-full border-collapse text-[0.9rem] md:min-w-[40rem]">
          <thead>
            <tr className="border-b border-line text-left text-[0.76rem] font-extrabold tracking-[0.06em] text-ink-soft">
              <th scope="col" className="py-2 pr-1.5 pl-3 font-extrabold md:pr-2 md:pl-4">
                結果
              </th>
              <th scope="col" className="px-2 py-2 font-extrabold">
                相手
              </th>
              <th scope="col" className="px-2 py-2 font-extrabold max-md:hidden">
                段級
              </th>
              <th scope="col" className="px-2 py-2 font-extrabold max-md:hidden">
                手番
              </th>
              <th scope="col" className="px-2 py-2 font-extrabold">
                持時間
              </th>
              <th scope="col" className="px-2 py-2 text-right font-extrabold max-md:hidden">
                手数
              </th>
              <th scope="col" className="px-2 py-2 font-extrabold max-md:hidden">
                決着
              </th>
              <th
                scope="col"
                className="py-2 pr-3 pl-1.5 text-right font-extrabold md:pr-4 md:pl-2"
              >
                時刻
              </th>
            </tr>
          </thead>
          {groupByDay(games).map(([day, dayGames]) => (
            <tbody key={day}>
              <tr className="border-b border-line bg-tint/60">
                <th
                  scope="colgroup"
                  colSpan={8}
                  className="py-1.5 pl-3 text-left text-[0.8rem] font-extrabold text-ink-soft md:pl-4"
                >
                  {formatJstDay(dayGames[0].startedAt, list.now)}
                </th>
              </tr>
              {dayGames.map((game) => (
                <GameRow key={game.id} game={game} />
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <LoadError error={list.error} />
      {nextCursor && (
        <div className="grid justify-items-center">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void list.loadMore()}
            disabled={list.loading}
          >
            {list.loading ? "読み込んでいます…" : "もっと見る"}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * 一覧の 1 局を表の 1 行で表す。行のどこを押しても詳細に移れるよう、相手の名前のリンクを行いっぱいに広げる。
 * 自分の側が決まっていない対局は、相手が分からないので両方の名前を出す。
 */
function GameRow({ game }: { game: GameSummary }) {
  const outcome = myOutcome(game);
  const mine = game.mySide === "sente" || game.mySide === "gote" ? game.mySide : null;
  const opponent =
    mine === "sente"
      ? { name: game.goteName, rank: game.goteRank }
      : mine === "gote"
        ? { name: game.senteName, rank: game.senteRank }
        : null;
  const cell = "px-1.5 py-2.5 whitespace-nowrap md:px-2";

  return (
    <tr className="relative border-b border-line last:border-b-0 hover:bg-tint">
      <td className={`${cell} pl-3 font-extrabold md:pl-4 ${OUTCOME_TEXT[outcome]}`}>
        {/* どちらが自分か答えていない対局は、結果を空けておく */}
        {outcome === "unanswered" ? null : OUTCOME_LABEL[outcome]}
      </td>
      <td className={`${cell} max-w-[18rem] max-md:max-w-[8.5rem]`}>
        <Link
          href={`/games/${game.id}` as Href}
          className="block truncate font-extrabold text-ink no-underline after:absolute after:inset-0 hover:text-ink focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
        >
          {opponent ? (
            opponent.name
          ) : (
            <>
              {SIDE_MARK.sente}
              {game.senteName}
              <span className="mx-1 text-[0.8rem] font-bold text-ink-soft">対</span>
              {SIDE_MARK.gote}
              {game.goteName}
            </>
          )}
        </Link>
        {/* スマホでは段級の列を出さないので、名前の下に添える */}
        {opponent?.rank && (
          <span className="block text-[0.78rem] font-bold text-ink-soft md:hidden">
            {opponent.rank}
          </span>
        )}
        {/* 将棋ウォーズがほとんどなので、それ以外のときだけ出す */}
        {game.source !== "shogiwars" && (
          <span className="mt-0.5 flex gap-1.5">
            <Tag>{SOURCE_LABEL[game.source]}</Tag>
          </span>
        )}
      </td>
      <td className={`${cell} text-[0.84rem] font-bold text-ink-soft max-md:hidden`}>
        {opponent?.rank ?? ""}
      </td>
      <td className={`${cell} font-bold text-ink-soft max-md:hidden`}>
        {mine && (
          <>
            <span aria-hidden="true">{SIDE_MARK[mine]}</span>
            {SIDE_LABEL[mine]}
          </>
        )}
      </td>
      <td className={`${cell} font-bold text-ink-soft`}>
        {/* スマホでは手番の列を出さないので、持ち時間の前に印だけ添える */}
        {mine && (
          <span className="mr-0.5 md:hidden" aria-label={SIDE_LABEL[mine]}>
            {SIDE_MARK[mine]}
          </span>
        )}
        {TIME_CONTROL_LABEL[game.timeControl]}
      </td>
      <td className={`${cell} text-right tabular-nums max-md:hidden`}>{game.moveCount}</td>
      <td className={`${cell} text-ink-soft max-md:hidden`}>{REASON_LABEL[game.resultReason]}</td>
      <td className={`${cell} pr-3 text-right text-ink-soft tabular-nums md:pr-4`}>
        <time dateTime={new Date(game.startedAt).toISOString()}>
          {formatJstTime(game.startedAt)}
        </time>
      </td>
    </tr>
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
        絞り込みの条件（{activeFilterCount(filter)} 件）を変えてみてください。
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
      <Link href="/usage" className={`${secondaryButton} mt-3`}>
        使い方を見る
      </Link>
    </div>
  );
}

function LoadError({ error, className = "" }: { error: string | null; className?: string }) {
  if (!error) return null;
  return (
    <p role="alert" className={`${className} px-4 py-3 text-[0.9rem] font-bold ${notice.error}`}>
      {error}
    </p>
  );
}
