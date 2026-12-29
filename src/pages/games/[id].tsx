import { useEffect, useRef, useState } from "react";
import { fetch } from "void/client";
import { BackLink } from "../../components/BackLink";
import { DeleteGame } from "../../components/game/DeleteGame";
import { GameReplay } from "../../components/game/GameReplay";
import { GameSummary } from "../../components/game/GameSummary";
import { SidePrompt, sideErrorMessage } from "../../components/games/SidePrompt";
import { flatOnMobile } from "../../components/ui";
import type { SideAnswer } from "../../games/types";
import type { Props } from "./[id].server";

/**
 * 対局の詳細。最初は loader から受け取り、どちらが自分かに答えたら GET /api/games/[id] で読み直す
 * （名前を保存すると、自分の側が答えと違う決まり方をすることもあるので、サーバーの値を使う）。
 */
function useDetail(props: Props) {
  const [state, setState] = useState({ source: props, detail: props });
  let { detail } = state;
  if (state.source !== props) {
    detail = props;
    setState({ source: props, detail });
  }
  const answer = async (input: { answer: SideAnswer; remember: boolean }) => {
    const params = { id: detail.game.id };
    try {
      await fetch("/api/games/[id]/side", { method: "PUT", params, body: input });
    } catch (e) {
      return sideErrorMessage(e);
    }
    try {
      const next = await fetch("/api/games/[id]", { params });
      setState((s) => (s.source === props ? { ...s, detail: next } : s));
    } catch {
      // 答えは保存できたので、読み直せなくても答えたとおりに見せて、問い合わせを閉じる
      setState((s) =>
        s.source === props
          ? {
              ...s,
              detail: { game: { ...s.detail.game, mySide: input.answer }, askSide: null },
            }
          : s,
      );
    }
    return null;
  };
  return { ...detail, answer };
}

export default function GameDetailPage(props: Props) {
  const { game, askSide, answer } = useDetail(props);
  const rootRef = useRef<HTMLDivElement>(null);
  // スマホ（縦向き）では、開いたときにヘッダーの分だけスクロールして、盤から下の操作までを 1 画面に出す
  // （ヘッダーはスクロールで上に戻ると見え、メニューは右上に固定したボタンから開ける）
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.scrollY !== 0) return;
    if (!window.matchMedia("(width < 45rem) and (height >= 30rem)").matches) return;
    window.scrollTo({ top: root.getBoundingClientRect().top });
  }, [game.id]);
  return (
    // スマホ（縦向き）では、盤・形勢・棋譜や解析の欄・再生の操作を 1 画面の高さに収める。
    // 対局の情報・一覧へ戻るリンク・削除は、下の欄の「情報」に回す（広い画面では盤の上と下に出す）
    <div
      ref={rootRef}
      data-one-screen
      className="container-page flex flex-col pt-1 pb-8 max-md:pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] md:pt-6 phone:h-dvh phone:pt-[calc(0.25rem+env(safe-area-inset-top,0px))] phone:[--gutter:0.625rem]"
    >
      <BackLink className="max-md:hidden" />
      <GameSummary game={game} className="max-md:hidden" />
      {/* スマホでは上の見出しを隠し、対局の情報は「情報」の欄に回すので、読み上げ用の見出しを置く */}
      <h1 className="sr-only md:hidden">
        {game.senteName} 対 {game.goteName}
      </h1>
      {/* 対局を移ったときに手数や反転を持ち越さないよう、id ごとに作り直す */}
      <GameReplay
        key={game.id}
        game={game}
        // どちらが自分かの問い合わせは、盤を押し下げないよう、右の列（スマホでは下の欄）の一番上に出す
        aside={
          askSide && (
            <SidePrompt
              // 別の対局に移ったときに、選んだ答えを持ち越さない（GameReplay の key と重ならないようにする）
              key={`side-${game.id}`}
              game={game}
              question={askSide}
              className={flatOnMobile}
              framed
              onAnswer={answer}
            />
          )
        }
        // スマホでは盤の上と下に置く場所がないので、同じものを「情報」の欄にも作る
        // （画面の幅でどちらか一方だけを CSS で出す。読み上げにも出るのは見えている方だけ）
        info={{
          summary: (
            <GameSummary
              game={game}
              heading="h2"
              className={`${flatOnMobile} max-md:my-0 max-md:px-0`}
            />
          ),
          footer: (
            <>
              <DeleteGame
                key={`delete-mobile-${game.id}`}
                gameId={game.id}
                className="max-md:mt-2"
              />
              <BackLink className="mt-1" />
            </>
          ),
        }}
      />
      <DeleteGame key={`delete-${game.id}`} gameId={game.id} className="max-md:hidden" />
    </div>
  );
}
