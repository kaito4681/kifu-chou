import { action, Link, useRouter } from "@void/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Href } from "void/routes";
import {
  REASON_LABEL,
  SIDE_LABEL,
  SIDE_MARK,
  TIME_CONTROL_LABEL,
  formatJstDateTime,
} from "../../games/labels";
import type { GameSummary, SaveOutcome, SideAnswer, SideQuestion } from "../../games/types";
import { CloseIcon, iconButton, linkButton, primaryButton, secondaryButton } from "./bits";

/** クリップボードを読めなかった理由 */
type ClipFailure = "unsupported" | "denied" | "failed";

type Status =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "saving" }
  | { kind: "empty" }
  | { kind: "clip-error"; failure: ClipFailure }
  | { kind: "request-error"; message: string }
  | { kind: "outcome"; outcome: SaveOutcome; answered: SideAnswer | null };

class ClipReadError extends Error {
  constructor(readonly failure: ClipFailure) {
    super(failure);
  }
}

/**
 * クリップボードの文字を読む。クリックの処理の中で、await より前に呼ぶこと
 * （Safari と Firefox は、操作の直後でないと読ませてくれない）。
 */
function readClipboard(): Promise<string> {
  // http（localhost 以外）や古いブラウザには navigator.clipboard がない
  if (!window.isSecureContext || typeof navigator.clipboard?.readText !== "function") {
    return Promise.reject(new ClipReadError("unsupported"));
  }
  return navigator.clipboard.readText().catch((e: unknown) => {
    // 許可しなかった、または Safari の「ペースト」を押さずに閉じた
    const denied = e instanceof DOMException && e.name === "NotAllowedError";
    throw new ClipReadError(denied ? "denied" : "failed");
  });
}

const CLIP_FAILURE_TEXT: Readonly<Record<ClipFailure, string>> = {
  unsupported: "このブラウザではクリップボードを読めません。",
  denied: "クリップボードを読む許可がありませんでした。",
  failed: "クリップボードを読めませんでした。",
};

function messageOf(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "保存できませんでした。";
}

/** 一覧を読み直す。保存した対局は一番新しいことが多いので、「もっと見る」の続きは捨てて最初から読む */
function reloadList(router: ReturnType<typeof useRouter>) {
  const url = new URL(router.url);
  url.searchParams.delete("cursor");
  return router.visit(`${url.pathname}${url.search}` as Href, {
    replace: true,
    preserveScroll: true,
  });
}

export function useSaveKif() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pasteOpen, setPasteOpen] = useState(false);
  // 古い読み取りや保存の結果で、新しい結果を上書きしないための番号
  const run = useRef(0);

  const saveText = async (text: string, id: number) => {
    if (!text.trim()) {
      setStatus({ kind: "empty" });
      return;
    }
    setStatus({ kind: "saving" });
    try {
      const reply = await action("/?save", { data: { kif: text } });
      if (id !== run.current) return;
      if (!reply.ok || !reply.result) {
        setStatus({
          kind: "request-error",
          message: reply.ok ? "保存できませんでした。" : messageOf(reply.error),
        });
        return;
      }
      setStatus({ kind: "outcome", outcome: reply.result, answered: null });
      if (reply.result.kind === "saved") await reloadList(router);
    } catch (e) {
      if (id === run.current) setStatus({ kind: "request-error", message: messageOf(e) });
    }
  };

  const fromClipboard = () => {
    const id = ++run.current;
    const reading = readClipboard();
    setStatus({ kind: "reading" });
    reading.then(
      (text) => {
        if (id === run.current) void saveText(text, id);
      },
      (e: unknown) => {
        if (id !== run.current) return;
        setStatus({
          kind: "clip-error",
          failure: e instanceof ClipReadError ? e.failure : "failed",
        });
        setPasteOpen(true);
      },
    );
  };

  const fromPaste = (text: string) => {
    setPasteOpen(false);
    void saveText(text, ++run.current);
  };

  const answer = async (
    game: GameSummary,
    input: { answer: SideAnswer; remember: boolean },
  ): Promise<string | null> => {
    try {
      const reply = await action("/?side", { data: { gameId: game.id, ...input } });
      if (!reply.ok) return messageOf(reply.error);
      setStatus((s) => (s.kind === "outcome" ? { ...s, answered: input.answer } : s));
      await reloadList(router);
      return null;
    } catch (e) {
      return messageOf(e);
    }
  };

  const dismiss = () => {
    run.current++;
    setStatus({ kind: "idle" });
  };

  return {
    status,
    busy: status.kind === "reading" || status.kind === "saving",
    savedId:
      status.kind === "outcome" && status.outcome.kind === "saved" ? status.outcome.game.id : null,
    pasteOpen,
    openPaste: () => setPasteOpen(true),
    closePaste: () => setPasteOpen(false),
    fromClipboard,
    fromPaste,
    answer,
    dismiss,
  };
}

