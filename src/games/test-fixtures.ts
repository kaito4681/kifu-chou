/**
 * 対局の一覧のテスト用の架空のデータ（機械で作ったもの。実在の対局ではない）。
 * リポジトリは公開なので、本物の対局の棋譜は置かない。テストからだけ読み込む。
 */
import type { GameSummary, MySide } from "./types";
import type { ResultReason, Side, TimeControlKind, Winner } from "../shogi/types";

/** makeSyntheticGames の対局で、自分として使う名前 */
export const SYNTHETIC_MY_NAMES: readonly string[] = ["ひよこ名人", "hiyoko_meijin"];

const OPPONENTS: readonly { name: string; rank: string }[] = [
  { name: "こねこ師範", rank: "初段" },
  { name: "sorairo_gin", rank: "1級" },
  { name: "あおぞら金将", rank: "2級" },
  { name: "kurikinton_99", rank: "二段" },
  { name: "もみじ飛車", rank: "3級" },
  { name: "tsukimi_dango", rank: "初段" },
  { name: "かえるの王様", rank: "4級" },
  { name: "nagare_boshi_kishi_no_nagai_namae", rank: "1級" },
];

/** 0 以上 1 未満を返す、決まった順の乱数（毎回同じ作りものの対局にするため） */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)];
}

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

/** 作りものの対局の最新の対局の時刻（2026/12/27 22:40 日本時間）。今日の日付によらず同じ一覧にする */
const LATEST = Date.UTC(2026, 11, 27, 13, 40);

const TIME_CONTROL_MINUTES: Readonly<Record<TimeControlKind, number>> = {
  "10m": 18,
  "3m": 6,
  "10s": 12,
  other: 40,
};

function fakeHash(rand: () => number): string {
  return Array.from({ length: 64 }, () => Math.floor(rand() * 16).toString(16)).join("");
}

/** 決まった順に count 局の対局の情報を作る（KIF はない）。未回答の対局と他人の対局も混ぜる。 */
export function makeSyntheticGames(count: number, seed = 20_261_227): GameSummary[] {
  const rand = seeded(seed);
  const games: GameSummary[] = [];
  let startedAt = LATEST;
  for (let i = 0; i < count; i++) {
    const timeControl = pick<TimeControlKind>(rand, [
      "10m",
      "10m",
      "3m",
      "3m",
      "3m",
      "10s",
      "other",
    ]);
    const opp = pick(rand, OPPONENTS);
    const me: Side = rand() < 0.5 ? "sente" : "gote";
    const roll = rand();
    const winner: Winner =
      roll < 0.5
        ? me
        : roll < 0.9
          ? me === "sente"
            ? "gote"
            : "sente"
          : roll < 0.95
            ? "draw"
            : null;
    const resultReason: ResultReason =
      winner === "draw"
        ? "sennichite"
        : winner === null
          ? "disconnect"
          : pick<ResultReason>(rand, ["resign", "resign", "resign", "timeout", "checkmate"]);
    // 自分の側が決まっていない対局と、他人の対局もいくつか混ぜる
    const mySide: MySide = i === 1 || i === 17 ? null : i === 9 ? "none" : me;
    // 未回答の対局は、登録していない名前（サブアカウントなど）で指したもの
    const myName =
      mySide === null
        ? "hiyoko_sub"
        : timeControl === "other"
          ? SYNTHETIC_MY_NAMES[0]
          : SYNTHETIC_MY_NAMES[1];
    const names =
      mySide === "none"
        ? { senteName: opp.name, goteName: pick(rand, OPPONENTS).name }
        : me === "sente"
          ? { senteName: myName, goteName: opp.name }
          : { senteName: opp.name, goteName: myName };
    const moveCount = 40 + Math.floor(rand() * 110);
    games.push({
      id: `game-${String(i + 1).padStart(3, "0")}`,
      source: timeControl === "other" ? "other" : "shogiwars",
      startedAt,
      endedAt: startedAt + TIME_CONTROL_MINUTES[timeControl] * MINUTE,
      timeControl,
      // 乱数の並びを変えないよう、ルールは番号で決める（スプリントと詰めバトをいくつか混ぜる）
      rule: i % 11 === 4 ? "sprint" : i % 13 === 6 ? "tsume" : "normal",
      handicap: "平手",
      ...names,
      senteRank: me === "sente" ? "1級" : opp.rank,
      goteRank: me === "gote" ? "1級" : opp.rank,
      winner,
      resultReason,
      moveCount,
      movesHash: fakeHash(rand),
      mySide,
      mySideManual: mySide === "none",
    });
    // 次の（ひとつ前の）対局は 20 分〜1 日半ほど前
    startedAt -= Math.floor(20 * MINUTE + rand() * 36 * HOUR);
  }
  return games;
}
