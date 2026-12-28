import { useState, type FormEvent } from "react";
import { fetch } from "void/client";
import { apiErrorMessage } from "../../api/error-message";
import { formatJstDateTime } from "../../games/labels";
import { MAX_API_TOKENS, MAX_TOKEN_NAME_LENGTH } from "../../tokens/name";
import { API_SCOPES, type ApiScope } from "../../tokens/scopes";
import type { ApiTokenSummary } from "../../tokens/store";
import { button, field } from "../ui";

/** 権限の画面での名前 */
export const SCOPE_LABELS: Readonly<Record<ApiScope, { label: string; detail: string }>> = {
  "games:write": { label: "棋譜を送る", detail: "iPhone のショートカットなどから棋譜を保存する" },
  analysis: { label: "解析ツール", detail: "手元の解析ツールが対局を読み、解析の結果を書く" },
};

/** トークンの API（/api/tokens）のエラーの文言 */
const TOKEN_ERROR_TEXT: Readonly<Record<string, string>> = {
  name_empty: "名前を入力してください",
  name_too_long: `名前は${MAX_TOKEN_NAME_LENGTH}文字までです`,
  token_limit: `トークンは${MAX_API_TOKENS}個まで作れます。使っていないものを取り消してください`,
  not_found: "トークンが見つかりません。ページを読み込み直してください",
};

const primaryButton = `${button("primary", "sm")} shrink-0`;
const ghostButton = `${button("secondary", "sm")} shrink-0`;
const errorText = "text-[0.85rem] font-bold text-primary-ink";

export type CreatedToken = { token: string; apiToken: ApiTokenSummary };

/** トークンの一覧。最初は loader から受け取り、作る・取り消すの API の結果で書き換える */
function useTokens(initial: ApiTokenSummary[]) {
  const [state, setState] = useState({ source: initial, tokens: initial });
  let tokens = state.tokens;
  if (state.source !== initial) {
    tokens = initial;
    setState({ source: initial, tokens });
  }
  return {
    tokens,
    added: (token: ApiTokenSummary) => setState((s) => ({ ...s, tokens: [...s.tokens, token] })),
    deleted: (id: string) =>
      setState((s) => ({ ...s, tokens: s.tokens.filter((row) => row.id !== id) })),
  };
}

/**
 * API トークンの一覧・作成・取り消し。トークンそのものは作った直後に 1 回だけ見せる。
 * onCreated はショートカットの手順にトークンを入れるのに使う。
 */
export function ApiTokens({
  initial,
  defaultName = "",
  onCreated,
}: {
  initial: ApiTokenSummary[];
  defaultName?: string;
  onCreated?: (created: CreatedToken | null) => void;
}) {
  const tokens = useTokens(initial);
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const show = (next: CreatedToken | null) => {
    setCreated(next);
    onCreated?.(next);
  };

  return (
    <div>
      {tokens.tokens.length === 0 ? (
        <p className="mt-4 rounded-xl bg-tint px-4 py-3 text-[0.9rem] text-ink-soft">
          まだトークンがありません。
        </p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {tokens.tokens.map((t) => (
            <TokenRow
              key={t.id}
              token={t}
              onDeleted={() => {
                tokens.deleted(t.id);
                if (created?.apiToken.id === t.id) show(null);
              }}
            />
          ))}
        </ul>
      )}

      {created && <NewToken created={created} onClose={() => show(null)} />}

      {tokens.tokens.length < MAX_API_TOKENS ? (
        <CreateTokenForm
          defaultName={defaultName}
          onCreated={(next) => {
            tokens.added(next.apiToken);
            show(next);
          }}
        />
      ) : (
        <p className="mt-5 border-t border-line pt-4 text-[0.9rem] text-ink-soft">
          トークンは{MAX_API_TOKENS}
          個まで作れます。新しく作るには、使っていないものを取り消してください。
        </p>
      )}
    </div>
  );
}

