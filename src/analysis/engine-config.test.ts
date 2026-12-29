import { describe, expect, it } from "vitest";
import { chooseBuilds, engineOptions, hashMb, MAX_THREADS, threadCount } from "./engine-config";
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

describe("threadCount", () => {
  it("leaves one CPU for the page", () => {
    expect(threadCount(4, 4)).toBe(3);
    expect(threadCount(5, 4)).toBe(4);
  });

  it("uses at least two threads on a dual-core device", () => {
    expect(threadCount(2, 4)).toBe(2);
    expect(threadCount(3, 4)).toBe(2);
  });

  it("caps at the build limit and at MAX_THREADS", () => {
    expect(threadCount(16, 3)).toBe(3);
    expect(threadCount(64, 64)).toBe(MAX_THREADS);
  });

  it("returns one thread when the CPU count is unknown or one", () => {
    expect(threadCount(undefined, 4)).toBe(1);
    expect(threadCount(0, 4)).toBe(1);
    expect(threadCount(1, 4)).toBe(1);
  });
});

describe("chooseBuilds", () => {
  it("tries the threaded build first, then falls back to the single-threaded one", () => {
    const choices = chooseBuilds(manifest({ single, threaded }), {
      crossOriginIsolated: true,
      hardwareConcurrency: 8,
    });
    expect(choices).toEqual([
      { build: threaded, threads: 4 },
      { build: single, threads: 1 },
    ]);
  });

  it("uses only the single-threaded build when the page is not cross-origin isolated", () => {
    expect(
      chooseBuilds(manifest({ single, threaded }), {
        crossOriginIsolated: false,
        hardwareConcurrency: 8,
      }),
    ).toEqual([{ build: single, threads: 1 }]);
  });

  it("uses only the single-threaded build when there is no threaded build", () => {
    expect(
      chooseBuilds(manifest({ single }), { crossOriginIsolated: true, hardwareConcurrency: 8 }),
    ).toEqual([{ build: single, threads: 1 }]);
  });

  it("uses only the single-threaded build on a single-core device", () => {
    expect(
      chooseBuilds(manifest({ single, threaded }), {
        crossOriginIsolated: true,
        hardwareConcurrency: 1,
      }),
    ).toEqual([{ build: single, threads: 1 }]);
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

describe("engineOptions", () => {
  it("sets the hash size and the thread count", () => {
    const options = engineOptions({ hashMb: 128, threads: 3 });
    expect(options.USI_Hash).toBe("128");
    expect(options.Threads).toBe("3");
    expect(options.EvalDir).toBe("/eval");
  });
});
