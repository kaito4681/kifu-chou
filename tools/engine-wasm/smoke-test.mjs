// Checks that the built engine starts, loads the evaluation files and searches.
// Runs the same yaneuraou.js / yaneuraou.wasm the browser uses, in Node.
//
//   node tools/engine-wasm/smoke-test.mjs [engine dir]   (default: public/engine)
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = resolve(process.argv[2] ?? join(import.meta.dirname, "../../public/engine"));
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
const MOVE = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/;

// The repo's package.json says "type": "module", so load the Emscripten (CommonJS) glue from a copy.
const tmp = mkdtempSync(join(tmpdir(), "engine-smoke-"));
copyFileSync(join(dir, "yaneuraou.js"), join(tmp, "yaneuraou.cjs"));
const YaneuraOu = createRequire(import.meta.url)(join(tmp, "yaneuraou.cjs"));
rmSync(tmp, { recursive: true, force: true });

const errors = [];
let waiter = null;
const lines = [];
// The glue reads only the Module properties listed in INCOMING_MODULE_JS_API (single-thread.patch).
const engine = await YaneuraOu({
  wasmBinary: readFileSync(join(dir, "yaneuraou.wasm")),
  onUsiLine: (line) => {
    lines.push(line);
    if (/error/i.test(line)) errors.push(line);
    if (waiter && waiter.match(line)) {
      const w = waiter;
      waiter = null;
      clearTimeout(w.timer);
      w.resolve(line);
    }
  },
  printErr: (line) => errors.push(line),
});
engine.FS.mkdir("/eval");
for (const name of ["nn.bin", "progress.bin", "eval_options.txt"]) {
  engine.FS.writeFile(`/eval/${name}`, readFileSync(join(dir, name)));
}

function command(cmd, match, timeoutMs = 10_000) {
  const done = new Promise((resolve, reject) => {
    waiter = {
      match,
      resolve,
      timer: setTimeout(() => reject(new Error(`timed out after "${cmd}"`)), timeoutMs),
    };
  });
  engine.postMessage(cmd);
  return done;
}

function check(ok, message) {
  if (!ok) {
    console.error(`FAIL: ${message}`);
    console.error(lines.filter((l) => !l.startsWith("option")).join("\n"));
    process.exit(1);
  }
  console.log(`ok: ${message}`);
}

async function search(position, movetimeMs) {
  const from = lines.length;
  engine.postMessage(position);
  const started = performance.now();
  const best = await command(`go movetime ${movetimeMs}`, (l) => l.startsWith("bestmove"));
  const elapsed = Math.round(performance.now() - started);
  const infos = lines.slice(from).filter((l) => l.startsWith("info") && / score /.test(l));
  return { best: best.split(/\s+/)[1], last: infos.at(-1) ?? "", elapsed };
}

const id = await command("usi", (l) => l === "usiok");
check(id === "usiok", `usi (${lines.find((l) => l.startsWith("id name"))})`);
for (const [name, value] of Object.entries({
  USI_Hash: 16,
  EvalDir: "/eval",
  BookFile: "no_book",
  ConsiderationMode: "true",
})) {
  engine.postMessage(`setoption name ${name} value ${value}`);
}
await command("isready", (l) => l === "readyok", 30_000);
check(
  errors.length === 0,
  `isready loaded ${manifest.eval.name} without errors ${errors.join(" / ")}`,
);

const start = await search("position startpos", 200);
check(MOVE.test(start.best), `startpos: bestmove ${start.best} in ${start.elapsed} ms`);
check(/ score cp -?\d+/.test(start.last), `startpos: ${start.last.slice(0, 100)}`);

const mate = await search("position sfen 4k4/9/4P4/9/9/9/9/9/4K4 b G2r2b3g4s4n4l17p 1", 200);
check(mate.best === "G*5b" && / score mate 1 /.test(mate.last), `mate in 1: ${mate.last}`);

// 香落ち: the side to move is gote at the start.
const handicap = await search(
  "position sfen lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSN1 w - 1",
  200,
);
check(MOVE.test(handicap.best), `handicap (gote to move): bestmove ${handicap.best}`);

console.log(`engine ${manifest.engine.id}, eval ${manifest.eval.id}: all checks passed`);
process.exit(0);
