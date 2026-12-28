import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { graphData } from "../../analysis/graph";
import { MARK_LABEL, type MoveMark } from "../../analysis/score";
import { useAnalysis } from "../../analysis/useAnalysis";
import { downloadBaseName } from "../../games/labels";
import type { GameDetail } from "../../games/types";
import { exportCsa, exportKif } from "../../shogi/export";
import { parseKif, type KifRecord } from "../../shogi/kif";
import type { GameMeta } from "../../shogi/types";
import { buildReplay, formatElapsed, type Replay } from "../../shogi/replay";
import {
  ChevronFirstIcon,
  ChevronLastIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FlipIcon,
} from "../icons";
import { ShogiBoard, type BoardPlayer } from "../shogi/ShogiBoard";
import { AnalysisPanel } from "./AnalysisPanel";
import { button, notice } from "../ui";

type Loaded =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; record: KifRecord; meta: GameMeta; replay: Replay };

function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ctrl =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] border-line-strong bg-surface text-ink transition enabled:hover:border-primary enabled:hover:text-primary-ink disabled:cursor-default disabled:opacity-35";
const ctrlMain =
  "grid h-12 w-15 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-on-primary transition enabled:hover:bg-primary-hover disabled:cursor-default disabled:opacity-35";

/** 棋譜の 1 手。指で押す端末では、隣の手を押し間違えないよう高くする */
const moveRow =
  "grid min-h-9.5 w-full cursor-pointer grid-cols-[2.6em_1fr_auto] items-center gap-2 rounded-lg px-2.5 py-1 text-left tabular-nums pointer-coarse:min-h-11";

/**
 * 盤面の再生・棋譜・ダウンロード。
 * KIF の読み込みはブラウザだけで行う（サーバーで描くときは空の盤を出す）。
 */
