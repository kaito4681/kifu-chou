import { Link } from "@void/react";
import { useState, type FormEvent } from "react";
import { fetch } from "void/client";
import { apiErrorMessage } from "../api/error-message";
import { BackLink } from "../components/BackLink";
import { ApiTokens } from "../components/tokens/ApiTokens";
import { button, field } from "../components/ui";
import { MAX_PLAYER_NAME_LENGTH, MAX_PLAYER_NAMES } from "../players/name";
import type { PlayerName } from "../players/store";
import type { Props } from "./mypage.server";

const input = `${field} w-full`;
const primaryButton = `${button("primary", "sm")} shrink-0`;
const ghostButton = `${button("secondary", "sm")} shrink-0`;

/** 名前の API（/api/player-names）のエラーの文言 */
const NAME_ERROR_TEXT: Readonly<Record<string, string>> = {
  name_empty: "名前を入力してください",
  name_too_long: `名前は${MAX_PLAYER_NAME_LENGTH}文字までです`,
  name_duplicate: "この名前はもう登録してあります",
  name_limit: `名前は${MAX_PLAYER_NAMES}個まで登録できます`,
  not_found: "名前が見つかりません。ページを読み込み直してください",
};

function nameError(e: unknown, fallback: string): string {
  return apiErrorMessage(e, NAME_ERROR_TEXT, fallback);
}

/** 名前の一覧。最初は loader から受け取り、足す・変える・消すの API の結果で書き換える */
function useNames(initial: PlayerName[]) {
  const [state, setState] = useState({ source: initial, names: initial });
  let names = state.names;
  if (state.source !== initial) {
    names = initial;
    setState({ source: initial, names });
  }
  const update = (next: (names: PlayerName[]) => PlayerName[]) =>
    setState((s) => ({ ...s, names: next(s.names) }));
  return {
    names,
    added: (name: PlayerName) => update((list) => [...list, name]),
    renamed: (name: PlayerName) =>
      update((list) => list.map((row) => (row.id === name.id ? name : row))),
    deleted: (id: string) => update((list) => list.filter((row) => row.id !== id)),
  };
}

type Names = ReturnType<typeof useNames>;

export default function MyPage({ names: initial, tokens }: Props) {
  const names = useNames(initial);
  return (
    <section className="container-page max-w-205 pt-4 pb-8 md:pt-6">
      <BackLink />
      <h1 className="mt-2 page-title">マイページ</h1>

      <div className="mt-6 card px-4 py-5 md:px-6">
        <h2 className="text-[1.1rem] font-black">自分の名前</h2>
        <div className="mt-1 grid gap-1 text-[0.9rem] [word-break:auto-phrase] text-ink-soft">
          <p>棋譜の先手・後手の名前がここにある名前と同じなら、その側をあなたとして扱います。</p>
          <p>
            将棋ウォーズの ID
            や、ほかのアプリで使っている名前を登録してください。大文字と小文字は区別します。
          </p>
        </div>

        {names.names.length === 0 ? (
          <p className="mt-4 rounded-xl bg-tint px-4 py-3 text-[0.9rem] text-ink-soft">
            まだ名前がありません。名前がないと、棋譜を保存するたびにどちらが自分かを聞きます。
          </p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {names.names.map((n) => (
              <NameRow key={n.id} id={n.id} name={n.name} names={names} />
            ))}
          </ul>
        )}

        <AddNameForm names={names} />
      </div>

      <div className="mt-6 card px-4 py-5 md:px-6">
        <h2 className="text-[1.1rem] font-black">API トークン</h2>
        <div className="mt-1 grid gap-1 text-[0.9rem] [word-break:auto-phrase] text-ink-soft">
          <p>
            iPhone のショートカットや手元のツールから、ログインせずに棋譜を送るための合言葉です。
            作ったときに一度だけ表示されます。
          </p>
          <p>
            <Link href="/shortcut" className="font-extrabold">
              iPhone のショートカットで棋譜を送る方法
            </Link>
          </p>
        </div>
        <ApiTokens initial={tokens} />
      </div>
    </section>
  );
}

