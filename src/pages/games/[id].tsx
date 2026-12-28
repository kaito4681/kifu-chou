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
              detail: {
                ...s.detail,
                game: { ...s.detail.game, mySide: input.answer },
                askSide: null,
              },
            }
          : s,
      );
    }
    return null;
  };
  return { ...detail, answer };
}

export default function GameDetailPage(props: Props) {
  const { game, askSide, analysis, answer } = useDetail(props);
  return (
    <div className="container-page pt-4 pb-8 md:pt-6">
      <BackLink />
      <GameSummary game={game} />
      {askSide && (
        <SidePrompt
          // 別の対局に移ったときに、選んだ答えを持ち越さない（GameReplay の key と重ならないようにする）
          key={`side-${game.id}`}
          game={game}
          question={askSide}
          className="mb-4 md:mb-6"
          framed
          onAnswer={answer}
        />
      )}
      {/* 対局を移ったときに手数や反転を持ち越さないよう、id ごとに作り直す */}
      <GameReplay key={game.id} game={game} analysis={analysis} />
      <DeleteGame key={`delete-${game.id}`} gameId={game.id} />
    </div>
  );
}
