import { describe, expect, it } from "vitest";
import { engineLabel, evalFiles, fileUrl, findFile, manifestSchema } from "./manifest";

const sha = (c: string) => c.repeat(64);

const manifest = manifestSchema.parse({
  engine: {
    id: "yaneuraou-40e267631e-1719cab5",
    name: "やねうら王",
    commit: "40e267631e1b94b42bfd85c99317afc15d6c4562",
    edition: "YANEURAOU_ENGINE_SFNN_ka2_2048_8_64_progress8",
    emsdk: "3.1.43",
  },
  builds: {
    single: { script: "yaneuraou.js", wasm: "yaneuraou.wasm" },
    threaded: { script: "yaneuraou-threads.js", wasm: "yaneuraou-threads.wasm", maxThreads: 4 },
  },
  eval: {
    id: "tsuyouraou-11micro-20261001",
    name: "つようら王11micro",
    arch: "SFNN_ka2_2048_8_64_progress8",
    license: "MIT",
    copyright: "Copyright (c) 2026 やねうら王プロジェクト",
    homepage: "https://example.com/",
    url: "https://example.com/eval.7z",
  },
  repoCommit: null,
  files: [
    { name: "eval_options.txt", size: 12, sha256: sha("a") },
    { name: "nn.bin", size: 100, sha256: sha("b") },
    { name: "progress.bin", size: 50, sha256: sha("c") },
    { name: "usi-worker.js", size: 10, sha256: sha("d") },
    { name: "yaneuraou.js", size: 10, sha256: sha("e") },
    { name: "yaneuraou.wasm", size: 1000, sha256: sha("f") },
  ],
});

describe("evalFiles", () => {
  it("lists the evaluation files", () => {
    expect(evalFiles(manifest).map((f) => f.name)).toEqual([
      "nn.bin",
      "progress.bin",
      "eval_options.txt",
    ]);
  });

  it("throws when a file is missing", () => {
    const broken = { ...manifest, files: manifest.files.filter((f) => f.name !== "nn.bin") };
    expect(() => evalFiles(broken)).toThrow("nn.bin");
  });
});

describe("findFile", () => {
  it("finds a listed file and throws for a missing one", () => {
    expect(findFile(manifest, "yaneuraou.wasm").size).toBe(1000);
    expect(() => findFile(manifest, "yaneuraou-threads.wasm")).toThrow("yaneuraou-threads.wasm");
  });
});

describe("fileUrl", () => {
  it("adds part of the hash so a new build gets a new URL", () => {
    expect(fileUrl({ name: "nn.bin", size: 1, sha256: sha("b") })).toBe(
      `/engine/nn.bin?v=${"b".repeat(16)}`,
    );
  });
});

describe("manifestSchema", () => {
  it("accepts a manifest without the threaded build", () => {
    const { threaded: _, ...builds } = manifest.builds;
    expect(manifestSchema.safeParse({ ...manifest, builds }).success).toBe(true);
  });

  it("rejects a threaded build with fewer than two threads", () => {
    const builds = {
      ...manifest.builds,
      threaded: { script: "a.js", wasm: "a.wasm", maxThreads: 1 },
    };
    expect(manifestSchema.safeParse({ ...manifest, builds }).success).toBe(false);
  });

  it("rejects build file names with paths", () => {
    const builds = { single: { script: "../yaneuraou.js", wasm: "yaneuraou.wasm" } };
    expect(manifestSchema.safeParse({ ...manifest, builds }).success).toBe(false);
  });

  it("rejects file names with paths", () => {
    const bad = { ...manifest, files: [{ name: "../x", size: 1, sha256: sha("a") }] };
    expect(manifestSchema.safeParse(bad).success).toBe(false);
  });
});

describe("engineLabel", () => {
  it("names the engine commit and the evaluation", () => {
    expect(engineLabel(manifest)).toBe("やねうら王 40e267631e + つようら王11micro");
  });

  it("adds the thread count when running the threaded build", () => {
    expect(engineLabel(manifest, 3)).toBe(
      "やねうら王 40e267631e + つようら王11micro（3 スレッド）",
    );
    expect(engineLabel(manifest, 1)).toBe("やねうら王 40e267631e + つようら王11micro");
  });

  it("adds the number of engines when running several side by side", () => {
    expect(engineLabel(manifest, 7, 6)).toBe(
      "やねうら王 40e267631e + つようら王11micro（6 並列・7 スレッド）",
    );
  });
});
