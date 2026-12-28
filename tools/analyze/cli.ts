#!/usr/bin/env bun
/**
 * 棋譜の解析の CLI（自分のパソコンで動かす）。使い方は docs/analysis.md か `--help`。
 * このファイルとこのディレクトリは Worker に入れない（src からは読み込まない）。
 */
import { runCli } from "./main";

const code = await runCli(process.argv.slice(2), {
  env: process.env,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
});
process.exit(code);
