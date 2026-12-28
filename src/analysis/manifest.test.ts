import { describe, expect, it } from "vitest";
import { engineLabel, fileUrl, manifestSchema, requiredFiles } from "./manifest";

const sha = (c: string) => c.repeat(64);

const manifest = manifestSchema.parse({
  engine: {
    id: "yaneuraou-40e267631e-1719cab5",
    name: "やねうら王",
    commit: "40e267631e1b94b42bfd85c99317afc15d6c4562",
    edition: "YANEURAOU_ENGINE_SFNN_ka2_2048_8_64_progress8",
    emsdk: "3.1.43",
    threads: 1,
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

describe("requiredFiles", () => {
  it("lists the wasm first, then the evaluation files", () => {
    expect(requiredFiles(manifest).map((f) => f.name)).toEqual([
      "yaneuraou.wasm",
      "nn.bin",
      "progress.bin",
      "eval_options.txt",
    ]);
  });

  it("throws when a file is missing", () => {
    const broken = { ...manifest, files: manifest.files.filter((f) => f.name !== "nn.bin") };
    expect(() => requiredFiles(broken)).toThrow("nn.bin");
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
  it("rejects file names with paths", () => {
    const bad = { ...manifest, files: [{ name: "../x", size: 1, sha256: sha("a") }] };
    expect(manifestSchema.safeParse(bad).success).toBe(false);
  });
});

describe("engineLabel", () => {
  it("names the engine commit and the evaluation", () => {
    expect(engineLabel(manifest)).toBe("やねうら王 40e267631e + つようら王11micro");
  });
});
