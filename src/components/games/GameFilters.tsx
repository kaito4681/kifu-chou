import { useRouter } from "@void/react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { Href } from "void/routes";
import { activeFilterCount, filterToQuery } from "../../games/filters";
import {
  OUTCOME_LABEL,
  SIDE_LABEL,
  SIDE_MARK,
  SOURCE_LABEL,
  TIME_CONTROL_LABEL,
} from "../../games/labels";
import type { GameFilter } from "../../games/types";

type Option<K extends keyof GameFilter> = { value: NonNullable<GameFilter[K]>; label: string };

function options<K extends keyof GameFilter>(
  labels: Readonly<Record<NonNullable<GameFilter[K]>, string>>,
): Option<K>[] {
  return (Object.keys(labels) as NonNullable<GameFilter[K]>[]).map((value) => ({
    value,
    label: labels[value],
  }));
}

const TIME_OPTIONS = options<"timeControl">(TIME_CONTROL_LABEL);

const RESULT_OPTIONS = options<"result">({
  win: OUTCOME_LABEL.win,
  loss: OUTCOME_LABEL.loss,
  draw: OUTCOME_LABEL.draw,
  unknown: OUTCOME_LABEL.unknown,
});

const SIDE_OPTIONS = options<"side">({
  sente: `${SIDE_MARK.sente}${SIDE_LABEL.sente}`,
  gote: `${SIDE_MARK.gote}${SIDE_LABEL.gote}`,
});

const SOURCE_OPTIONS = options<"source">(SOURCE_LABEL);

const fieldClass =
  "min-h-10 rounded-full border-[1.5px] border-line-strong bg-surface px-3.5 text-ink transition focus-visible:border-primary";

/**
 * 一覧の絞り込み。条件はクエリ文字列に入れ、ローダーが絞り込む（URL を送れば同じ一覧になる）。
 * 選んだらすぐ反映する。相手の名前だけは入力の途中で一覧が変わらないよう、Enter か「探す」で反映する。
 * JavaScript が動かなくても、普通の GET のフォームとして送れる。
 */
export function GameFilters({ filter }: { filter: GameFilter }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState(filter);
  const [draft, setDraft] = useState(filter);
  // 「条件をクリア」などで URL が変わったら、入力中の値も合わせる
  if (source !== filter) {
    setSource(filter);
    setDraft(filter);
  }
  const bodyId = useId();
  const count = activeFilterCount(filter);

  const apply = (next: GameFilter) => {
    setDraft(next);
    const search = new URLSearchParams(filterToQuery(next)).toString();
    void router.visit((search ? `/?${search}` : "/") as Href, {
      replace: true,
      preserveScroll: true,
    });
  };

  const set = <K extends keyof GameFilter>(key: K, value: GameFilter[K]) =>
    apply({ ...draft, [key]: value });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    apply({ ...draft, opponent: draft.opponent?.trim() || null });
  };

  return (
    <section className="mt-5 card px-4 py-1.5 md:px-5" aria-label="絞り込み">
      <button
        type="button"
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 font-heading font-black md:hidden"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
      >
        絞り込み
        {count > 0 && (
          <span className="rounded-full bg-primary px-2 text-[0.75rem] leading-[1.6] text-on-primary">
            {count}
            <span className="sr-only">件の条件</span>
          </span>
        )}
        <svg
          className={`ml-auto transition-transform ${open ? "rotate-90" : ""}`}
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m9 18 6-6-6-6" />
        </svg>
      </button>
      <form
        id={bodyId}
        method="get"
        action="/"
        onSubmit={onSubmit}
        className={`${open ? "grid" : "hidden"} divide-y divide-dashed divide-line md:grid`}
      >
        <ChipGroup
          legend="持ち時間"
          name="tc"
          options={TIME_OPTIONS}
          value={draft.timeControl}
          onChange={(v) => set("timeControl", v)}
        />
        <ChipGroup
          legend="結果"
          name="result"
          options={RESULT_OPTIONS}
          value={draft.result}
          onChange={(v) => set("result", v)}
        />
        <ChipGroup
          legend="手番"
          name="side"
          options={SIDE_OPTIONS}
          value={draft.side}
          onChange={(v) => set("side", v)}
        />
        <Row label={<label htmlFor={`${bodyId}-opponent`}>相手</label>}>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={`${bodyId}-opponent`}
              type="search"
              name="opponent"
              maxLength={40}
              placeholder="名前の一部"
              autoComplete="off"
              value={draft.opponent ?? ""}
              onChange={(e) => setDraft({ ...draft, opponent: e.target.value })}
              className={`${fieldClass} w-full max-w-60 min-w-0 flex-1`}
            />
            <button
              type="submit"
              className="min-h-10 cursor-pointer rounded-full border-[1.5px] border-line-strong px-4 text-[0.88rem] font-extrabold transition hover:border-primary hover:text-primary"
            >
              探す
            </button>
          </div>
        </Row>
        <Row label={<span id={`${bodyId}-period`}>期間</span>}>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-labelledby={`${bodyId}-period`}
          >
            <input
              type="date"
              name="from"
              aria-label="この日から"
              value={draft.from ?? ""}
              max={draft.to ?? undefined}
              onChange={(e) => set("from", e.target.value || null)}
              className={fieldClass}
            />
            <span aria-hidden="true">〜</span>
            <input
              type="date"
              name="to"
              aria-label="この日まで"
              value={draft.to ?? ""}
              min={draft.from ?? undefined}
              onChange={(e) => set("to", e.target.value || null)}
              className={fieldClass}
            />
          </div>
        </Row>
        <ChipGroup
          legend="棋譜の出どころ"
          name="source"
          options={SOURCE_OPTIONS}
          value={draft.source}
          onChange={(v) => set("source", v)}
        />
      </form>
    </section>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 py-2.5 md:grid-cols-[7rem_minmax(0,1fr)] md:items-center md:gap-3">
      <div className="text-[0.82rem] font-extrabold text-ink-soft">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const chipClass =
  "inline-flex min-h-10 cursor-pointer items-center rounded-full border-[1.5px] border-line-strong bg-surface px-3.5 text-[0.86rem] font-extrabold whitespace-nowrap text-ink-soft transition hover:border-primary hover:text-ink has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary/55";

/** 「すべて」と選択肢からひとつ選ぶ札。中身はラジオボタンなので、矢印キーで選べる。 */
function ChipGroup<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <fieldset className="grid gap-1.5 py-2.5 md:grid-cols-[7rem_minmax(0,1fr)] md:items-center md:gap-3">
      <legend className="float-left text-[0.82rem] font-extrabold text-ink-soft">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        <label className={chipClass}>
          <input
            type="radio"
            name={name}
            value=""
            checked={value === null}
            onChange={() => onChange(null)}
            className="sr-only"
          />
          すべて
        </label>
        {options.map((o) => (
          <label key={o.value} className={chipClass}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
