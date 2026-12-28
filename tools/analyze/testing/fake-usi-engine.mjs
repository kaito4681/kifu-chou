#!/usr/bin/env node
// テスト用の作りものの USI エンジン。決まった点数と読み筋を返す（本物のエンジンは使わない）。
//
// 点数は手番の側から見て、cp = 100 + 指し手の数。読み筋は `7g7f 3c3d 2g2f`（どの局面でも同じ）。
// 環境変数で振る舞いを変える:
//   FAKE_ENGINE_LOG=<file>   受け取ったコマンドを 1 行ずつ書く
//   FAKE_ENGINE_CRASH_AT=<n>  n 回目の go で落ちる
//   FAKE_ENGINE_HANG_AT=<n>   n 回目の go から bestmove を返さない（stop も無視する）
//   FAKE_ENGINE_MATE_AT=<n>   指し手の数が n の局面で `score mate -1` と `bestmove resign` を返す
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const env = process.env;
const num = (v) => (v === undefined ? null : Number(v));
const crashAt = num(env.FAKE_ENGINE_CRASH_AT);
const hangAt = num(env.FAKE_ENGINE_HANG_AT);
const mateAt = num(env.FAKE_ENGINE_MATE_AT);
let moves = 0;
let goCount = 0;

const out = (line) => process.stdout.write(`${line}\n`);

createInterface({ input: process.stdin }).on("line", (line) => {
  if (env.FAKE_ENGINE_LOG) appendFileSync(env.FAKE_ENGINE_LOG, `${line}\n`);
  const [cmd] = line.trim().split(/\s+/);
  if (cmd === "usi") {
    out("id name FakeEngine 1.0");
    out("id author test");
    for (const name of ["Threads", "USI_Hash", "EvalDir", "FV_SCALE", "BookFile", "MultiPV"]) {
      out(`option name ${name} type string default x`);
    }
    out("usiok");
  } else if (cmd === "isready") {
    out("readyok");
  } else if (cmd === "position") {
    const i = line.indexOf(" moves ");
    moves =
      i < 0
        ? 0
        : line
            .slice(i + 7)
            .trim()
            .split(/\s+/).length;
  } else if (cmd === "go") {
    goCount++;
    if (crashAt !== null && goCount >= crashAt) {
      process.stderr.write("fake engine: crashed on purpose\n");
      process.exit(3);
    }
    if (hangAt !== null && goCount >= hangAt) return;
    if (mateAt !== null && moves === mateAt) {
      out("info depth 0 score mate -1 pv resign");
      out("bestmove resign");
      return;
    }
    out(`info depth 1 multipv 1 score cp 1 nodes 10 pv 2g2f`);
    out(`info depth 2 multipv 1 score cp ${100 + moves} lowerbound nodes 20 pv 7g7f`);
    out(`info string thinking`);
    out(`info depth 3 multipv 1 score cp ${100 + moves} nodes 30 pv 7g7f 3c3d 2g2f`);
    out("bestmove 7g7f ponder 3c3d");
  } else if (cmd === "quit") {
    process.exit(0);
  }
});
