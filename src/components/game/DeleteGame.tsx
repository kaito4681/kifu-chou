import { useRouter } from "@void/react";
import { useState } from "react";
import { fetch } from "void/client";
import { apiErrorMessage } from "../../api/error-message";
import { button } from "../ui";

const DELETE_ERROR_TEXT: Readonly<Record<string, string>> = {
  not_found: "対局が見つかりません。もう削除されている可能性があります。",
};

/**
 * 対局を消すボタン。押し間違えないよう、ページの中で「削除しますか？」と確かめてから消す。
 * 消したら一覧へ戻る。
 */
export function DeleteGame({ gameId, className = "" }: { gameId: string; className?: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setDeleting(true);
    setError(null);
    try {
      await fetch("/api/games/[id]", { method: "DELETE", params: { id: gameId } });
    } catch (e) {
      setError(apiErrorMessage(e, DELETE_ERROR_TEXT, "削除できませんでした。"));
      setDeleting(false);
      setConfirming(false);
      return;
    }
    await router.visit("/", { replace: true });
  };

  return (
    <div className={`mt-8 border-t border-line pt-4 ${className}`}>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="削除の確認">
          <span className="text-[0.9rem] font-bold">この対局を削除しますか？元に戻せません。</span>
          <button
            type="button"
            className={button("primary", "sm")}
            disabled={deleting}
            onClick={() => void remove()}
          >
            {deleting ? "削除しています…" : "削除する"}
          </button>
          <button
            type="button"
            className={button("secondary", "sm")}
            disabled={deleting}
            onClick={() => setConfirming(false)}
          >
            やめる
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={button("secondary", "sm")}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          この対局を削除
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[0.85rem] font-bold text-primary-ink">
          {error}
        </p>
      )}
    </div>
  );
}