/** 名前を送るフォームの状態。送っているあいだはボタンを押せなくする */
function useNameForm(initial: string, send: (name: string) => Promise<void>, fallback: string) {
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await send(value);
    } catch (err) {
      setError(nameError(err, fallback));
    } finally {
      setPending(false);
    }
  };
  return { value, setValue, pending, error, onSubmit };
}

function AddNameForm({ names }: { names: Names }) {
  const form = useNameForm(
    "",
    async (name) => {
      names.added(await fetch("/api/player-names", { method: "POST", body: { name } }));
      form.setValue("");
    },
    "追加できませんでした",
  );
  return (
    <form onSubmit={form.onSubmit} className="mt-5 border-t border-line pt-4">
      <label htmlFor="new-name" className="text-[0.9rem] font-extrabold">
        名前を追加
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="new-name"
          name="name"
          value={form.value}
          onChange={(e) => form.setValue(e.target.value)}
          autoComplete="off"
          placeholder="例: shogi_taro"
          aria-invalid={form.error ? true : undefined}
          aria-describedby={form.error ? "new-name-error" : undefined}
          className={input}
        />
        <button type="submit" className={primaryButton} disabled={form.pending}>
          追加
        </button>
      </div>
      {form.error && (
        <p
          id="new-name-error"
          role="alert"
          className="mt-1.5 text-[0.85rem] font-bold text-primary-ink"
        >
          {form.error}
        </p>
      )}
    </form>
  );
}

function NameRow({ id, name, names }: { id: string; name: string; names: Names }) {
  const [mode, setMode] = useState<"view" | "edit" | "confirmDelete">("view");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mode === "edit") {
    return <RenameForm id={id} name={name} names={names} onDone={() => setMode("view")} />;
  }

  return (
    <li className="rounded-xl border border-line py-2 pr-2 pl-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-extrabold break-all">{name}</span>
        {mode === "view" ? (
          <div className="flex gap-2">
            <button
              type="button"
              className={ghostButton}
              onClick={() => {
                // 前に削除で失敗したときのエラーを残さない
                setError(null);
                setMode("edit");
              }}
            >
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
              className={primaryButton}
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await fetch("/api/player-names/[id]", { method: "DELETE", params: { id } });
                  names.deleted(id);
                } catch (e) {
                  setError(nameError(e, "削除できませんでした"));
                  setDeleting(false);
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
        <p role="alert" className="mt-1 text-[0.85rem] font-bold text-primary-ink">
          {error}
        </p>
      )}
    </li>
  );
}

function RenameForm({
  id,
  name,
  names,
  onDone,
}: {
  id: string;
  name: string;
  names: Names;
  onDone: () => void;
}) {
  const form = useNameForm(
    name,
    async (value) => {
      names.renamed(
        await fetch("/api/player-names/[id]", {
          method: "PATCH",
          params: { id },
          body: { name: value },
        }),
      );
      onDone();
    },
    "変更できませんでした",
  );
  const inputId = `rename-${id}`;
  return (
    <li className="rounded-xl border border-primary/50 p-2 pl-3.5">
      <form onSubmit={form.onSubmit} className="grid gap-1.5">
        <label htmlFor={inputId} className="text-[0.85rem] font-extrabold text-ink-soft">
          「{name}」を変更
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={inputId}
            name="name"
            value={form.value}
            onChange={(e) => form.setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onDone();
            }}
            autoComplete="off"
            // 変更を押したらすぐ書き直せるようにする
            autoFocus
            aria-invalid={form.error ? true : undefined}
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
        {form.error && (
          <p role="alert" className="text-[0.85rem] font-bold text-primary-ink">
            {form.error}
          </p>
        )}
      </form>
    </li>
  );
}
