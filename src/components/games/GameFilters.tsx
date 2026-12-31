import { Link, useRouter } from "@void/react";
import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { Href } from "void/routes";
import { activeFilterCount, filterToQuery, jstDayStart } from "../../games/filters";
import {
  OUTCOME_LABEL,
  RULE_LABEL,
  SIDE_LABEL,
  SIDE_MARK,
  SOURCE_LABEL,
  TIME_CONTROL_LABEL,
} from "../../games/labels";
import type { GameFilter } from "../../games/types";
import { CloseIcon, SearchIcon } from "../icons";
import { button, field, linkButton } from "../ui";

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

const RULE_OPTIONS = options<"rule">(RULE_LABEL);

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

/** 一覧の URL。条件はクエリ文字列に入れるので、URL を送れば同じ一覧になる */
export function listHref(filter: GameFilter): Href {
  const search = new URLSearchParams(filterToQuery(filter)).toString();
  return (search ? `/?${search}` : "/") as Href;
}

/**
 * 一覧の上の行（件数と勝敗・「検索」ボタン）と、絞り込みの欄。
 * 欄はふだん閉じておき、「検索」で開く。条件が付いた URL を開いたときは、条件をすぐ変えられるよう開いておく。
 * 閉じたあとも条件が付いているあいだは、一覧が絞られていることに気づけるよう、何で絞っているかを札で見せる。
 */
export function GameSearch({ filter, summary }: { filter: GameFilter; summary: ReactNode }) {
  const count = activeFilterCount(filter);
  const [open, setOpen] = useState(count > 0);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  return (
    <div className="mt-6 grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {summary}
        <button
          ref={toggleRef}
          type="button"
          className={`${button("secondary", "sm")} ml-auto aria-expanded:border-primary aria-expanded:text-primary-ink`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <SearchIcon size={18} />
          検索
          {count > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[0.75rem] leading-[1.6] text-on-primary">
              {count}
              <span className="sr-only">件の条件</span>
            </span>
          )}
        </button>
      </div>
      {count > 0 && !open && <ActiveFilters filter={filter} />}
      <GameFilters id={panelId} filter={filter} hidden={!open} onClose={close} />
    </div>
  );
}

type ActiveItem = { key: string; label: string; without: Partial<GameFilter> };

function slashDate(day: string): string {
  return day.replaceAll("-", "/");
}

/** 付いている条件を、外せる札として並べるための一覧 */
function activeItems(filter: GameFilter): ActiveItem[] {
  const items: ActiveItem[] = [];
  if (filter.timeControl) {
    items.push({
      key: "tc",
      label: TIME_CONTROL_LABEL[filter.timeControl],
      without: { timeControl: null },
    });
  }
  if (filter.rule) {
    items.push({ key: "rule", label: RULE_LABEL[filter.rule], without: { rule: null } });
  }
  if (filter.result) {
    items.push({ key: "result", label: OUTCOME_LABEL[filter.result], without: { result: null } });
  }
  if (filter.side) {
    items.push({
      key: "side",
      label: `${SIDE_MARK[filter.side]}${SIDE_LABEL[filter.side]}`,
      without: { side: null },
    });
  }
  if (filter.opponent) {
    items.push({
      key: "opponent",
      label: `相手「${filter.opponent}」`,
      without: { opponent: null },
    });
  }
  if (filter.from || filter.to) {
    const label =
      filter.from && filter.to
        ? `${slashDate(filter.from)}〜${slashDate(filter.to)}`
        : filter.from
          ? `${slashDate(filter.from)}から`
          : `${slashDate(filter.to ?? "")}まで`;
    items.push({ key: "period", label, without: { from: null, to: null } });
  }
  if (filter.source) {
    items.push({ key: "source", label: SOURCE_LABEL[filter.source], without: { source: null } });
  }
  return items;
}

