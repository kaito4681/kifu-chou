/**
 * 解析結果をブラウザ（IndexedDB）に覚えておく。サーバーには送らない。
 * 対局 ID・エンジンの版・評価関数・1 局面の時間 が同じなら、同じ結果として使う。
 */
import type { PositionEval } from "./runner";

const DB_NAME = "kifu-analysis";
const DB_VERSION = 1;
const STORE = "analyses";

export type CacheKeyParts = {
  gameId: string;
  engineId: string;
  evalId: string;
  movetimeMs: number;
};

export type CachedAnalysis = CacheKeyParts & {
  /** 指し手のハッシュ（GameMeta.movesHash）。棋譜が違えば使わない */
  movesHash: string;
  /** 表示用のエンジンの名前 */
  engineLabel: string;
  /** evals[n] は n 手指したあとの局面。まだ読んでいなければ null */
  evals: (PositionEval | null)[];
  /** 全部の局面を読み終えたか */
  complete: boolean;
  /** 保存した日時（unix ミリ秒） */
  updatedAt: number;
};

/** IndexedDB のキー（keyPath の順に並べた配列） */
export const KEY_PATH = ["gameId", "engineId", "evalId", "movetimeMs"] as const;

export function cacheKey({ gameId, engineId, evalId, movetimeMs }: CacheKeyParts) {
  return [gameId, engineId, evalId, movetimeMs] as [string, string, string, number];
}

/** 覚えておいた結果が、この棋譜に使えるか（手数と指し手が同じか） */
export function isUsable(
  record: CachedAnalysis | undefined,
  { movesHash, positions }: { movesHash: string; positions: number },
): record is CachedAnalysis {
  return (
    record !== undefined &&
    record.movesHash === movesHash &&
    Array.isArray(record.evals) &&
    record.evals.length === positions
  );
}

/** 同じ対局の結果のうち、使えるものを新しい順に並べて最初のものを返す */
export function pickLatest(
  records: readonly CachedAnalysis[],
  game: { movesHash: string; positions: number; movetimeMs: number },
): CachedAnalysis | undefined {
  return records
    .filter((r) => r.movetimeMs === game.movetimeMs && isUsable(r, game))
    .sort((a, b) => Number(b.complete) - Number(a.complete) || b.updatedAt - a.updatedAt)[0];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: [...KEY_PATH] });
      store.createIndex("gameId", "gameId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB を開けませんでした"));
  }).catch((e: unknown) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB の読み書きに失敗しました"));
  });
}

/** 使えるなら IndexedDB を使う（プライベートブラウズなどで使えなければ何もしない） */
function available(): boolean {
  return typeof indexedDB !== "undefined";
}

export async function loadCached(key: CacheKeyParts): Promise<CachedAnalysis | undefined> {
  if (!available()) return undefined;
  const db = await openDb();
  const store = db.transaction(STORE, "readonly").objectStore(STORE);
  return (await request(store.get(cacheKey(key)))) as CachedAnalysis | undefined;
}

/** エンジンを読み込む前に見せる、この対局の一番新しい結果 */
export async function loadLatestForGame(game: {
  gameId: string;
  movesHash: string;
  positions: number;
  movetimeMs: number;
}): Promise<CachedAnalysis | undefined> {
  if (!available()) return undefined;
  const db = await openDb();
  const index = db.transaction(STORE, "readonly").objectStore(STORE).index("gameId");
  const records = (await request(index.getAll(game.gameId))) as CachedAnalysis[];
  return pickLatest(records, game);
}

export async function saveCached(record: CachedAnalysis): Promise<void> {
  if (!available()) return;
  const db = await openDb();
  const store = db.transaction(STORE, "readwrite").objectStore(STORE);
  await request(store.put(record));
}