function TokenRow({ token, onDeleted }: { token: ApiTokenSummary; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setDeleting(true);
    try {
      await fetch("/api/tokens/[id]", { method: "DELETE", params: { id: token.id } });
      onDeleted();
    } catch (e) {
      setError(apiErrorMessage(e, TOKEN_ERROR_TEXT, "取り消せませんでした"));
      setDeleting(false);
      setConfirming(false);
    }
  };

  return (
    <li className="rounded-xl border border-line py-2 pr-2 pl-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-extrabold break-all">{token.name}</p>
          <p className="mt-0.5 flex flex-wrap gap-1.5">
            {token.scopes.map((scope) => (
              <span
                key={scope}
                className="rounded-full bg-tint px-2.5 py-0.5 text-[0.78rem] font-bold text-ink-soft"
              >
                {SCOPE_LABELS[scope].label}
              </span>
            ))}
          </p>
          <p className="mt-1 text-[0.8rem] text-ink-soft">
            作成 {formatJstDateTime(token.createdAt)}・
            {token.lastUsedAt === null
              ? "まだ使っていません"
              : `最後に使った日時 ${formatJstDateTime(token.lastUsedAt)}`}
          </p>
        </div>
        {confirming ? (
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="取り消しの確認"
          >
            <span className="text-[0.85rem] font-bold">取り消しますか？</span>
            <button
              type="button"
              className={primaryButton}
              disabled={deleting}
              onClick={() => void remove()}
            >
              取り消す
            </button>
            <button
              type="button"
              className={ghostButton}
              disabled={deleting}
              onClick={() => setConfirming(false)}
            >
              やめる
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={ghostButton}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            取り消す
          </button>
        )}
      </div>
      {confirming && (
        <p className="mt-1 text-[0.8rem] text-ink-soft">
          取り消すと、このトークンを入れたショートカットやツールはすぐに使えなくなります。
        </p>
      )}
      {error && (
        <p role="alert" className={`mt-1 ${errorText}`}>
          {error}
        </p>
      )}
    </li>
  );
}

function CreateTokenForm({
  defaultName,
  onCreated,
}: {
  defaultName: string;
  onCreated: (created: CreatedToken) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [scopes, setScopes] = useState<ApiScope[]>(["games:write"]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (scopes.length === 0) {
      setError("使い道を 1 つ以上選んでください");
      return;
    }
    setPending(true);
    setError(null);
    try {
      onCreated(await fetch("/api/tokens", { method: "POST", body: { name, scopes } }));
      setName(defaultName);
    } catch (err) {
      setError(apiErrorMessage(err, TOKEN_ERROR_TEXT, "作れませんでした"));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="mt-5 border-t border-line pt-4">
      <label htmlFor="new-token-name" className="text-[0.9rem] font-extrabold">
        トークンを作る
      </label>
      <input
        id="new-token-name"
        name="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
        placeholder="例: iPhone のショートカット"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "new-token-error" : undefined}
        className={`${field} mt-1.5 w-full`}
      />
      <fieldset className="mt-3">
        <legend className="text-[0.85rem] font-extrabold text-ink-soft">使い道</legend>
        <div className="mt-1 grid gap-1">
          {API_SCOPES.map((scope) => (
            <label key={scope} className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1">
              <input
                type="checkbox"
                className="mt-1 size-4.5 accent-primary"
                checked={scopes.includes(scope)}
                onChange={(e) =>
                  setScopes((now) =>
                    e.target.checked ? [...now, scope] : now.filter((s) => s !== scope),
                  )
                }
              />
              <span>
                <span className="font-bold">{SCOPE_LABELS[scope].label}</span>
                <span className="block text-[0.82rem] text-ink-soft">
                  {SCOPE_LABELS[scope].detail}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" className={`${primaryButton} mt-2`} disabled={pending}>
        作る
      </button>
      {error && (
        <p id="new-token-error" role="alert" className={`mt-1.5 ${errorText}`}>
          {error}
        </p>
      )}
    </form>
  );
}

/** 作ったばかりのトークン。この画面を離れると二度と見られない */
function NewToken({ created, onClose }: { created: CreatedToken; onClose: () => void }) {
  return (
    <div className="mt-4 rounded-xl border-[1.5px] border-win bg-win-soft/50 p-3.5" role="status">
      <p className="font-extrabold">「{created.apiToken.name}」のトークンを作りました</p>
      <p className="mt-1 text-[0.85rem] text-ink-soft">
        このトークンは今しか表示されません。コピーして、ショートカットなどに貼り付けてください。人には見せないでください。
      </p>
      <CopyField value={created.token} label="トークン" />
      <button type="button" className={`${ghostButton} mt-2`} onClick={onClose}>
        閉じる
      </button>
    </div>
  );
}

/** 値と、コピーのボタン */
export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <input
          readOnly
          value={value}
          aria-label={label}
          onFocus={(e) => e.target.select()}
          className={`${field} w-full font-mono text-[0.85rem]`}
        />
        <button type="button" className={primaryButton} onClick={() => void copy()}>
          {copied === "yes" ? "コピーしました" : "コピー"}
        </button>
      </div>
      {copied === "failed" && (
        <p role="alert" className={`mt-1 ${errorText}`}>
          コピーできませんでした。欄を長押しして選んでください
        </p>
      )}
    </div>
  );
}
