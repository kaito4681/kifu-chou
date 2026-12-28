import { Link } from "@void/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { fetch } from "void/client";
import type { Href } from "void/routes";
import { apiErrorBody, apiErrorMessage } from "../../api/error-message";
import { WEB_SAVE_LIMIT_TEXT } from "../../api/limits";
import {
  REASON_LABEL,
  SIDE_LABEL,
  SIDE_MARK,
  TIME_CONTROL_LABEL,
  formatJstDateTime,
  resultSummary,
} from "../../games/labels";
import {
  invalidKifMessage,
  isTooLargeKif,
  readSaveFailure,
  type SaveFailure,
} from "../../games/save-failure";
import type { GameSummary, SideAnswer, SideQuestion } from "../../games/types";
import { button, iconButton, notice, primaryButton, secondaryButton } from "../ui";
import { CloseIcon } from "../icons";
import { SidePrompt, sideErrorMessage } from "./SidePrompt";

/** クリップボードを読めなかった理由 */
type ClipFailure = "unsupported" | "denied" | "failed";

type Status =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "saving" }
  | { kind: "empty" }
  | { kind: "clip-error"; failure: ClipFailure }
  | { kind: "request-error"; message: string }
  | SaveFailure
  | {
      kind: "saved";
      game: GameSummary;
      askSide: SideQuestion | null;
      /** 「どちらがあなたですか？」に答えたら、その答え */
      answered: SideAnswer | null;
    };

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

/** 保存の API（POST /api/games）のエラーの文言。invalid_kif と duplicate は帯の形を変えて出す */
const SAVE_ERROR_TEXT: Readonly<Record<string, string>> = {
  game_limit: "保存できる対局は 1 人 10,000 局までです。",
  rate_limited: `続けて保存できるのは ${WEB_SAVE_LIMIT_TEXT}までです。しばらく待ってから、もう一度試してください。`,
};

/**
 * クリップボードや貼り付けた棋譜の保存。onChange は保存したときと、どちらが自分かに答えたときに呼ぶ
 * （一覧を読み直すため）。
 */
export function useSaveKif({ onChange }: { onChange?: () => Promise<void> } = {}) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pasteOpen, setPasteOpen] = useState(false);
  // 古い読み取りや保存の結果で、新しい結果を上書きしないための番号
  const run = useRef(0);

  const saveText = async (text: string, id: number) => {
    if (!text.trim()) {
      setStatus({ kind: "empty" });
      return;
    }
    if (isTooLargeKif(text)) {
      setStatus({ kind: "invalid-kif", detail: { reason: "too_large" } });
      return;
    }
    setStatus({ kind: "saving" });
    try {
      const saved = await fetch("/api/games", { method: "POST", body: { kif: text } });
      if (id !== run.current) return;
      setStatus({ kind: "saved", game: saved.game, askSide: saved.askSide, answered: null });
      await onChange?.();
    } catch (e) {
      if (id !== run.current) return;
      setStatus(failedStatus(e));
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
      await fetch("/api/games/[id]/side", { method: "PUT", params: { id: game.id }, body: input });
    } catch (e) {
      return sideErrorMessage(e);
    }
    // 答えを待つあいだに別の棋譜を保存していたら、その結果には入れない
    setStatus((s) =>
      s.kind === "saved" && s.game.id === game.id ? { ...s, answered: input.answer } : s,
    );
    await onChange?.();
    return null;
  };

  const dismiss = () => {
    run.current++;
    setStatus({ kind: "idle" });
  };

  return {
    status,
    busy: status.kind === "reading" || status.kind === "saving",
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

/** 保存できなかったときの状態。読めない棋譜と保存済みの対局は、帯の形を変えて出す */
function failedStatus(e: unknown): Status {
  const failure = readSaveFailure(apiErrorBody(e));
  if (failure) return failure;
  return {
    kind: "request-error",
    message: apiErrorMessage(e, SAVE_ERROR_TEXT, "保存できませんでした。"),
  };
}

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
      className={`${button("primary")} min-h-13 text-[1.02rem] ${className}`}
      onClick={save.fromClipboard}
      disabled={save.busy}
    >
      <ClipboardIcon />
      {label}
    </button>
  );
}

