/**
 * 仮の対局データと保存先（データベースができるまでの代わり）。
 *
 * 名前や対局はすべて作りものの値。リポジトリは公開なので、本物の棋譜は置かない。
 * 保存したものはサーバーのメモリにだけ残り、開発サーバーを止めると消える。
 * 利用者で分けず、ログインしている全員が同じデータを見る。
 */
import { decodeCursor, encodeCursor, matchesFilter, newestFirst } from "../games/filters";
import { myOutcome } from "../games/outcome";
import type { GameStats, GameStore, GameSummary, MySide } from "../games/types";
import type { ResultReason, Side, TimeControlKind, Winner } from "../shogi/types";

/** 登録してある自分の名前（仮）。src/shogi/test-fixtures.ts の棋譜の先手と同じ名前にしてある */
export const MOCK_MY_NAMES: readonly string[] = ["ひよこ名人", "hiyoko_meijin"];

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

/** 0 以上 1 未満を返す、決まった順の乱数（毎回同じ仮データにするため） */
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

/** 仮データの最新の対局の時刻（2026/12/27 22:40 日本時間）。今日の日付によらず同じ一覧にする */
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

/** 決まった順に count 局の仮データを作る。 */
export function makeMockGames(count: number, seed = 20_261_227): GameSummary[] {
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
          ? MOCK_MY_NAMES[0]
          : MOCK_MY_NAMES[1];
    const names =
      mySide === "none"
        ? { senteName: opp.name, goteName: pick(rand, OPPONENTS).name }
        : me === "sente"
          ? { senteName: myName, goteName: opp.name }
          : { senteName: opp.name, goteName: myName };
    const moveCount = 40 + Math.floor(rand() * 110);
    games.push({
      id: `mock-${String(i + 1).padStart(3, "0")}`,
      source: timeControl === "other" ? "other" : "shogiwars",
      startedAt,
      endedAt: startedAt + TIME_CONTROL_MINUTES[timeControl] * MINUTE,
      timeControl,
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

function emptyStats(): GameStats {
  return { total: 0, win: 0, loss: 0, draw: 0 };
}

/** メモリに置く仮の保存先。 */
export function createMockStore(initial: GameSummary[], myNames: readonly string[]): GameStore {
  const games = [...initial];
  const kifs = new Map<string, string>();
  const names = [...myNames];

  return {
    async list(_userId, filter, { cursor, limit }) {
      const after = decodeCursor(cursor);
      const matched = games.filter((g) => matchesFilter(g, filter)).sort(newestFirst);
      const stats = emptyStats();
      for (const g of matched) {
        stats.total++;
        const outcome = myOutcome(g);
        if (outcome === "win" || outcome === "loss" || outcome === "draw") stats[outcome]++;
      }
      const rest = after ? matched.filter((g) => newestFirst(g, after) > 0) : matched;
      const page = rest.slice(0, limit);
      const last = page.at(-1);
      return {
        games: page,
        nextCursor: rest.length > limit && last ? encodeCursor(last) : null,
        stats,
      };
    },
    async get(_userId, gameId) {
      return games.find((g) => g.id === gameId) ?? null;
    },
    async findDuplicate(_userId, startedAt, movesHash) {
      return games.find((g) => g.startedAt === startedAt && g.movesHash === movesHash) ?? null;
    },
    async insert(_userId, game, kif) {
      const saved = { ...game, id: crypto.randomUUID() };
      games.push(saved);
      kifs.set(saved.id, kif);
      return saved;
    },
    async setMySide(_userId, gameId, mySide, manual) {
      const game = games.find((g) => g.id === gameId);
      if (game) Object.assign(game, { mySide, mySideManual: manual });
    },
    async myNames() {
      return [...names];
    },
    async addMyName(_userId, name) {
      if (!names.includes(name)) names.push(name);
    },
  };
}

/** 開発サーバーで使う仮の保存先。保存した対局はプロセスが動いている間だけ残る */
export const mockStore: GameStore = createMockStore(makeMockGames(46), MOCK_MY_NAMES);

/** 対局が 1 局もない利用者の画面を見るための、空の保存先 */
export const emptyMockStore: GameStore = createMockStore([], MOCK_MY_NAMES);