export type SaveKif = ReturnType<typeof useSaveKif>;

function ClipboardIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11v6M9 14l3 3 3-3" />
    </svg>
  );
}

export function SaveButton({ save, className = "" }: { save: SaveKif; className?: string }) {
  const label =
    save.status.kind === "reading"
      ? "読み込んでいます…"
      : save.status.kind === "saving"
        ? "保存しています…"
        : "クリップボードから読み込む";
  return (
    <button
      type="button"
      className={`${primaryButton} min-h-13 px-6 text-[1.02rem] ${className}`}
      onClick={save.fromClipboard}
      disabled={save.busy}
    >
      <ClipboardIcon />
      {label}
    </button>
  );
}

export function SaveHelp({ save }: { save: SaveKif }) {
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 text-[0.86rem] text-ink-soft">
      <span>将棋ウォーズなどで棋譜（KIF）をコピーしてから押してください。</span>
      <button type="button" className={`${linkButton} text-[0.86rem]`} onClick={save.openPaste}>
        貼り付けて保存する
      </button>
    </p>
  );
}

const bannerTone = {
  ok: "border-win bg-win-soft/50",
  info: "border-line-strong bg-surface",
  error: "border-primary bg-primary-soft/60",
} as const;

/**
 * 保存の結果の帯。見出しと説明（message）だけを role の中に入れ、
 * ボタンやフォーム（children）は読み上げの対象にしない。
 */
function Banner({
  tone,
  title,
  role,
  onClose,
  message,
  children,
}: {
  tone: keyof typeof bannerTone;
  title: string;
  role: "status" | "alert";
  onClose: () => void;
  message?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`rounded-[14px] border-[1.5px] px-4 py-3 ${bannerTone[tone]}`}>
      <div className="flex items-start gap-2">
        <div role={role} className="min-w-0 flex-1 pt-2">
          <h2 className="text-[1.05rem] font-bold">{title}</h2>
          {message}
        </div>
        <button
          type="button"
          className={`${iconButton} -mr-2`}
          onClick={onClose}
          aria-label="閉じる"
        >
          <CloseIcon />
        </button>
      </div>
      {children}
    </div>
  );
}

function GameLine({ game }: { game: GameSummary }) {
  const result =
    game.winner === "draw"
      ? "引き分け"
      : game.winner
        ? `${SIDE_LABEL[game.winner]}の勝ち`
        : "勝敗不明";
  return (
    <p className="text-[0.9rem] [word-break:auto-phrase]">
      <span className="font-extrabold">
        {SIDE_MARK.sente}
        {game.senteName} 対 {SIDE_MARK.gote}
        {game.goteName}
      </span>
      <span className="text-ink-soft">
        {" "}
        ・{formatJstDateTime(game.startedAt)}・{TIME_CONTROL_LABEL[game.timeControl]}・{result}（
        {REASON_LABEL[game.resultReason]}）・{game.moveCount}手
      </span>
    </p>
  );
}

function GameLink({ game, label }: { game: GameSummary; label: string }) {
  return (
    <Link href={`/games/${game.id}` as Href} className={`${secondaryButton} mt-3`}>
      {label}
    </Link>
  );
}

