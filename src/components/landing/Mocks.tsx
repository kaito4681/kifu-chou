import { useId, type ReactNode } from "react";
import { MarkBadge, MarkDot } from "../game/MarkBadge";
import { OutcomeBadge, Tag } from "../games/bits";
import { SHORTCUT_NAME } from "../../shortcut/config";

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

const GAMES = [
  { outcome: "win", name: "ひよこ名人", time: "10分", date: "12/27" },
  { outcome: "loss", name: "穴熊こもり", time: "10分", date: "12/27" },
  { outcome: "win", name: "棒銀一筋", time: "10分", date: "12/26" },
] as const;

/** 棋譜一覧（絞り込みと勝ち負け） */
export function ListMock() {
  return (
    <Frame>
      <p className="font-heading text-[1rem] font-black">棋譜一覧</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip on>10分</Chip>
        <Chip on>先手</Chip>
        <Chip>勝ち・負け</Chip>
        <Chip>相手</Chip>
      </div>
      <p className="mt-2.5 flex flex-wrap items-baseline gap-x-3 px-0.5 font-extrabold">
        <span>
          <span className="font-heading text-[1.05rem] font-black">24</span> 局
        </span>
        <span>
          <span className="text-win">15勝</span> <span className="text-loss">9敗</span>
        </span>
        <span className="font-bold text-ink-soft">
          勝率 <span className="text-ink">63%</span>
        </span>
      </p>
      <ul className="mt-2 grid divide-y divide-line rounded-xl border border-line">
        {GAMES.map((g) => (
          <li key={g.name} className="flex items-center gap-2.5 px-2.5 py-2">
            <OutcomeBadge outcome={g.outcome} decorative />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold">{g.name}</span>
              <span className="mt-0.5 flex gap-1.5">
                <Tag>{g.time}</Tag>
                <Tag>将棋ウォーズ</Tag>
              </span>
            </span>
            <span className="font-bold text-ink-soft tabular-nums">{g.date}</span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

function Chip({ children, on = false }: { children: ReactNode; on?: boolean }) {
  return (
    <span
      className={`rounded-full border-[1.5px] px-2.5 py-0.5 font-extrabold whitespace-nowrap ${
        on
          ? "border-primary bg-primary-soft text-primary-ink"
          : "border-line-strong bg-surface text-ink-soft"
      }`}
    >
      {children}
    </span>
  );
}

/** 評価値（先手から見た値、±3000 で切る）。グラフの見本なので、それらしく作った値 */
const EVALS = [
  0, 80, 60, 200, 150, 320, 260, 450, 600, 520, 750, 700, 900, 1050, 880, 1150, 1300, 1180, 1250,
  -800, -950, -850, -700, -1000, -1150, -650, -400, -1500, -1800, -1650, -2100, -2400, -2700, -2900,
  -3000,
];
const MARKS = [
  { index: 19, mark: "blunder" },
  { index: 27, mark: "dubious" },
] as const;
const LIMIT = 3000;

function point(i: number): [number, number] {
  const x = (i / (EVALS.length - 1)) * 100;
  const y = 20 - (Math.max(-LIMIT, Math.min(LIMIT, EVALS[i] ?? 0)) / LIMIT) * 18;
  return [x, y];
}

/** 評価値のグラフと悪手の印、最善手と読み筋 */
export function GraphMock() {
  const id = useId();
  const line = EVALS.map((_, i) => point(i).join(",")).join(" ");
  const area = `M0,20 L${line.replaceAll(" ", " L")} L100,20 Z`;
  return (
    <Frame>
      <div className="flex items-center justify-between gap-2">
        <p className="font-heading text-[1rem] font-black">解析</p>
        <span className="flex gap-2.5 text-[0.75rem] font-bold text-ink-soft">
          <span className="inline-flex items-center gap-1">
            <MarkDot mark="blunder" className="size-2.5" />
            悪手
          </span>
          <span className="inline-flex items-center gap-1">
            <MarkDot mark="dubious" className="size-2.5" />
            疑問手
          </span>
        </span>
      </div>
      <div className="relative mt-2 h-28 rounded-xl border border-line bg-tint/50">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <defs>
            <clipPath id={`${id}-up`}>
              <rect x="0" y="0" width="100" height="20" />
            </clipPath>
            <clipPath id={`${id}-down`}>
              <rect x="0" y="20" width="100" height="20" />
            </clipPath>
          </defs>
          <path d={area} clipPath={`url(#${id}-up)`} className="fill-primary/25" />
          <path d={area} clipPath={`url(#${id}-down)`} className="fill-loss/25" />
          <line
            x1="0"
            y1="20"
            x2="100"
            y2="20"
            className="stroke-line-strong"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={line}
            fill="none"
            className="stroke-ink"
            strokeWidth={1.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {MARKS.map(({ index, mark }) => {
          const [x, y] = point(index);
          return (
            <MarkDot
              key={index}
              mark={mark}
              className="absolute size-3 -translate-1/2"
              style={{ left: `${x}%`, top: `${(y / 40) * 100}%` }}
            />
          );
        })}
      </div>
      <div className="mt-3 grid gap-1.5">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-extrabold">19手目 ☗３三角成</span>
          <MarkBadge mark="blunder" className="text-[0.75rem]" />
        </p>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-bold text-ink-soft">最善手</span>
          <span className="font-extrabold">☗７八金</span>
          <span className="font-bold text-ink-soft tabular-nums">+1240</span>
        </p>
        <p className="truncate rounded-lg bg-pv-soft px-2 py-1 font-bold text-pv">
          <span aria-hidden="true">▶</span> 読み筋 ☗７八金 ☖８八角成 ☗同銀 ☖４五角
        </p>
      </div>
    </Frame>
  );
}

/**
 * 盤（上が 1 段目、左が 9 筋）。`v` で始まる駒は後手。
 * 平手から ☗７六歩 ☖３四歩 ☗２六歩 ☖８四歩 のあと、分岐で ☗２五歩 と指したところ
 */
const BOARD = [
  ["v香", "v桂", "v銀", "v金", "v玉", "v金", "v銀", "v桂", "v香"],
  ["", "v飛", "", "", "", "", "", "v角", ""],
  ["v歩", "", "v歩", "v歩", "v歩", "v歩", "", "v歩", "v歩"],
  ["", "v歩", "", "", "", "", "v歩", "", ""],
  ["", "", "", "", "", "", "", "歩", ""],
  ["", "", "歩", "", "", "", "", "", ""],
  ["歩", "歩", "", "歩", "歩", "歩", "歩", "", "歩"],
  ["", "角", "", "", "", "", "", "飛", ""],
  ["香", "桂", "銀", "金", "玉", "金", "銀", "桂", "香"],
];
/** 分岐で動かした駒の元のマスと行き先（[段, 列]） */
const MOVED_FROM = [5, 7];
const MOVED_TO = [4, 7];

/** 盤で指した分岐 */
export function BoardMock() {
  return (
    <Frame>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-variation-soft px-2.5 py-0.5 font-extrabold text-variation">
          分岐 5手目 ☗２五歩
        </span>
        <span className="rounded-full border-[1.5px] border-line-strong px-2.5 py-0.5 font-extrabold">
          本譜に戻る
        </span>
      </div>
      <div className="mx-auto mt-3 max-w-[17rem] rounded-lg border-2 border-variation bg-board p-1">
        <div className="grid grid-cols-9 border-t border-l border-board-line">
          {BOARD.flatMap((row, r) =>
            row.map((cell, c) => {
              const gote = cell.startsWith("v");
              const moved =
                (r === MOVED_TO[0] && c === MOVED_TO[1]) ||
                (r === MOVED_FROM[0] && c === MOVED_FROM[1]);
              return (
                <span
                  key={`${r}-${c}`}
                  className={`grid aspect-[1/1.1] place-items-center border-r border-b border-board-line ${
                    moved ? "bg-variation/30" : ""
                  }`}
                >
                  {cell && (
                    <span
                      className={`koma h-[86%] w-[80%] text-[clamp(0.6rem,2.6vw,0.9rem)] ${gote ? "rotate-180" : ""}`}
                    >
                      {gote ? cell.slice(1) : cell}
                    </span>
                  )}
                </span>
              );
            }),
          )}
        </div>
      </div>
    </Frame>
  );
}

/** iPhone のショートカットで送ったあとのメニュー */
export function ShortcutMock() {
  return (
    <div
      aria-hidden="true"
      className="relative w-full max-w-[19rem] rounded-[2.4rem] border-[6px] border-ink/85 bg-tint px-3 pt-8 pb-5 shadow-pop select-none"
    >
      <span className="absolute top-2 left-1/2 h-4 w-20 -translate-x-1/2 rounded-full bg-ink/85" />
      <div className="flex items-center gap-2 rounded-2xl bg-surface/90 px-3 py-2 text-[0.75rem] shadow-card">
        <span className="grid size-6 place-items-center rounded-md bg-primary text-[0.7rem] font-black text-on-primary">
          ✓
        </span>
        <span className="font-bold text-ink-soft">背面タップ（3 回）</span>
      </div>
      <div className="mt-10 overflow-hidden rounded-2xl bg-surface text-center text-[0.82rem] shadow-card">
        <p className="px-4 pt-3.5 pb-3 leading-snug">
          <span className="block text-[0.72rem] font-bold text-ink-soft">{SHORTCUT_NAME}</span>
          {/* 実際の文言と同じく、先手と後手の名前を並べる（src/tokens/messages.ts） */}
          <span className="mt-1 block font-extrabold">保存しました（こまねこ 対 ひよこ名人）</span>
        </p>
        <p className="border-t border-line py-2.5 font-extrabold text-variation">閉じる</p>
        <p className="border-t border-line py-2.5 font-extrabold text-variation">ページを開く</p>
      </div>
      <div className="mx-auto mt-10 h-1 w-24 rounded-full bg-ink/40" />
    </div>
  );
}
