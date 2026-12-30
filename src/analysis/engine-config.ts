/**
 * どのエンジンの版を、どの設定で動かすか（docs/analysis.md の「スレッド版」）。
 * ブラウザの値（crossOriginIsolated・CPU の数・メモリーの量）だけから決めるので、テストでは値を渡して確かめる。
 */
import type { EngineBuild, EngineManifest } from "./manifest";

/** 1 つのエンジンで使うスレッドの数の上限 */
export const MAX_THREADS = 4;
/**
 * 並べて動かすエンジンの数の上限。エンジンごとに評価関数と置換表を持つので、メモリーを考えてこれ以上は動かさない
 */
export const MAX_ENGINES = 8;
/** 1 つ目のエンジン（今の局面を読む）のスレッドの数。見ている局面を深く読めるよう、ほかより多くする */
export const PRIMARY_THREADS = 2;

/** ブラウザから読む値 */
export type BrowserInfo = {
  /** SharedArrayBuffer が使えるページか（COOP・COEP が付いているか） */
  crossOriginIsolated: boolean;
  /** navigator.hardwareConcurrency（論理 CPU の数）。わからなければ undefined */
  hardwareConcurrency?: number;
  /** navigator.deviceMemory（GB。Chrome 系だけ。Safari・Firefox では undefined） */
  deviceMemory?: number;
};

export type BuildChoice = {
  build: EngineBuild;
  /**
   * 並べて動かすエンジンごとの Threads（長さがエンジンの数。それぞれ別の局面を読む）。
   * 1 つ目は今の局面を読むエンジン
   */
  threads: number[];
};

/** ページの描画のために CPU を 1 つ残した、解析に使える CPU の数（わからなければ 1） */
function cpuBudget(hardwareConcurrency: number | undefined): number {
  if (!hardwareConcurrency || hardwareConcurrency < 2) return 1;
  return hardwareConcurrency - 1;
}

/**
 * エンジン 1 つが使うメモリー（MB）。置換表 16MB で、Chromium で OS から見た実際の量を測ると、
 * スレッド版で約 180MB、1 スレッド版で約 150MB だった（4 つ並べて増えた量から）。多い方に合わせる
 */
export const ENGINE_MEMORY_MB = 180;
/** 端末のメモリーの量がわかるときに、エンジンに使ってよい割合 */
export const MEMORY_BUDGET_RATIO = 1 / 4;
/**
 * 端末のメモリーの量がわからないとき（Safari・Firefox。iPhone を含む）に、エンジンに使ってよいメモリー（MB）。
 * iPhone の Safari は使いすぎるとタブごと落とすので、少なめにしておく
 */
export const UNKNOWN_MEMORY_BUDGET_MB = 600;

/** エンジンに使ってよいメモリー（MB）。deviceMemory は GB（Chrome 系だけ） */
export function memoryBudgetMb(deviceMemory: number | undefined): number {
  if (deviceMemory === undefined || !Number.isFinite(deviceMemory) || deviceMemory <= 0)
    return UNKNOWN_MEMORY_BUDGET_MB;
  return deviceMemory * 1024 * MEMORY_BUDGET_RATIO;
}

/**
 * メモリーの予算から決める、並べて動かすエンジンの数の上限（予算 ÷ エンジン 1 つのメモリー）。
 * 今の局面を読むエンジンは必ず動かすので 1 より少なくはしない。MAX_ENGINES より多くもしない
 */
export function engineCap(deviceMemory: number | undefined): number {
  const fit = Math.floor(memoryBudgetMb(deviceMemory) / ENGINE_MEMORY_MB);
  return Math.max(1, Math.min(fit, MAX_ENGINES));
}

/**
 * スレッド版の並べ方。CPU を 1 つ残した残りを、端末が許す限り多くのエンジンに分ける（局面を並べて読むほど早く終わる）。
 * 1 つ目（今の局面を読む）は PRIMARY_THREADS スレッドにして見ている局面を深く読み、残りは 1 スレッドずつにする
 * （スレッド版は 1 スレッドでも stop が効く）。CPU が 1 つ（またはわからない）なら null（スレッド版を使わない）
 */
export function threadedPlan(
  browser: Pick<BrowserInfo, "hardwareConcurrency" | "deviceMemory">,
  maxThreads: number,
): number[] | null {
  const hc = browser.hardwareConcurrency;
  if (!hc || hc < 2) return null;
  const primary = Math.min(PRIMARY_THREADS, maxThreads, MAX_THREADS);
  const budget = Math.max(primary, cpuBudget(hc));
  const helpers = Math.max(0, Math.min(budget - primary, engineCap(browser.deviceMemory) - 1));
  return [primary, ...Array.from({ length: helpers }, () => 1)];
}

/** 1 スレッド版を並べる数（CPU を 1 つ残し、メモリーの上限まで） */
export function singleEngines(browser: Pick<BrowserInfo, "hardwareConcurrency" | "deviceMemory">) {
  return Math.max(
    1,
    Math.min(cpuBudget(browser.hardwareConcurrency), engineCap(browser.deviceMemory)),
  );
}

/**
 * 動かす版を、試す順に並べる。スレッド版を使えるときはスレッド版を先にし、
 * 起動できなかったときのために 1 スレッド版を後ろに置く（古い Safari は Worker の中で Worker を作れない、など）
 */