/** 保存の結果の帯。読み上げは SaveResult の常に置いてある領域が受け持つ */
function Banner({
  tone,
  title,
  onClose,
  message,
  children,
}: {
  tone: keyof typeof notice;
  title: string;
  onClose: () => void;
  message?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`px-4 py-3 ${notice[tone]}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-2">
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
  const result = resultSummary(game.winner, game.mySide).label;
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

function GameLink({ gameId, label }: { gameId: string; label: string }) {
  return (
    <Link href={`/games/${gameId}` as Href} className={`${secondaryButton} mt-3`}>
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
        <Banner tone="info" title={CLIP_FAILURE_TEXT[status.failure]} onClose={save.dismiss}>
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
          title="保存できませんでした"
          onClose={save.dismiss}
          message={<p className="text-[0.9rem]">{status.message}</p>}
        />
      );
      break;
    case "invalid-kif":
      banner = (
        <Banner
          tone="error"
          title="棋譜を読めませんでした"
          onClose={save.dismiss}
          message={
            <>
              <p className="text-[0.9rem] font-bold">{invalidKifMessage(status.detail)}</p>
              <p className="mt-1 text-[0.86rem] text-ink-soft">
                KIF 形式の棋譜を、途中で切れないようにすべてコピーしてください。
              </p>
            </>
          }
        />
      );
      break;
    case "duplicate":
      banner = (
        <Banner
          tone="info"
          title="この対局は保存済みです"
          onClose={save.dismiss}
          message={<GameLine game={status.game} />}
        >
          <GameLink gameId={status.game.id} label="保存済みの対局を見る" />
        </Banner>
      );
      break;
    case "saved":
      banner = (
        <Banner
          tone="ok"
          title="保存しました"
          onClose={save.dismiss}
          message={<GameLine game={status.game} />}
        >
          {status.askSide && status.answered === null ? (
            <SidePrompt
              game={status.game}
              question={status.askSide}
              onAnswer={(input) => save.answer(status.game, input)}
            />
          ) : (
            <>
              {status.answered && <AnsweredLine game={status.game} answer={status.answered} />}
              <GameLink gameId={status.game.id} label="対局を見る" />
            </>
          )}
        </Banner>
      );
      break;
  }

  const spoken = announcement(status);
  return (
    <>
      {/* 読み上げの領域は常に置いておき、中身だけを替える（中身を持ったまま入れると読まれないことがある） */}
      <p role="status" className="sr-only">
        {spoken?.urgent ? "" : spoken?.text}
      </p>
      <p role="alert" className="sr-only">
        {spoken?.urgent ? spoken.text : ""}
      </p>
      <div ref={ref} className="mt-4 scroll-my-24 empty:hidden">
        {banner}
      </div>
    </>
  );
}

/** 帯の見出しと要点。エラーは urgent で、すぐに読み上げる */
function announcement(status: SaveKif["status"]): { text: string; urgent: boolean } | null {
  switch (status.kind) {
    case "empty":
      return { text: "クリップボードが空です。", urgent: false };
    case "clip-error":
      return { text: CLIP_FAILURE_TEXT[status.failure], urgent: false };
    case "request-error":
      return { text: `保存できませんでした。${status.message}`, urgent: true };
    case "invalid-kif":
      return { text: `棋譜を読めませんでした。${invalidKifMessage(status.detail)}`, urgent: true };
    case "duplicate":
      return { text: "この対局は保存済みです。", urgent: false };
    case "saved":
      return { text: "保存しました。", urgent: false };
    default:
      return null;
  }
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

/** 手で貼り付ける欄。クリップボードを読めなかったときにも開く。Esc か「やめる」で閉じる。 */
export function PasteDialog({ save }: { save: SaveKif }) {
  const ref = useRef<HTMLDialogElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const id = useId();
  const failure = save.status.kind === "clip-error" ? save.status.failure : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (save.pasteOpen && !dialog.open) {
      dialog.showModal();
      // showModal は最初のボタン（閉じる）にフォーカスを置くので、すぐ貼り付けられるよう欄へ移す
      textareaRef.current?.focus();
    } else if (!save.pasteOpen && dialog.open) dialog.close();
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
          <p className="rounded-xl bg-tint px-3 py-2 text-[0.88rem]">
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
          ref={textareaRef}
          placeholder={
            "開始日時：2026/12/27 21:04:05\n先手：…\n後手：…\n手数----指手---------消費時間--\n   1 ７六歩(77)   ( 0:01/00:00:01)"
          }
          className="min-h-48 w-full resize-y rounded-xl border-[1.5px] border-line-strong bg-bg p-3 font-mono text-[0.85rem] leading-normal transition focus-visible:border-primary"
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