/** 保存の結果。ボタンの下に出す。 */
export function SaveResult({ save }: { save: SaveKif }) {
  const { status } = save;
  const ref = useRef<HTMLDivElement>(null);
  const shown = !["idle", "reading", "saving"].includes(status.kind);

  // スマホではボタンが画面の下にあるので、結果が見える位置まで動かす
  useEffect(() => {
    if (shown) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [shown, status]);

  let banner: ReactNode = null;
  switch (status.kind) {
    case "empty":
      banner = (
        <Banner
          tone="info"
          role="status"
          title="クリップボードが空です"
          onClose={save.dismiss}
          message={
            <p className="text-[0.9rem] text-ink-soft">
              棋譜をコピーしてから、もう一度押してください。
            </p>
          }
        />
      );
      break;
    case "clip-error":
      banner = (
        <Banner
          tone="info"
          role="status"
          title={CLIP_FAILURE_TEXT[status.failure]}
          onClose={save.dismiss}
        >
          <button type="button" className={`${secondaryButton} mt-2`} onClick={save.openPaste}>
            貼り付けて保存する
          </button>
        </Banner>
      );
      break;
    case "request-error":
      banner = (
        <Banner
          tone="error"
          role="alert"
          title="保存できませんでした"
          onClose={save.dismiss}
          message={<p className="text-[0.9rem]">{status.message}</p>}
        />
      );
      break;
    case "outcome": {
      const { outcome } = status;
      if (outcome.kind === "error") {
        banner = (
          <Banner
            tone="error"
            role="alert"
            title="棋譜を読めませんでした"
            onClose={save.dismiss}
            message={
              <>
                <p className="text-[0.9rem] font-bold">{outcome.message}</p>
                <p className="mt-1 text-[0.86rem] text-ink-soft">
                  KIF 形式の棋譜を、途中で切れないようにすべてコピーしてください。
                </p>
              </>
            }
          />
        );
      } else if (outcome.kind === "duplicate") {
        banner = (
          <Banner
            tone="info"
            role="status"
            title="この対局は保存済みです"
            onClose={save.dismiss}
            message={<GameLine game={outcome.game} />}
          >
            <GameLink game={outcome.game} label="保存済みの対局を見る" />
          </Banner>
        );
      } else {
        banner = (
          <Banner
            tone="ok"
            role="status"
            title="保存しました"
            onClose={save.dismiss}
            message={<GameLine game={outcome.game} />}
          >
            {outcome.askSide && status.answered === null ? (
              <SidePrompt game={outcome.game} question={outcome.askSide} save={save} />
            ) : (
              <>
                {status.answered && <AnsweredLine game={outcome.game} answer={status.answered} />}
                <GameLink game={outcome.game} label="対局を見る" />
              </>
            )}
          </Banner>
        );
      }
      break;
    }
  }

  return (
    <div ref={ref} className="mt-4 scroll-my-24 empty:hidden">
      {banner}
    </div>
  );
}

function AnsweredLine({ game, answer }: { game: GameSummary; answer: SideAnswer }) {
  return (
    <p className="mt-2 text-[0.9rem]">
      {answer === "none"
        ? "他人の対局として保存しました。"
        : `${SIDE_LABEL[answer]}（${answer === "sente" ? game.senteName : game.goteName}）をあなたとして保存しました。`}
    </p>
  );
}

/** 「どちらがあなたですか？」。登録した名前で決まらなかったときに聞く。 */
function SidePrompt({
  game,
  question,
  save,
}: {
  game: GameSummary;
  question: SideQuestion;
  save: SaveKif;
}) {
  const id = useId();
  const [answer, setAnswer] = useState<SideAnswer | null>(null);
  const [remember, setRemember] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choices: { value: SideAnswer; label: ReactNode }[] = [
    {
      value: "sente",
      label: (
        <>
          先手{" "}
          <span className="font-extrabold">
            {SIDE_MARK.sente}
            {game.senteName}
          </span>
        </>
      ),
    },
    {
      value: "gote",
      label: (
        <>
          後手{" "}
          <span className="font-extrabold">
            {SIDE_MARK.gote}
            {game.goteName}
          </span>
        </>
      ),
    },
    { value: "none", label: "どちらでもない（他人の対局）" },
  ];

  return (
    <form
      className="mt-3 grid gap-3 rounded-xl border border-line bg-surface p-3.5"
      aria-describedby={`${id}-hint`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!answer) return;
        setPending(true);
        setError(await save.answer(game, { answer, remember: remember && answer !== "none" }));
        setPending(false);
      }}
    >
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 font-heading font-black">どちらがあなたですか？</legend>
        <p id={`${id}-hint`} className="text-[0.86rem] text-ink-soft">
          登録した名前では決められませんでした。答えるまで、勝ち負けは「未回答」になります。
        </p>
        {choices.map((c) => (
          <label
            key={c.value}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border-[1.5px] border-line px-3 transition hover:border-primary has-checked:border-primary has-checked:bg-primary-soft/50"
          >
            <input
              type="radio"
              name={`${id}-side`}
              value={c.value}
              checked={answer === c.value}
              onChange={() => setAnswer(c.value)}
              className="size-4 accent-primary"
            />
            <span className="min-w-0 break-all">{c.label}</span>
          </label>
        ))}
      </fieldset>
      {question.canRemember && (
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 px-1 has-disabled:cursor-default has-disabled:opacity-50">
          <input
            type="checkbox"
            checked={remember && answer !== "none"}
            disabled={answer === "none"}
            onChange={(e) => setRemember(e.target.checked)}
            className="mt-1.5 size-4 accent-primary"
          />
          <span>
            この名前を保存する
            <span className="block text-[0.82rem] text-ink-soft">
              次からは、この名前の側を自動であなたにします。保存しなければ、この対局だけの答えになります。
            </span>
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-[0.9rem] font-bold text-primary">
          {error}
        </p>
      )}
      <div>
        <button type="submit" className={primaryButton} disabled={!answer || pending}>
          {pending ? "保存しています…" : "決める"}
        </button>
      </div>
    </form>
  );
}

