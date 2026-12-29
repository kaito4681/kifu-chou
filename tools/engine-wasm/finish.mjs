// Downloads the evaluation files listed in eval.json, checks their sha256, and writes
// manifest.json next to the compiled engine. Called by build.sh after compile.sh.
//
//   node tools/engine-wasm/finish.mjs <output dir>
//
// Environment: YANEURAOU_COMMIT, BUILD_HASH, REPO_COMMIT, MAX_THREADS (build.sh sets them).
// Needs `7z` on PATH (preinstalled on GitHub's ubuntu runners; locally: nix shell nixpkgs#p7zip).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = import.meta.dirname;
const out = process.argv[2];
if (!out) throw new Error("usage: finish.mjs <output dir>");

const ev = JSON.parse(readFileSync(join(here, "eval.json"), "utf8"));
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const work = mkdtempSync(join(tmpdir(), "engine-eval-"));
try {
  const res = await fetch(ev.url);
  if (!res.ok) throw new Error(`GET ${ev.url}: ${res.status}`);
  const archive = Buffer.from(await res.arrayBuffer());
  if (sha256(archive) !== ev.sha256) {
    throw new Error(`sha256 of ${ev.url} does not match tools/engine-wasm/eval.json`);
  }
  writeFileSync(join(work, "eval.7z"), archive);
  execFileSync("7z", ["x", "-y", `-o${join(work, "x")}`, join(work, "eval.7z")], {
    stdio: "ignore",
  });
  for (const [name, expected] of Object.entries(ev.files)) {
    if (sha256(readFileSync(join(work, "x", name))) !== expected) {
      throw new Error(`sha256 of ${name} does not match tools/engine-wasm/eval.json`);
    }
    copyFileSync(join(work, "x", name), join(out, name));
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

copyFileSync(join(here, "usi-worker.js"), join(out, "usi-worker.js"));

const commit = process.env.YANEURAOU_COMMIT ?? "unknown";
const buildHash = process.env.BUILD_HASH ?? "unknown";
// The tag only (the FROM line also pins the image digest after "@").
const emsdk = /^FROM emscripten\/emsdk:([^\s@]+)/m.exec(
  readFileSync(join(here, "Dockerfile"), "utf8"),
);

const maxThreads = Number(process.env.MAX_THREADS ?? 4);
if (!Number.isInteger(maxThreads) || maxThreads < 2) throw new Error("MAX_THREADS must be >= 2");
for (const name of [
  "yaneuraou.js",
  "yaneuraou.wasm",
  "yaneuraou-threads.js",
  "yaneuraou-threads.wasm",
]) {
  if (!existsSync(join(out, name))) throw new Error(`${name} is missing (compile.sh)`);
}

const files = readdirSync(out)
  .filter((name) => name !== "manifest.json")
  .sort()
  .map((name) => {
    const data = readFileSync(join(out, name));
    return { name, size: data.length, sha256: sha256(data) };
  });

const manifest = {
  engine: {
    id: `yaneuraou-${commit.slice(0, 10)}-${buildHash.slice(0, 8)}`,
    name: "やねうら王",
    commit,
    edition: `YANEURAOU_ENGINE_${ev.arch}`,
    emsdk: emsdk?.[1] ?? "unknown",
  },
  // The browser uses the threaded build only on cross-origin isolated pages and falls back to
  // the single-threaded one (src/analysis/engine-config.ts).
  builds: {
    single: { script: "yaneuraou.js", wasm: "yaneuraou.wasm" },
    threaded: {
      script: "yaneuraou-threads.js",
      wasm: "yaneuraou-threads.wasm",
      maxThreads: maxThreads,
    },
  },
  eval: {
    id: ev.id,
    name: ev.name,
    arch: ev.arch,
    license: ev.license,
    copyright: ev.copyright,
    homepage: ev.homepage,
    url: ev.url,
  },
  repoCommit: process.env.REPO_COMMIT || null,
  files,
};
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

for (const f of files) console.log(`${f.name}\t${f.size.toLocaleString("en")} bytes`);
