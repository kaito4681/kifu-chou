import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chooseBuilds,
  engineCap,
  memoryBudgetMb,
  engineOptions,
  hashMb,
  singleEngines,
  threadedPlan,
  readEngineCount,
  saveEngineCount,
  keepEngineCount,
} from "./engine-config";
import type { EngineManifest } from "./manifest";

const single = { script: "yaneuraou.js", wasm: "yaneuraou.wasm" };
const threaded = { script: "yaneuraou-threads.js", wasm: "yaneuraou-threads.wasm", maxThreads: 4 };

function manifest(builds: EngineManifest["builds"]): EngineManifest {
  return {
    engine: { id: "e", name: "やねうら王", commit: "c", edition: "x", emsdk: "7.0.5" },
    eval: {
      id: "v",
      name: "n",
      arch: "a",
      license: "MIT",
      copyright: "",
      homepage: "",
      url: "",
    },
    repoCommit: null,
    builds,
    files: [],
  };
}

describe("threadedPlan", () => {
  it("leaves one CPU for the page and runs as many engines as possible", () => {
    // 1 つ目は 2 スレッド、残りは 1 スレッドずつ
    expect(threadedPlan({ hardwareConcurrency: 4 }, 4)).toEqual([2, 1]);
    expect(threadedPlan({ hardwareConcurrency: 6, deviceMemory: 8 }, 4)).toEqual([2, 1, 1, 1]);
  });

  it("uses two threads on a dual-core device", () => {
    expect(threadedPlan({ hardwareConcurrency: 2 }, 4)).toEqual([2]);
    expect(threadedPlan({ hardwareConcurrency: 3 }, 4)).toEqual([2]);
  });

  it("caps the number of engines by the memory budget", () => {
    expect(threadedPlan({ hardwareConcurrency: 16, deviceMemory: 2 }, 4)).toEqual([2, 1]);
    expect(threadedPlan({ hardwareConcurrency: 16, deviceMemory: 4 }, 4)).toHaveLength(5);
    expect(threadedPlan({ hardwareConcurrency: 16, deviceMemory: 8 }, 4)).toHaveLength(8);
    // メモリーの量がわからない（Safari・Firefox）なら、600MB の予算で 3 つまで
    expect(threadedPlan({ hardwareConcurrency: 16 }, 4)).toHaveLength(3);
  });

  it("returns null when the CPU count is unknown or one", () => {
    expect(threadedPlan({}, 4)).toBeNull();
    expect(threadedPlan({ hardwareConcurrency: 1 }, 4)).toBeNull();
  });
});

describe("singleEngines", () => {
  it("runs one single-threaded engine per spare CPU, up to the memory cap", () => {
    expect(singleEngines({ hardwareConcurrency: 4 })).toBe(3);
    expect(singleEngines({ hardwareConcurrency: 16 })).toBe(3);
    expect(singleEngines({ hardwareConcurrency: 16, deviceMemory: 1 })).toBe(1);
    expect(singleEngines({})).toBe(1);
  });
});

describe("memoryBudgetMb", () => {
  it("uses a quarter of the device memory, or a fixed budget when it is unknown", () => {
    expect(memoryBudgetMb(4)).toBe(1024);
    expect(memoryBudgetMb(8)).toBe(2048);
    expect(memoryBudgetMb(undefined)).toBe(600);
    expect(memoryBudgetMb(Number.NaN)).toBe(600);
  });
});

describe("engineCap", () => {
  it("fits as many engines as the memory budget allows", () => {
    expect(engineCap(undefined)).toBe(3);
    expect(engineCap(0.5)).toBe(1);
    expect(engineCap(1)).toBe(1);
    expect(engineCap(2)).toBe(2);
    expect(engineCap(4)).toBe(5);
    expect(engineCap(8)).toBe(8);
    expect(engineCap(32)).toBe(8);
  });
});

describe("chooseBuilds", () => {
  it("tries the threaded build first, then falls back to the single-threaded one", () => {
    const choices = chooseBuilds(manifest({ single, threaded }), {
      crossOriginIsolated: true,
      hardwareConcurrency: 4,
    });
    expect(choices).toEqual([
      { build: threaded, threads: [2, 1] },
      { build: single, threads: [1, 1, 1] },
    ]);
  });

  it("uses only the single-threaded build when the page is not cross-origin isolated", () => {
    expect(
      chooseBuilds(manifest({ single, threaded }), {
        crossOriginIsolated: false,
        hardwareConcurrency: 3,
      }),
    ).toEqual([{ build: single, threads: [1, 1] }]);
  });

  it("uses only the single-threaded build when there is no threaded build", () => {
    expect(
      chooseBuilds(manifest({ single }), { crossOriginIsolated: true, hardwareConcurrency: 2 }),
    ).toEqual([{ build: single, threads: [1] }]);
  });

  it("uses one single-threaded engine on a single-core device", () => {
    expect(
      chooseBuilds(manifest({ single, threaded }), {
        crossOriginIsolated: true,
        hardwareConcurrency: 1,
      }),
    ).toEqual([{ build: single, threads: [1] }]);
  });
});

describe("hashMb", () => {
  it("uses 64 MB when the device memory is unknown (Safari, Firefox)", () => {
    expect(hashMb(undefined)).toBe(64);
    expect(hashMb(Number.NaN)).toBe(64);
  });

  it("scales with the device memory", () => {
    expect(hashMb(0.5)).toBe(16);
    expect(hashMb(2)).toBe(32);
    expect(hashMb(4)).toBe(64);
    expect(hashMb(8)).toBe(128);
    expect(hashMb(32)).toBe(128);
  });
});

describe("hashMb with several engines", () => {
  it("splits the total among the engines, keeping at least 16 MB each", () => {
    expect(hashMb(8, 4)).toBe(32);
    expect(hashMb(undefined, 8)).toBe(16);
  });
});

describe("engineOptions", () => {
  it("sets the hash size and the thread count", () => {
    const options = engineOptions({ hashMb: 128, threads: 3 });
    expect(options.USI_Hash).toBe("128");
    expect(options.Threads).toBe("3");
    expect(options.EvalDir).toBe("/eval");
  });
});

describe("readEngineCount", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("navigator", { hardwareConcurrency: 16, deviceMemory: 8 });
    vi.stubGlobal("crossOriginIsolated", true);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the saved count for the same CPU count", () => {
    saveEngineCount({ cpus: 16, planned: 8, count: 5 });
    expect(readEngineCount()).toEqual({ cpus: 16, planned: 8, count: 5 });
  });

  it("measures again when the CPU count changed", () => {
    saveEngineCount({ cpus: 8, planned: 6, count: 6 });
    expect(readEngineCount()).toBeNull();
  });

  it("measures again when the saved count hit an older, lower cap", () => {
    // 前の上限 6 で、減らさずに 6 つ並べていた。今の上限は 8
    saveEngineCount({ cpus: 16, planned: 6, count: 6 });
    expect(readEngineCount()).toBeNull();
  });

  it("stops measuring again after a re-measure whose result could not be saved", () => {
    saveEngineCount({ cpus: 16, planned: 6, count: 6 });
    expect(readEngineCount()).toBeNull();
    // 測り直した回に、一部のエンジンが起動できず数を覚えられなかった
    keepEngineCount(8);
    expect(readEngineCount()?.count).toBe(6);
  });

  it("keeps a count that was reduced by measuring, even if the cap grew", () => {
    saveEngineCount({ cpus: 16, planned: 6, count: 4 });
    expect(readEngineCount()?.count).toBe(4);
  });
});
