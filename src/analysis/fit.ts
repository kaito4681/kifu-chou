/**
 * 並べるエンジンの数を、実際の速さを測って決める（docs/analysis.md の「エンジンの数を測って決める」）。
 *
 * ブラウザに見える CPU の数（hardwareConcurrency）は、SMT（ハイパースレッディング）のある CPU では
 * 実際のコアの倍になり、遅いコア（E コア）も含む。その数だけエンジンを並べると、それぞれの探索が遅くなり、
 * 1 局面 5 秒のつもりでも実際には短い時間しか読めない。そこで、1 つだけで読んだときの速さを測り、
 * 並べても 1 つあたりの速さがその MIN_SPEED_RATIO 以上を保てる、一番多い数を選ぶ。
 */
import type { SearchEngine } from "./engine";

/** 測るときに 1 回読む時間（ミリ秒） */
export const FIT_SAMPLE_MS = 400;
/** 並べたときの 1 つあたりの速さが、1 つだけのときのこの割合より遅くなる数は使わない */
export const MIN_SPEED_RATIO = 0.7;

export type FitOptions = {
  sampleMs?: number;
  minRatio?: number;
};

/**
 * engines（1 つ目は今の局面を読むエンジン、2 つ目からは 1 スレッド）のうち、先頭から何個を使うかを返す。
 * positions は測るときに読ませる局面（エンジンごとに別の局面を渡す。足りなければ繰り返して使う）。
 * 2 つ目のエンジンで 1 つだけのときの速さを測り、n 個を同時に動かしたときの 2 つ目から n 個目の速さの平均と比べる。
 * 速さは n に対してだんだん落ちるものとして、二分探索で選ぶ
 */
export async function fitEngineCount(
  engines: readonly SearchEngine[],
  positions: readonly string[],
  { sampleMs = FIT_SAMPLE_MS, minRatio = MIN_SPEED_RATIO }: FitOptions = {},
): Promise<number> {
  if (engines.length <= 2 || positions.length === 0) return engines.length;
  const position = (i: number) => positions[i % positions.length] as string;
  // 速さは実際にかかった時間で割る（詰みを読み切るなどで早く終わった局面で、低く見積もらないように）
  const measure = async (engine: SearchEngine, pos: string) => {
    const start = performance.now();
    const result = await engine.search(pos, sampleMs);
    const seconds = Math.max(0.05, (performance.now() - start) / 1000);
    return (result.nodes ?? 0) / seconds;
  };

  // 最初の探索は準備（置換表など）で遅いことがあるので、全部のエンジンで 1 回ずつ短く読んでおく
  await Promise.all(engines.map((e, i) => e.search(position(i), Math.min(100, sampleMs))));

  // 1 つだけのときの速さ。ばらつきを抑えるため、2 回測って速い方を使う
  const helper = engines[1] as SearchEngine;
  let solo = 0;
  for (let i = 0; i < 2; i++) {
    solo = Math.max(solo, await measure(helper, position(i)));
  }
  if (solo <= 0) return engines.length;

  /** n 個を同時に動かしたとき、2 つ目から n 個目の速さの平均が十分か */
  const fits = async (n: number) => {
    const speeds = await Promise.all(
      engines.slice(0, n).map((e, i) => measure(e, position(i + 2))),
    );
    const helpers = speeds.slice(1);
    const average = helpers.reduce((a, b) => a + b, 0) / helpers.length;
    return average >= solo * minRatio;
  };

  // 全部で足りていれば、それで決まり（コアが十分ある端末）
  if (await fits(engines.length)) return engines.length;
  // 2 個（今の局面のエンジンと 1 つ）は使う。足りる一番多い数を探す
  let ok = 2;
  let ng = engines.length;
  while (ng - ok > 1) {
    const mid = Math.floor((ok + ng) / 2);
    if (await fits(mid)) ok = mid;
    else ng = mid;
  }
  return ok;
}
