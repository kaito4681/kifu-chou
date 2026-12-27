import { SpecialMoveType, type SpecialMove } from "tsshogi";
import type { ResultReason, Side, Winner } from "./types";

/** 終局の意味。outcome は終局の行の手番の側（次に指すはずだった側）から見た結果。 */
type Ending = { reason: ResultReason; outcome: "lose" | "win" | "draw" | "none" };

/** 終局の語は tsshogi が SpecialMoveType にしてくれるので、その意味だけをここで決める。 */
const ENDINGS: Partial<Readonly<Record<SpecialMoveType, Ending>>> = {
  [SpecialMoveType.RESIGN]: { reason: "resign", outcome: "lose" },
  [SpecialMoveType.TIMEOUT]: { reason: "timeout", outcome: "lose" },
  [SpecialMoveType.MATE]: { reason: "checkmate", outcome: "lose" },
  [SpecialMoveType.FOUL_LOSE]: { reason: "illegal", outcome: "lose" },
  [SpecialMoveType.FOUL_WIN]: { reason: "illegal", outcome: "win" },
  [SpecialMoveType.ENTERING_OF_KING]: { reason: "entering_king", outcome: "win" },
  [SpecialMoveType.REPETITION_DRAW]: { reason: "sennichite", outcome: "draw" },
  [SpecialMoveType.IMPASS]: { reason: "jishogi", outcome: "draw" },
  [SpecialMoveType.INTERRUPT]: { reason: "abort", outcome: "none" },
};

/**
 * tsshogi が知らない語（`anySpecialMove` になる）のうち意味の分かるもの。
 * 将棋ウォーズの接続切れの表記は未確認なので、ありそうな語をまとめて受け付ける。
 * 接続切れはどちらが切れたのか手番からは分からないので勝敗は推測しない。
 */
const ANY_ENDINGS: Readonly<Record<string, Ending>> = {
  接続切れ: { reason: "disconnect", outcome: "none" },
  切断: { reason: "disconnect", outcome: "none" },
  回線切れ: { reason: "disconnect", outcome: "none" },
  通信切れ: { reason: "disconnect", outcome: "none" },
};

function opponent(side: Side): Side {
  return side === "sente" ? "gote" : "sente";
}

/**
 * `まで90手で後手の勝ち` のような最終行から勝者を読む。
 * 勝ち負けが書かれていなければ undefined（情報なし）、中断なら null。
 */
export function winnerFromTrailer(trailer: string): Winner | undefined {
  const m = /^まで、?\d+手で(.*)$/.exec(trailer.trim());
  if (!m) return undefined;
  const body = m[1];
  const sideMatch = /(先手|後手|下手|上手)の(?:反則|入玉)?(勝ち|負け)/.exec(body);
  if (sideMatch) {
    const side: Side = sideMatch[1] === "先手" || sideMatch[1] === "下手" ? "sente" : "gote";
    return sideMatch[2] === "勝ち" ? side : opponent(side);
  }
  if (/千日手|持将棋|引き分け/.test(body)) return "draw";
  if (/中断/.test(body)) return null;
  return undefined;
}

/**
 * 終局の手・終局時の手番・最終行から結果を決める。
 *
 * - 知っている終局は、終局の行で次に指すはずだった側（toMove）から勝者を決める。
 * - 接続切れや知らない語では手番から推測しない（winner: null）。
 * - 最終行（`まで…の勝ち` など）に勝者が書かれていれば、そちらを優先する。
 *   棋譜を書いたアプリが勝敗を知っているので、語から推測するより確か。
 */
export function decideResult(
  terminal: SpecialMove | null,
  toMove: Side,
  trailer: string | null,
): { winner: Winner; reason: ResultReason } {
  const ending =
    terminal === null
      ? undefined
      : terminal.type === "any"
        ? ANY_ENDINGS[terminal.name]
        : ENDINGS[terminal.type];
  let winner: Winner = null;
  if (ending?.outcome === "lose") winner = opponent(toMove);
  else if (ending?.outcome === "win") winner = toMove;
  else if (ending?.outcome === "draw") winner = "draw";

  const fromTrailer = trailer === null ? undefined : winnerFromTrailer(trailer);
  return {
    winner: fromTrailer === undefined ? winner : fromTrailer,
    reason: ending?.reason ?? "unknown",
  };
}
