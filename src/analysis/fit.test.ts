import { describe, expect, it } from "vitest";
import type { SearchEngine } from "./engine";
import { fitEngineCount } from "./fit";
import type { SearchResult } from "./usi";

/**
 * 同時に読んでいるエンジンの数で速さが変わる偽のエンジン。cores 個までは 1 つあたり 1000 局面/秒で読み、
 * それより多いと、cores 個ぶんの速さを分け合う（SMT や遅いコアで頭打ちになる CPU のまね）
 */
function fakeCpu(count: number, cores: number) {
  let running = 0;
  const calls: number[] = [];
  const engines: SearchEngine[] = Array.from({ length: count }, () => ({
    stopsEarly: true,
    stop() {},
    async search(_position: string, movetimeMs: number): Promise<SearchResult> {
      running++;
      calls.push(running);
      // 同時に始めたものがそろうまで待ってから、そのときの数で速さを決める
      await Promise.resolve();
      const concurrent = running;
      await Promise.resolve();
      running--;
      const perEngine = concurrent <= cores ? 1000 : (1000 * cores) / concurrent;
      return {
        score: { cp: 0, mate: null },
        pv: ["7g7f"],
        depth: 10,
        nodes: Math.round((perEngine * movetimeMs) / 1000),
        bestmove: "7g7f",
      };
    },
  }));
  return { engines, calls };
}

const positions = ["position startpos", "position startpos moves 7g7f"];

describe("fitEngineCount", () => {
  it("keeps every engine when the CPU has enough cores", async () => {
    const { engines } = fakeCpu(8, 16);
    expect(await fitEngineCount(engines, positions, { sampleMs: 100 })).toBe(8);
  });

  it("stops adding engines once each one gets clearly slower", async () => {
    // 4 コア: 5 個以上では 1 つあたり 4/5 = 0.8、6 個で 0.67（0.7 未満）
    const { engines } = fakeCpu(8, 4);
    expect(await fitEngineCount(engines, positions, { sampleMs: 100 })).toBe(5);
  });

  it("keeps at least the current-position engine and one more", async () => {
    const { engines } = fakeCpu(8, 1);
    expect(await fitEngineCount(engines, positions, { sampleMs: 100 })).toBe(2);
  });

  it("measures the speed by the time the search really took", async () => {
    // 1 つだけのときは 400 ミリ秒で 400 局面。並べたときは 100 ミリ秒で終わって 100 局面（同じ速さ）
    let concurrent = 0;
    const engines: SearchEngine[] = Array.from({ length: 4 }, () => ({
      stopsEarly: true,
      stop() {},
      async search(): Promise<SearchResult> {
        concurrent++;
        await Promise.resolve();
        const alone = concurrent === 1;
        const ms = alone ? 400 : 100;
        await new Promise((r) => setTimeout(r, ms));
        concurrent--;
        return { score: null, pv: [], depth: 1, nodes: ms, bestmove: "resign" };
      },
    }));
    expect(await fitEngineCount(engines, positions, { sampleMs: 400 })).toBe(4);
  });

  it("does not measure when there are two engines or fewer", async () => {
    const { engines, calls } = fakeCpu(2, 1);
    expect(await fitEngineCount(engines, positions, { sampleMs: 100 })).toBe(2);
    expect(calls).toHaveLength(0);
  });
});