/** 欄を閉じているときに見せる、今の条件。札を押すとその条件だけ外す */
function ActiveFilters({ filter }: { filter: GameFilter }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[0.82rem] font-extrabold text-ink-soft">絞り込み中</span>
      <ul className="contents">
        {activeItems(filter).map((item) => (
          <li key={item.key}>
            <Link
              href={listHref({ ...filter, ...item.without })}
              replace
              preserveScroll
              className="inline-flex min-h-11 items-center gap-1 rounded-full bg-primary-soft py-1 pr-2.5 pl-3.5 text-[0.86rem] font-extrabold text-ink no-underline transition hover:text-primary-ink"
              aria-label={`${item.label}の条件を外す`}
            >
              {item.label}
              <CloseIcon size={16} />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/" replace preserveScroll className={`${linkButton} text-[0.86rem]`}>
        すべて解除
      </Link>
    </div>
  );
}

/**
 * 絞り込みの欄。条件はクエリ文字列に入れ、ローダーが絞り込む（URL を送れば同じ一覧になる）。
 * 選んだらすぐ反映する。相手の名前だけは入力の途中で一覧が変わらないよう、Enter か「探す」で反映する。
 */
function GameFilters({
  id,
  filter,
  hidden,
  onClose,
}: {
  id: string;
  filter: GameFilter;
  hidden: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [source, setSource] = useState(filter);
  const [draft, setDraft] = useState(filter);
  // 札で条件を外したなどで URL が変わったら、入力中の値も合わせる
  if (source !== filter) {
    setSource(filter);
    setDraft(filter);
  }

  const apply = (next: GameFilter) => {
    setDraft(next);
    void router.visit(listHref(next), { replace: true, preserveScroll: true });
  };

  // 相手の名前（Enter か「探す」で反映）と打っている途中の日付は、ほかの条件を変えるときは URL の値のままにする
  const set = <K extends keyof GameFilter>(key: K, value: GameFilter[K]) =>
    apply({ ...draft, opponent: filter.opponent, from: filter.from, to: filter.to, [key]: value });

  // 年をキーボードで打つと「0020-12-01」のような途中の値でも change が来るので、
  // 日付として使える値になってから一覧を読み直す（それまでは入力欄の値だけ変える）
  const setDate = (key: "from" | "to", raw: string) => {
    const value = raw || null;
    if (value !== null && jstDayStart(value) === null) setDraft({ ...draft, [key]: value });
    else set(key, value);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    apply({ ...draft, opponent: draft.opponent?.trim() || null });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    // 検索欄の Esc は、まず入力を消すのに使われる
    const target = e.target;
    if (target instanceof HTMLInputElement && target.type === "search" && target.value) return;
    onClose();
  };

  return (
    <section
      id={id}
      hidden={hidden}
      className="card px-4 py-1.5 md:px-5"
      aria-label="絞り込み"
      onKeyDown={onKeyDown}
    >
      <form
        method="get"
        action="/"
        onSubmit={onSubmit}
        className="grid divide-y divide-dashed divide-line"
      >
        <ChipGroup
          legend="持ち時間"
          name="tc"
          options={TIME_OPTIONS}
          value={draft.timeControl}
          onChange={(v) => set("timeControl", v)}
        />
        <ChipGroup
          legend="ルール"
          name="rule"
          options={RULE_OPTIONS}
          value={draft.rule}
          onChange={(v) => set("rule", v)}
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
        <Row label={<label htmlFor={`${id}-opponent`}>相手</label>}>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={`${id}-opponent`}
              type="search"
              name="opponent"
              maxLength={40}
              placeholder="名前の一部"
              autoComplete="off"
              value={draft.opponent ?? ""}
              onChange={(e) => setDraft({ ...draft, opponent: e.target.value })}
              className={`${field} w-full max-w-60 flex-1`}
            />
            <button type="submit" className={button("secondary", "sm")}>
              探す
            </button>
          </div>
        </Row>
        <Row label={<span id={`${id}-period`}>期間</span>}>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-labelledby={`${id}-period`}
          >
            <input
              type="date"
              name="from"
              aria-label="この日から"
              value={draft.from ?? ""}
              max={draft.to ?? undefined}
              onChange={(e) => setDate("from", e.target.value)}
              className={field}
            />
            <span aria-hidden="true">〜</span>
            <input
              type="date"
              name="to"
              aria-label="この日まで"
              value={draft.to ?? ""}
              min={draft.from ?? undefined}
              onChange={(e) => setDate("to", e.target.value)}
              className={field}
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
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border-[1.5px] border-line-strong bg-surface px-3.5 text-[0.86rem] font-extrabold whitespace-nowrap text-ink-soft transition hover:border-primary hover:text-ink has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary/55";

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
