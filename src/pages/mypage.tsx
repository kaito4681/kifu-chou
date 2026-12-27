import { action, Link, useForm } from "@void/react";
import { useState } from "react";
import { ArrowLeftIcon } from "../components/icons";
import { MAX_PLAYER_NAME_LENGTH } from "../players/name";
import type { Props } from "./mypage.server";

const input =
  "min-h-11 w-full min-w-0 rounded-xl border-[1.5px] border-line-strong bg-surface px-3 py-1.5 text-base text-ink placeholder:text-ink-soft/70";
const primaryButton =
  "inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary px-5 py-2 font-heading text-[0.9rem] font-black whitespace-nowrap text-on-primary transition enabled:hover:bg-primary-hover disabled:cursor-default disabled:opacity-50";
const ghostButton =
  "inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-line-strong px-3.5 py-1.5 font-heading text-[0.85rem] font-black whitespace-nowrap text-ink transition enabled:hover:border-primary enabled:hover:text-primary disabled:cursor-default disabled:opacity-50";
const dangerButton =
  "inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary px-3.5 py-1.5 font-heading text-[0.85rem] font-black whitespace-nowrap text-on-primary transition enabled:hover:bg-primary-hover disabled:cursor-default disabled:opacity-50";

export default function MyPage({ names }: Props) {
  return (
    <section className="container-page max-w-205 pt-4 pb-8 md:pt-6">
      <Link
        href="/"
        className="-ml-1 inline-flex min-h-10 items-center gap-1 p-1 text-[0.9rem] font-extrabold text-ink-soft no-underline"
      >
        <ArrowLeftIcon size={18} />
        棋譜一覧
      </Link>
      <h1 className="mt-2 text-[clamp(1.3rem,1rem+1.5vw,1.8rem)] font-bold">マイページ</h1>

      <div className="mt-6 card px-4 py-5 md:px-6">
        <h2 className="text-[1.1rem] font-black">自分の名前</h2>
        <div className="mt-1 grid gap-1 text-[0.9rem] [word-break:auto-phrase] text-ink-soft">
          <p>棋譜の先手・後手の名前がここにある名前と同じなら、その側をあなたとして扱います。</p>
          <p>
            将棋ウォーズの ID
            や、ほかのアプリで使っている名前を登録してください。大文字と小文字は区別します。
          </p>
        </div>

        {names.length === 0 ? (
          <p className="mt-4 rounded-xl bg-tint px-4 py-3 text-[0.9rem] text-ink-soft">
            まだ名前がありません。名前がないと、棋譜を保存するたびにどちらが自分かを聞きます。
          </p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {names.map((n) => (
              <NameRow key={n.id} id={n.id} name={n.name} />
            ))}
          </ul>
        )}

        <AddNameForm />
      </div>
    </section>
  );
}

function AddNameForm() {
  const form = useForm("/mypage?add", { name: "" }, { resetOnSuccess: true, throwOnError: false });
  return (
    <form action={form.post} className="mt-5 border-t border-line pt-4">
      <label htmlFor="new-name" className="text-[0.9rem] font-extrabold">
        名前を追加
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="new-name"
          name="name"
          value={form.data.name}
          onChange={(e) => form.setData("name", e.target.value)}
          maxLength={MAX_PLAYER_NAME_LENGTH}
          autoComplete="off"
          placeholder="例: shogi_taro"
          aria-invalid={form.errors.name ? true : undefined}
          aria-describedby={form.errors.name ? "new-name-error" : undefined}
          className={input}
        />
        <button type="submit" className={primaryButton} disabled={form.pending}>
          追加
        </button>
      </div>
      {form.errors.name && (
        <p
          id="new-name-error"
          role="alert"
          className="mt-1.5 text-[0.85rem] font-bold text-primary"
        >
          {form.errors.name}
        </p>
      )}
    </form>
  );
}

function NameRow({ id, name }: { id: string; name: string }) {
  const [mode, setMode] = useState<"view" | "edit" | "confirmDelete">("view");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mode === "edit") {
    return <RenameForm id={id} name={name} onDone={() => setMode("view")} />;
  }

  return (
    <li className="rounded-xl border border-line px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-extrabold break-all">{name}</span>
        {mode === "view" ? (
          <div className="flex gap-2">
            <button type="button" className={ghostButton} onClick={() => setMode("edit")}>
              変更
            </button>
            <button
              type="button"
              className={ghostButton}
              onClick={() => {
                setError(null);
                setMode("confirmDelete");
              }}
            >
              削除
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="削除の確認">
            <span className="text-[0.85rem] font-bold">削除しますか？</span>
            <button
              type="button"
              className={dangerButton}
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                const result = await action("/mypage?delete", { data: { id } });
                setDeleting(false);
                if (!result.ok) {
                  setError(result.error.message);
                  setMode("view");
                }
              }}
            >
              削除する
            </button>
            <button
              type="button"
              className={ghostButton}
              disabled={deleting}
              onClick={() => setMode("view")}
            >
              やめる
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-[0.85rem] font-bold text-primary">
          {error}
        </p>
      )}
    </li>
  );
}

function RenameForm({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const form = useForm("/mypage?rename", { id, name }, { throwOnError: false, onSuccess: onDone });
  const inputId = `rename-${id}`;
  return (
    <li className="rounded-xl border border-primary/50 px-3 py-2">
      <form action={form.post} className="grid gap-1.5">
        <label htmlFor={inputId} className="text-[0.85rem] font-extrabold text-ink-soft">
          「{name}」を変更
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={inputId}
            name="name"
            value={form.data.name}
            onChange={(e) => form.setData("name", e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onDone();
            }}
            maxLength={MAX_PLAYER_NAME_LENGTH}
            autoComplete="off"
            // 変更を押したらすぐ書き直せるようにする
            autoFocus
            aria-invalid={form.errors.name ? true : undefined}
            className={`${input} flex-1 basis-48`}
          />
          <div className="flex gap-2">
            <button type="submit" className={primaryButton} disabled={form.pending}>
              保存
            </button>
            <button type="button" className={ghostButton} onClick={onDone}>
              やめる
            </button>
          </div>
        </div>
        {form.errors.name && (
          <p role="alert" className="text-[0.85rem] font-bold text-primary">
            {form.errors.name}
          </p>
        )}
      </form>
    </li>
  );
}
