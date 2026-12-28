import { useId, useState, type ReactNode } from "react";
import { apiErrorMessage } from "../../api/error-message";
import { SIDE_MARK } from "../../games/labels";
import type { GameSummary, SideAnswer, SideQuestion } from "../../games/types";
import { primaryButton } from "../ui";

/** 答えの API（PUT /api/games/[id]/side）のエラーの文言 */
export function sideErrorMessage(e: unknown): string {
  return apiErrorMessage(
    e,
    { not_found: "対局が見つかりません。消された可能性があります。" },
    "保存できませんでした。",
  );
}

/**
 * 「どちらがあなたですか？」。登録した名前で決まらなかったときに、保存の直後と詳細ページで聞く。
 * onAnswer は失敗したときにメッセージを返す。
 */
export function SidePrompt({
  game,
  question,
  onAnswer,
  className = "mt-3",
  framed = false,
}: {
  game: Pick<GameSummary, "senteName" | "goteName">;
  question: SideQuestion;
  onAnswer: (input: { answer: SideAnswer; remember: boolean }) => Promise<string | null>;
  className?: string;
  /** ページの上に単独で置くときは card にする。保存の結果の帯の中では内側の枠にする */
  framed?: boolean;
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
      className={`${className} grid gap-3 ${framed ? "card p-4 md:p-5" : "rounded-xl border border-line bg-surface p-3.5"}`}
      aria-describedby={`${id}-hint`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!answer) return;
        setPending(true);
        setError(await onAnswer({ answer, remember: remember && answer !== "none" }));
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
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] border-line px-3 transition hover:border-primary has-checked:border-primary has-checked:bg-primary-soft/50"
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
        <p role="alert" className="text-[0.9rem] font-bold text-primary-ink">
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
