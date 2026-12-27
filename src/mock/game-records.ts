/**
 * 対局の仮のデータ。データベースができたら、ここを D1 の `game` テーブルを読む処理に置き換える。
 * 返す値の形は `game` テーブルの行（docs/database.md）に合わせてある。
 */
import type { MySide } from "../games/types";
import type { GameMeta } from "../shogi/types";
import { MOCK_KIF_GOTE_TIMEOUT, MOCK_KIF_OTHER_ABORT, MOCK_KIF_SENTE_WIN } from "./kifs";

/** `game` テーブルの 1 行。 */
export type GameRow = GameMeta & {
  id: string;
  userId: string;
  mySide: MySide;
  mySideManual: boolean;
  createdAt: number;
  /** KIF の原本 */
  kif: string;
};

type MockGame = Omit<GameRow, "userId">;

/** meta は KIF から読んだ値（kifs.test.ts で一致を確かめている）。 */
export const MOCK_GAMES: readonly MockGame[] = [
  {
    id: "x3Fq9LmA2cWd",
    parserVersion: 1,
    source: "shogiwars",
    startedAt: 1797768843000,
    endedAt: 1797769184000,
    timeControl: "10m",
    handicap: "平手",
    senteName: "aozora_kifu",
    senteRank: "1級",
    goteName: "hiyoko_meijin",
    goteRank: "2級",
    winner: "sente",
    resultReason: "resign",
    moveCount: 51,
    movesHash: "6cc0cc63f297c60cabc837c0606e7a05e3dac78eb0b1874c655a956d36e7b3d4",
    mySide: "sente",
    mySideManual: false,
    createdAt: 1797769300000,
    kif: MOCK_KIF_SENTE_WIN,
  },
  {
    id: "Kp7Wd2RtYb4N",
    parserVersion: 1,
    source: "shogiwars",
    startedAt: 1797950412000,
    endedAt: 1797950585000,
    timeControl: "10s",
    handicap: "平手",
    senteName: "koneko_shihan",
    senteRank: "初段",
    goteName: "aozora_kifu",
    goteRank: "1級",
    winner: "sente",
    resultReason: "timeout",
    moveCount: 29,
    movesHash: "4c62a5134685c67c52d271b2a04d4aa28f630adbffd0396df41bf49d1fe8278f",
    mySide: "gote",
    mySideManual: false,
    createdAt: 1797950700000,
    kif: MOCK_KIF_GOTE_TIMEOUT,
  },
  {
    id: "m8Zs4NvH6eQj",
    parserVersion: 1,
    source: "other",
    startedAt: 1798088520000,
    endedAt: null,
    timeControl: "other",
    handicap: "平手",
    senteName: "テスト太郎",
    senteRank: null,
    goteName: "テスト花子",
    goteRank: null,
    winner: null,
    resultReason: "abort",
    moveCount: 17,
    movesHash: "efe4b063c7fb8e7449b1c62f2505b4f81bd8060b0b3cb818c26b0b3e0ba09bb6",
    mySide: null,
    mySideManual: false,
    createdAt: 1798089000000,
    kif: MOCK_KIF_OTHER_ABORT,
  },
];

/**
 * 自分の対局を 1 局読む。なければ null。
 * 仮のデータはどのユーザーにも同じ対局を見せる（本物は userId と id の両方で絞る）。
 */
export async function findGame(userId: string, id: string): Promise<GameRow | null> {
  const game = MOCK_GAMES.find((g) => g.id === id);
  return game ? { ...game, userId } : null;
}