export function chooseBuilds(manifest: EngineManifest, browser: BrowserInfo): BuildChoice[] {
  const single: BuildChoice = {
    build: manifest.builds.single,
    threads: Array.from({ length: singleEngines(browser) }, () => 1),
  };
  const threaded = manifest.builds.threaded;
  if (!threaded || !browser.crossOriginIsolated) return [single];
  const plan = threadedPlan(browser, threaded.maxThreads);
  if (!plan) return [single];
  return [{ build: threaded, threads: plan }, single];
}

/**
 * 置換表（USI_Hash）の大きさ（MB）。メモリーの量がわかれば合わせ、わからなければ 64MB にする。
 * スレッド版の wasm のメモリーの上限（tools/engine-wasm/compile.sh の 512MB）に収まる大きさにしておく
 */
export function hashMb(deviceMemory: number | undefined, engines = 1): number {
  const total = totalHashMb(deviceMemory);
  // 並べて動かすときは、合わせた大きさを分ける（1 つ 16MB より小さくはしない）
  return Math.max(16, Math.floor(total / Math.max(1, engines)));
}

function totalHashMb(deviceMemory: number | undefined): number {
  if (deviceMemory === undefined || !Number.isFinite(deviceMemory) || deviceMemory <= 0) return 64;
  if (deviceMemory <= 1) return 16;
  if (deviceMemory <= 2) return 32;
  if (deviceMemory <= 4) return 64;
  return 128;
}

/** エンジンに設定するオプション */
export function engineOptions({
  hashMb,
  threads,
}: {
  hashMb: number;
  threads: number;
}): Record<string, string> {
  return {
    USI_Hash: String(hashMb),
    Threads: String(threads),
    EvalDir: "/eval",
    BookFile: "no_book",
    // 探索の途中の読みも毎回出す（グラフと読み筋を早めに見せる）
    PvInterval: "0",
    // 時間で打ち切ったときも読み筋を最後まで出す
    ConsiderationMode: "true",
    // 1 手の時間は go movetime で決めるので、通信の遅れの分を引かない
    NetworkDelay: "0",
    NetworkDelay2: "0",
    MinimumThinkingTime: "1",
  };
}

/** 測って決めたエンジンの数を覚えておくキー（このブラウザだけ。CPU の数が変われば測り直す） */
const ENGINE_COUNT_KEY = "kifu-chou:engine-count";

/** 測って決めたエンジンの数（fit.ts）。cpus はそのときの hardwareConcurrency、planned は測る前に並べた数 */
export type SavedEngineCount = { cpus: number; planned: number; count: number };

/** 前に測って決めたエンジンの数。まだ測っていない・CPU の数が変わった・読めないときは null */
export function readEngineCount(): SavedEngineCount | null {
  try {
    const v = JSON.parse(
      localStorage.getItem(ENGINE_COUNT_KEY) ?? "null",
    ) as SavedEngineCount | null;
    if (!v || v.cpus !== navigator.hardwareConcurrency || v.count < 1) return null;
    // 前は上限まで並べて減らさなかった（上限で止まっていた）のに、今の上限の方が大きいなら、測り直して増やす
    if (v.count >= v.planned && v.planned < plannedEngines()) return null;
    return v;
  } catch {
    // 読めなければ測り直す
  }
  return null;
}

/**
 * 上限が上がって測り直そうとしたのに、その回の数を覚えられなかったとき（一部のエンジンが起動できなかった・
 * 測るのに失敗した）に呼ぶ。前に覚えていた数はそのまま使い、測り直したことだけを書き戻して、
 * 開くたびに測り直さないようにする（planned を今の予定の数にすると、上限で止まっていたことにならない）
 */
export function keepEngineCount(planned: number): void {
  try {
    const v = JSON.parse(
      localStorage.getItem(ENGINE_COUNT_KEY) ?? "null",
    ) as SavedEngineCount | null;
    if (v && v.cpus === navigator.hardwareConcurrency && v.count >= 1 && planned > v.planned) {
      saveEngineCount({ ...v, planned });
    }
  } catch {
    // 読めなければ何もしない
  }
}

export function saveEngineCount(v: SavedEngineCount): void {
  try {
    localStorage.setItem(ENGINE_COUNT_KEY, JSON.stringify(v));
  } catch {
    // 覚えられなくても、次に開いたときに測り直すだけ
  }
}

/**
 * エンジンを読み込む前の、並べて動かすエンジンの数の見込み（かかる時間の目安に使う）。
 * 前に測って決めた数があればそれを使う。サーバーで描くときは 1
 */
export function expectedEngines(): number {
  if (typeof navigator === "undefined") return 1;
  const planned = plannedEngines();
  const saved = readEngineCount();
  return saved ? Math.min(planned, saved.count) : planned;
}

/**
 * 測る前に並べる数の見込み（CPU とメモリーの量から決まる上限）。スレッド版は 1 つあたり MAX_THREADS スレッドまでとして数える
 */
function plannedEngines(): number {
  const browser = browserInfo();
  return !browser.crossOriginIsolated
    ? singleEngines(browser)
    : (threadedPlan(browser, MAX_THREADS)?.length ?? singleEngines(browser));
}

/** 今のブラウザの値を読む（サーバーでは呼ばない） */
export function browserInfo(): BrowserInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    crossOriginIsolated: globalThis.crossOriginIsolated === true,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
  };
}
