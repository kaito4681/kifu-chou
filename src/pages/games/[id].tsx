import { useState } from "react";
import { fetch } from "void/client";
import { BackLink } from "../../components/BackLink";
import { DeleteGame } from "../../components/game/DeleteGame";
import { GameReplay } from "../../components/game/GameReplay";
import { GameSummary } from "../../components/game/GameSummary";
import { SidePrompt, sideErrorMessage } from "../../components/games/SidePrompt";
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
  return (
    // スマホでは盤を一番上に出し、対局の情報と一覧へ戻るリンクは棋譜の下に回す
    // （ヘッダーのすぐ下から盤を置き、盤と再生の操作を 1 画面に収める）
    <div className="container-page flex flex-col pt-1 pb-8 md:pt-6">
      <BackLink className="max-md:order-3 max-md:mt-3" />
      <GameSummary game={game} className="max-md:order-2 max-md:mt-5 max-md:mb-0" />
      {/* 対局を移ったときに手数や反転を持ち越さないよう、id ごとに作り直す */}
      <GameReplay
        key={game.id}
        game={game}
        // どちらが自分かの問い合わせは、盤を押し下げないよう、右の列（スマホでは盤と再生の操作の下）の一番上に出す
        aside={
          askSide && (
            <SidePrompt
              // 別の対局に移ったときに、選んだ答えを持ち越さない（GameReplay の key と重ならないようにする）
              key={`side-${game.id}`}
              game={game}
              question={askSide}
              className=""
              framed
              onAnswer={answer}
            />
          )
        }
      />
      <DeleteGame key={`delete-${game.id}`} gameId={game.id} className="max-md:order-4" />
    </div>
  );
}