export function GameReplay({ game }: { game: GameDetail }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [ply, setPly] = useState(0);
  // 既定は自分の側を下にする。自分が分からなければ先手を下にする
  const [flipped, setFlipped] = useState(game.mySide === "gote");
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let cancelled = false;
    void parseKif(game.kif).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setLoaded({ status: "error", message: result.error.message });
        return;
      }
      setLoaded({
        status: "ready",
        record: result.record,
        meta: result.meta,
        replay: buildReplay(result.record, game.kif),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [game.kif]);

  const replay = loaded.status === "ready" ? loaded.replay : null;
  const total = replay ? replay.moves.length : game.moveCount;
  const go = (n: number) => setPly(Math.max(0, Math.min(total, n)));

  const analysis = useAnalysis({
    gameId: game.id,
    movesHash: game.movesHash,
    record: loaded.status === "ready" ? loaded.record : null,
    replay,
    ply,
  });
  const { evals, deep, sides, moves } = analysis;
  const graph = useMemo(
    () => (evals ? graphData({ pass: evals, deep: deep ?? [], sides, moves }) : null),
    [evals, deep, sides, moves],
  );

  useEffect(() => {
    // ボタンと同じく、棋譜を読み込むまで（読めなかったときも）手数を動かさない
    if (!replay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      // 入力欄やスライダーでは、矢印キーをその部品に任せる
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (e.key === "Home") setPly(0);
      else if (e.key === "End") setPly(total);
      else if (step) setPly((p) => Math.max(0, Math.min(total, p + step)));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replay, total]);

  // 今の手が見えるよう、棋譜の欄の中だけをスクロールする（ページ全体は動かさない）
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-ply="${ply}"]`);
    if (!list || !row) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: top - list.clientHeight / 2 + row.offsetHeight / 2 });
    }
  }, [ply, replay]);

  const players: Record<"sente" | "gote", BoardPlayer> = {
    sente: { name: game.senteName, rank: game.senteRank, isMe: game.mySide === "sente" },
    gote: { name: game.goteName, rank: game.goteRank, isMe: game.mySide === "gote" },
  };
  const frame = replay?.frames[ply] ?? null;
  const current = ply > 0 ? replay?.moves[ply - 1] : undefined;
  const boardLabel =
    loaded.status !== "ready"
      ? "盤面（読み込み中）"
      : current
        ? `盤面: ${ply}手目 ${current.text} のあと`
        : "盤面: 開始局面";
  const atEnd = replay !== null && ply === total;
  const fileBase = downloadBaseName(game);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-7">
      <section className="grid justify-items-center gap-3.5" aria-label="盤面">
        <ShogiBoard frame={frame} players={players} flipped={flipped} label={boardLabel} />

        {loaded.status === "error" && (
          <p
            role="alert"
            className={`w-full max-w-140 px-4 py-3 text-center font-extrabold text-primary-ink ${notice.error}`}
          >
            棋譜を読み込めませんでした（{loaded.message}）
          </p>
        )}

        <div className="grid w-full max-w-140 gap-2.5 max-md:sticky-bar max-md:w-auto max-md:max-w-none max-md:justify-self-stretch md:pr-5">
          <p
            className="flex min-h-[1.7em] items-baseline justify-center gap-2.5 font-heading font-black"
            aria-live="polite"
          >
            <span className="text-[0.9rem] text-ink-soft">
              {ply === 0 ? "開始局面" : `${ply}手目`}
            </span>
            <span className="text-[1.15rem]">{current ? current.text : "—"}</span>
            {atEnd && replay?.ending && (
              <span className="rounded-full bg-primary-soft px-2.5 text-[0.85rem] text-primary-ink">
                {replay?.ending}
              </span>
            )}
          </p>
          <div className="flex items-center justify-center gap-2" role="group" aria-label="再生">
            <button
              type="button"
              className={ctrl}
              onClick={() => go(0)}
              disabled={!replay || ply === 0}
              aria-label="最初へ"
              title="最初へ"
            >
              <ChevronFirstIcon size={22} />
            </button>
            <button
              type="button"
              className={ctrlMain}
              onClick={() => go(ply - 1)}
              disabled={!replay || ply === 0}
              aria-label="1手戻る"
              title="1手戻る（←）"
            >
              <ChevronLeftIcon size={26} />
            </button>
            <button
              type="button"
              className={ctrlMain}
              onClick={() => go(ply + 1)}
              disabled={!replay || ply === total}
              aria-label="1手進む"
              title="1手進む（→）"
            >
              <ChevronRightIcon size={26} />
            </button>
            <button
              type="button"
              className={ctrl}
              onClick={() => go(total)}
              disabled={!replay || ply === total}
              aria-label="最後へ"
              title="最後へ"
            >
              <ChevronLastIcon size={22} />
            </button>
            <button
              type="button"
              className={`${ctrl} ml-2 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg`}
              onClick={() => setFlipped((v) => !v)}
              aria-pressed={flipped}
              aria-label="盤を反転"
              title="盤を反転"
            >
              <FlipIcon size={20} />
            </button>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={total}
              value={ply}
              disabled={!replay}
              onChange={(e) => go(Number(e.target.value))}
              aria-label="手数"
              className="seek-range h-7 min-w-0 flex-1"
              style={{ "--progress": `${total ? (ply / total) * 100 : 0}%` } as CSSProperties}
            />
            <label className="inline-flex items-center gap-1.5 text-[0.85rem] font-bold whitespace-nowrap text-ink-soft">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={total}
                value={ply}
                disabled={!replay}
                onChange={(e) => {
                  const n = e.target.valueAsNumber;
                  if (Number.isInteger(n)) go(n);
                }}
                aria-label="手数を入力して移動"
                className="min-h-11 w-[4.2em] rounded-xl border-[1.5px] border-line-strong bg-surface px-1.5 py-0.5 text-center text-base font-extrabold text-ink transition focus-visible:border-primary disabled:opacity-50"
              />
              <span>/ {total}手</span>
            </label>
          </div>
          <p className="text-center text-[0.75rem] text-ink-soft max-md:hidden [@media(hover:none)]:hidden">
            <Kbd>←</Kbd> <Kbd>→</Kbd> で1手ずつ動かせます
          </p>
        </div>

        <AnalysisPanel
          view={analysis}
          graph={graph}
          record={loaded.status === "ready" ? loaded.record : null}
          total={total}
          ply={ply}
          onSelect={go}
        />
      </section>

      <aside className="grid gap-4 lg:sticky lg:top-19">
        <section className="overflow-hidden card" aria-labelledby="moves-title">
          <h2 id="moves-title" className="px-4 pt-3 pb-2 text-[0.95rem] font-black">
            棋譜
          </h2>
          <ol
            ref={listRef}
            className="max-h-[50vh] overflow-y-auto overscroll-contain border-t border-line px-2 pb-2 lg:max-h-[min(38rem,calc(100dvh-20rem))]"
          >
            <MoveRow ply={0} text="開始局面" current={ply === 0} onSelect={go} />
            {replay?.moves.map((m) => (
              <MoveRow
                key={m.ply}
                ply={m.ply}
                text={m.text}
                time={replay.hasTime ? formatElapsed(m.elapsedMs) : undefined}
                current={ply === m.ply}
                shaded={m.side === "gote"}
                mark={graph?.marks[m.ply] ?? null}
                onSelect={go}
              />
            ))}
            {replay?.ending && (
              <li>
                <button
                  type="button"
                  className={`${moveRow} hover:bg-tint`}
                  onClick={() => go(total)}
                >
                  <span className="text-right text-[0.78rem] text-ink-soft">{total + 1}</span>
                  <span className="text-[0.95rem] font-extrabold text-primary-ink">
                    {replay.ending}
                  </span>
                </button>
              </li>
            )}
          </ol>
        </section>

        <section className="card px-4 pt-3 pb-3.5" aria-labelledby="downloads-title">
          <h2 id="downloads-title" className="pb-2 text-[0.95rem] font-black">
            ダウンロード
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["KIF", "kif", (r: KifRecord) => `\uFEFF${exportKif(r)}`],
                ["CSA", "csa", (r: KifRecord, meta: GameMeta) => exportCsa(r, meta)],
              ] as const
            ).map(([label, ext, make]) => (
              <button
                key={ext}
                type="button"
                disabled={loaded.status !== "ready"}
                onClick={() => {
                  if (loaded.status === "ready")
                    downloadText(`${fileBase}.${ext}`, make(loaded.record, loaded.meta));
                }}
                className={button("secondary", "sm")}
              >
                <DownloadIcon size={18} />
                {label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[0.8rem] text-ink-soft">ほかの将棋ソフトで読み込めます。</p>
        </section>
      </aside>
    </div>
  );
}

function MoveRow({
  ply,
  text,
  time,
  current,
  shaded = false,
  mark = null,
  onSelect,
}: {
  ply: number;
  text: string;
  time?: string;
  current: boolean;
  shaded?: boolean;
  /** 解析で付いた悪手・疑問手の印 */
  mark?: MoveMark | null;
  onSelect: (ply: number) => void;
}) {
  return (
    <li data-ply={ply}>
      <button
        type="button"
        aria-current={current ? "step" : undefined}
        onClick={() => onSelect(ply)}
        className={`${moveRow} ${
          current
            ? "bg-primary text-on-primary"
            : shaded
              ? "bg-tint/50 hover:bg-tint"
              : "hover:bg-tint"
        }`}
      >
        <span className={`text-right text-[0.78rem] ${current ? "opacity-85" : "text-ink-soft"}`}>
          {ply}
        </span>
        <span className="text-[0.95rem] font-extrabold">
          {text}
          {mark && (
            <span
              className={`ml-1.5 rounded-full px-1.5 text-[0.7rem] font-extrabold ${
                current
                  ? "bg-on-primary/20"
                  : mark === "blunder"
                    ? "bg-primary-soft text-primary-ink"
                    : "bg-draw-soft text-draw"
              }`}
            >
              {MARK_LABEL[mark]}
            </span>
          )}
        </span>
        <span className={`text-[0.75rem] ${current ? "opacity-85" : "text-ink-soft"}`}>{time}</span>
      </button>
    </li>
  );
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-block rounded-[5px] border border-b-2 border-line-strong bg-surface px-1.5 font-body text-[0.72rem]">
      {children}
    </kbd>
  );
}