/** 手で貼り付ける欄。クリップボードを読めなかったときにも開く。Esc か「やめる」で閉じる。 */
export function PasteDialog({ save }: { save: SaveKif }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const id = useId();
  const failure = save.status.kind === "clip-error" ? save.status.failure : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (save.pasteOpen && !dialog.open) dialog.showModal();
    else if (!save.pasteOpen && dialog.open) dialog.close();
  }, [save.pasteOpen]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={save.closePaste}
      className="m-auto w-[min(40rem,calc(100%-2rem))] max-w-none card bg-surface p-0 text-ink shadow-pop backdrop:bg-black/45"
    >
      <form
        className="grid gap-3 p-4 md:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.fromPaste(text);
          setText("");
        }}
      >
        <div className="flex items-start gap-2">
          <h2 id={`${id}-title`} className="flex-1 pt-2 text-[1.1rem] font-bold">
            棋譜を貼り付けて保存
          </h2>
          <button
            type="button"
            className={`${iconButton} -mr-2`}
            onClick={save.closePaste}
            aria-label="閉じる"
          >
            <CloseIcon />
          </button>
        </div>
        {failure && (
          <p className="rounded-lg bg-tint px-3 py-2 text-[0.88rem]">
            {CLIP_FAILURE_TEXT[failure]}下の欄に貼り付けてください。
          </p>
        )}
        <label htmlFor={`${id}-kif`} className="text-[0.88rem] text-ink-soft">
          欄を長押し（パソコンなら Ctrl+V / ⌘V）して、コピーした棋譜（KIF）を貼り付けてください。
        </label>
        <textarea
          id={`${id}-kif`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoFocus
          placeholder={
            "開始日時：2026/12/27 21:04:05\n先手：…\n後手：…\n手数----指手---------消費時間--\n   1 ７六歩(77)   ( 0:01/00:00:01)"
          }
          className="min-h-48 w-full resize-y rounded-xl border-[1.5px] border-line-strong bg-bg p-3 font-mono text-[0.85rem] leading-normal focus-visible:border-primary"
        />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={save.closePaste}>
            やめる
          </button>
          <button type="submit" className={primaryButton} disabled={!text.trim()}>
            保存する
          </button>
        </div>
      </form>
    </dialog>
  );
}
