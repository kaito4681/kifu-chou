/**
 * どのエンジンの版を、どの設定で動かすか（docs/analysis.md の「スレッド版」）。
 * ブラウザの値（crossOriginIsolated・CPU の数・メモリーの量）だけから決めるので、テストでは値を渡して確かめる。
 */
import type { EngineBuild, EngineManifest } from "./manifest";

/** スレッド版で使うスレッドの数の上限（CPU が多くても、電池と発熱を考えてこれ以上は使わない） */
export const MAX_THREADS = 4;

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
  /** エンジンの Threads。1 なら 1 スレッド版 */
  threads: number;
};

/**
 * スレッド版のスレッドの数。ページの描画のために CPU を 1 つ残し、2 以上 上限以下にする。
 * CPU が 1 つ（またはわからない）なら 1（スレッド版を使わない）
 */
export function threadCount(hardwareConcurrency: number | undefined, maxThreads: number): number {
  if (!hardwareConcurrency || hardwareConcurrency < 2) return 1;
  return Math.max(2, Math.min(hardwareConcurrency - 1, maxThreads, MAX_THREADS));
}

/**
 * 動かす版を、試す順に並べる。スレッド版を使えるときはスレッド版を先にし、
 * 起動できなかったときのために 1 スレッド版を後ろに置く（古い Safari は Worker の中で Worker を作れない、など）
 */
export function chooseBuilds(manifest: EngineManifest, browser: BrowserInfo): BuildChoice[] {
  const single: BuildChoice = { build: manifest.builds.single, threads: 1 };
  const threaded = manifest.builds.threaded;
  if (!threaded || !browser.crossOriginIsolated) return [single];
  const threads = threadCount(browser.hardwareConcurrency, threaded.maxThreads);
  if (threads < 2) return [single];
  return [{ build: threaded, threads }, single];
}

/**
 * 置換表（USI_Hash）の大きさ（MB）。メモリーの量がわかれば合わせ、わからなければ 64MB にする。
 * スレッド版の wasm のメモリーの上限（tools/engine-wasm/compile.sh の 512MB）に収まる大きさにしておく
 */
export function hashMb(deviceMemory: number | undefined): number {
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

/** 今のブラウザの値を読む（サーバーでは呼ばない） */
export function browserInfo(): BrowserInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    crossOriginIsolated: globalThis.crossOriginIsolated === true,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
  };
}
