/**
 * 解析結果をブラウザ（IndexedDB）に覚えておく。サーバーには送らない。
 * 保存の形式・対局 ID・エンジンの版・評価関数 が同じなら、同じ結果として使う。
 */
import type { PositionEval } from "./runner";

const DB_NAME = "kifu-analysis";
const DB_VERSION = 3;
const STORE = "analyses";

/**
 * 保存の形式。悪手の決め方や保存する中身を変えたら上げる（古い形式の結果は使わず、読み直す）。
 * 1: 全体の解析だけ。2: 長く読んだ結果（deep）を足し、悪手を勝率で決めて確かめるようにした。
 * 3: 全体の解析を時間をのばして読み直すようにし、1 局面の時間をキーから外して局面ごとに持つ（evalMs）
 */
export const CACHE_FORMAT = 3;

export type CacheKeyParts = {
  gameId: string;
  engineId: string;
  evalId: string;
};

export type CachedAnalysis = CacheKeyParts & {
  /** 保存の形式（CACHE_FORMAT） */
  format: number;
  /** 指し手のハッシュ（GameMeta.movesHash）。棋譜が違えば使わない */
  movesHash: string;
  /** 表示用のエンジンの名前 */
  engineLabel: string;
  /** evals[n] は n 手指したあとの局面。まだ読んでいなければ null */
  evals: (PositionEval | null)[];
  /** evals をそれぞれ 1 局面何ミリ秒で読んだか（まだなら 0） */
  evalMs: number[];
  /** 長く読んだ結果（今の局面の解析・悪手の確かめ）。deep[n] は n 手指したあとの局面 */
  deep: (PositionEval | null)[];
  /** deep をそれぞれ何ミリ秒読んだか（ない古い結果は、どれも CURRENT_MOVETIME_MS 読んだものとして扱う） */
  deepMs?: number[];
  /** 選んだ時間まで全部の局面を読み直し、悪手も確かめ終えたか */
  complete: boolean;
  /** 保存した日時（unix ミリ秒） */
  updatedAt: number;
};

/** IndexedDB のキー（keyPath の順に並べた配列） */
export const KEY_PATH = ["format", "gameId", "engineId", "evalId"] as const;

export function cacheKey({ gameId, engineId, evalId }: CacheKeyParts) {
  return [CACHE_FORMAT, gameId, engineId, evalId] as [number, string, string, string];
}

/** 形式 2 の結果（1 局面の時間をキーに持つ）を形式 3 に直す。どの局面も、その時間で読んだものとする */
export function migrateV2(old: Record<string, unknown>): CachedAnalysis | null {
  const { movetimeMs, ...rest } = old;
  if (old.format !== 2 || typeof movetimeMs !== "number" || !Array.isArray(old.evals)) return null;
  const evals = old.evals as (PositionEval | null)[];
  return {
    ...(rest as Omit<CachedAnalysis, "format" | "evalMs">),
    format: CACHE_FORMAT,
    evalMs: evals.map((e) => (e ? movetimeMs : 0)),
    // 読み直す時間をのばしたので、続きを読めるよう「読み終えた」とはしない
    complete: false,
  };
}

/** 覚えておいた結果が、この棋譜に使えるか（手数と指し手が同じか） */
export function isUsable(
  record: CachedAnalysis | undefined,
  { movesHash, positions }: { movesHash: string; positions: number },
): record is CachedAnalysis {
  return (
    record !== undefined &&
    record.format === CACHE_FORMAT &&
    record.movesHash === movesHash &&
    Array.isArray(record.evals) &&
    record.evals.length === positions &&
    Array.isArray(record.evalMs) &&
    record.evalMs.length === positions &&
    Array.isArray(record.deep) &&
    record.deep.length === positions
  );
}

/**
 * 同じ対局の結果のうち、見せるものを選ぶ（エンジンの版が違うなどで複数あれば、読み終えたもの、新しいものの順）
 */
export function pickLatest(
  records: readonly CachedAnalysis[],
  game: { movesHash: string; positions: number },
): CachedAnalysis | undefined {
  return records
    .filter((r) => isUsable(r, game))
    .sort((a, b) => Number(b.complete) - Number(a.complete) || b.updatedAt - a.updatedAt)[0];
}

/** IndexedDB を開くのを待つ長さ。保存は無くても解析はできるので、長く待たない */
const OPEN_TIMEOUT_MS = 3000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const create = () => {
        const store = db.createObjectStore(STORE, { keyPath: [...KEY_PATH] });
        store.createIndex("gameId", "gameId");
        return store;
      };
      if (!db.objectStoreNames.contains(STORE)) {
        create();
        return;
      }
      const old = req.transaction!.objectStore(STORE);
      if (event.oldVersion !== 2) {
        // キーの形が違う古い結果は捨てて作り直す
        db.deleteObjectStore(STORE);
        create();
        return;
      }
      // 版 2 の結果は、形式 3 に直して残す
      const all = old.getAll();
      all.onsuccess = () => {
        db.deleteObjectStore(STORE);
        const store = create();
        for (const r of all.result as Record<string, unknown>[]) {
          const migrated = migrateV2(r);
          if (migrated) store.put(migrated);
        }
      };
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別のタブで新しい版が開かれたら閉じて、そちらの作り直しを止めない
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("IndexedDB を開けませんでした"));
    // 古い版を開いたままのタブがあると作り直しが待たされる。待たずに保存なしで進める
    req.onblocked = () => reject(new Error("IndexedDB を別のタブが使っています"));
    setTimeout(() => reject(new Error("IndexedDB が応答しません")), OPEN_TIMEOUT_MS);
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
