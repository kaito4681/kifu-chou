import type { ReactNode } from "react";
import { OUTCOME_TEXT } from "../games/bits";
import { CloseIcon, SearchIcon } from "../icons";
import { OUTCOME_LABEL, SIDE_LABEL, SIDE_MARK, TIME_CONTROL_LABEL } from "../../games/labels";

/*
 * トップページ（ログインしていないとき）に置く、画面の見本。
 * 本物の部品の見た目に寄せた、ただの HTML と CSS。読み上げでは見本の外の文で説明するので、
 * 見本そのものは aria-hidden にする。
 */

/** 見本の外枠。画面の一部を切り取ったように見せる */
function Frame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`w-full max-w-[26rem] card p-3 text-left text-[0.82rem] leading-normal shadow-pop select-none md:p-4 ${className}`}
    >
      {children}
    </div>
  );
}

/** 一覧の見本の対局。絞り込みの「☗先手」に合わせて、どれも自分が先手 */
const GAMES = [
  { id: 1, outcome: "win", name: "ひよこ名人", rank: "3級", time: "21:04" },
  { id: 2, outcome: "loss", name: "穴熊こもり", rank: "2級", time: "20:41" },
  { id: 3, outcome: "win", name: "棒銀一筋", rank: "初段", time: "22:15" },
] as const;
/** 一覧の見本の日付の見出し（今年の対局の書き方） */
const DAYS = [
  { day: "12月27日(日)", games: GAMES.slice(0, 2) },
  { day: "12月26日(土)", games: GAMES.slice(2) },
] as const;
/** 一覧の見本で付けている条件 */
const FILTER_CHIPS = [TIME_CONTROL_LABEL["10m"], `${SIDE_MARK.sente}${SIDE_LABEL.sente}`];

/**
 * 棋譜一覧（絞り込みと勝ち負け）。スマホで見たときの一覧（GameList・GameSearch）と同じ並びにする。
 * 結果は文字で書き、日付の見出しの下に時刻を並べ、持ち時間の前に手番の印を添える。
 */
export function ListMock() {
  const cell = "px-1.5 py-2 whitespace-nowrap";
  return (
    <Frame>
      <p className="font-heading text-[1rem] font-black">棋譜一覧</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        {/* ListStats と同じ */}
        <span className="flex flex-wrap items-center gap-x-3 px-0.5">
          <span>
            <span className="font-heading text-[1.05rem] font-black">24</span> 局
          </span>
          <span className="font-extrabold">
            <span className="text-win">15勝</span> <span className="text-loss">9敗</span>
          </span>
          <span className="text-ink-soft">
            勝率 <span className="font-bold text-ink">63%</span>
          </span>
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-line-strong bg-surface px-3 py-0.5 font-heading font-black">
          <SearchIcon size={15} />
          検索
          <span className="rounded-full bg-primary px-1.5 text-[0.72rem] leading-[1.6] text-on-primary">
            {FILTER_CHIPS.length}
          </span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[0.75rem] font-extrabold text-ink-soft">絞り込み中</span>
        {FILTER_CHIPS.map((label) => (
          <span
            key={label}
            className="inline-flex items-center gap-0.5 rounded-full bg-primary-soft py-0.5 pr-2 pl-2.5 font-extrabold whitespace-nowrap"
          >
            {label}
            <CloseIcon size={13} />
          </span>
        ))}
        <span className="font-extrabold whitespace-nowrap text-primary-ink underline decoration-1 underline-offset-4">
          すべて解除
        </span>
      </div>
      <table className="mt-2.5 w-full border-separate border-spacing-0 overflow-hidden rounded-xl border border-line">
        <thead>
          <tr className="text-left text-[0.7rem] font-extrabold tracking-[0.06em] text-ink-soft">
            <th className="border-b border-line py-1.5 pr-1.5 pl-2.5 font-extrabold">結果</th>
            <th className="border-b border-line px-1.5 py-1.5 font-extrabold">相手</th>
            <th className="border-b border-line px-1.5 py-1.5 font-extrabold">持時間</th>
            <th className="border-b border-line py-1.5 pr-2.5 pl-1.5 text-right font-extrabold">
              時刻
            </th>
          </tr>
        </thead>
        {DAYS.map(({ day, games }) => (
          <tbody key={day}>
            <tr>
              <th
                colSpan={4}
                className="border-b border-line bg-tint/60 py-1 pl-2.5 text-left text-[0.74rem] font-extrabold text-ink-soft"
              >
                {day}
              </th>
            </tr>
            {games.map((g, i) => {
              // 実際の一覧と同じく、日付ごとの最後の行は下線を引かない
              const last = i === games.length - 1;
              return (
                <tr key={g.id} className={last ? "" : "[&>td]:border-b [&>td]:border-line"}>
                  <td className={`${cell} pl-2.5 font-extrabold ${OUTCOME_TEXT[g.outcome]}`}>
                    {OUTCOME_LABEL[g.outcome]}
                  </td>
                  <td className={`${cell} w-full max-w-0`}>
                    <span className="block truncate font-extrabold">{g.name}</span>
                    <span className="block text-[0.72rem] font-bold text-ink-soft">{g.rank}</span>
                  </td>
                  <td className={`${cell} font-bold text-ink-soft`}>
                    <span className="mr-0.5">{SIDE_MARK.sente}</span>
                    {TIME_CONTROL_LABEL["10m"]}
                  </td>
                  <td className={`${cell} pr-2.5 text-right text-ink-soft tabular-nums`}>
                    {g.time}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </Frame>
  );
}
