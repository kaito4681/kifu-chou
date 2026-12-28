/**
 * 解析の CLI の本体（入口は cli.ts）。docs/analysis.md
 *
 *   file <棋譜.kif>   手元の KIF を解析して JSON を出す（ネットにつながなくてよい）
 *   upload            アプリから対局を読み、解析して結果を送る
 *   check             エンジンが起動するかを確かめる
 *
 * エンジンは自分のパソコンで動かす。Worker では動かさない。
 */
import { readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { analysisInputSchema, MAX_PV_MOVES } from "../../src/analysis/schema";
import type { AnalysisInput } from "../../src/analysis/types";
import { parseKif } from "../../src/shogi/kif";
import { analyzeRecord } from "./analyze";
import { AppError, createAppClient, type AppClient } from "./app";
import { EngineError, UsiEngine, type SearchLimit } from "./engine";

/** setup.sh がエンジンと評価関数を置く場所 */
const ENGINE_HOME = fileURLToPath(new URL("../../.engine/", import.meta.url));

const USAGE = `使い方:
  bun tools/analyze/cli.ts file <棋譜.kif> [--out 結果.json]
  bun tools/analyze/cli.ts upload [--limit 10] [--game <ID> ...] [--dry-run]
  bun tools/analyze/cli.ts check

読みの量:
  --byoyomi <ミリ秒>   1 手に使う時間（既定 1000）
  --nodes <数>         1 手に読む局面の数（指定すると --byoyomi より優先）
  --threads <数>       スレッド数（既定 4 まで）
  --hash <MB>          置換表の大きさ（既定 256）
  --pv <数>            残す読み筋の手の数（既定 5、最大 ${MAX_PV_MOVES}）
  --option 名前=値     エンジンに送る USI の option（何度でも）
  --timeout <ミリ秒>   1 局面の答えを待つ上限（既定は持ち時間の 3 倍 + 10 秒）

環境変数:
  ENGINE_PATH   エンジンの実行ファイル（既定 .engine/yaneuraou/bin/yaneuraou）
  EVAL_DIR      評価関数のディレクトリ（既定 .engine/eval）
  KIFU_APP_URL  アプリの URL（upload で使う。例 http://localhost:5231）
  KIFU_TOKEN    アプリの API トークン（権限 analysis。マイページで作る）`;

export type CliIo = {
  env: Readonly<Record<string, string | undefined>>;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  fetch?: typeof fetch;
};

class UsageError extends Error {}

type EngineConfig = {
  path: string;
  evalDir: string;
  limit: SearchLimit;
  threads: number;
  hashMb: number;
  pvLength: number;
  /** 1 局面の読みを待つ上限（ミリ秒）。null なら持ち時間から決める */
  timeoutMs: number | null;
  extraOptions: Record<string, string>;
};

function positiveInt(name: string, raw: string | undefined, fallback: number, max = Infinity) {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > max) {
    throw new UsageError(
      `--${name} は 1 以上${max === Infinity ? "" : ` ${max} 以下`}の整数にしてください`,
    );
  }
  return n;
}

/** 評価関数のディレクトリにある eval-info.json（名前とおすすめの option）。なければ空 */
async function readEvalInfo(
  evalDir: string,
): Promise<{ name?: string; options?: Record<string, string | number> }> {
  try {
    return JSON.parse(await readFile(join(evalDir, "eval-info.json"), "utf8")) as {
      name?: string;
      options?: Record<string, string | number>;
    };
  } catch {
    return {};
  }
}

/** エンジンを起動して、解析向けの option を送り、評価関数を読み込ませる */
async function startEngine(config: EngineConfig): Promise<{ engine: UsiEngine; label: string }> {
  const engine = await UsiEngine.start(config.path);
  const evalInfo = await readEvalInfo(config.evalDir);
  engine.setOptions({
    Threads: config.threads,
    USI_Hash: config.hashMb,
    EvalDir: config.evalDir,
    MultiPV: 1,
    USI_Ponder: false,
    // 定跡を使うと読まずに指すので、点数が出ない
    USI_OwnBook: false,
    BookFile: "no_book",
    // 対局用の時間の余裕は要らない。持ち時間をそのまま読みに使う
    NetworkDelay: 0,
    NetworkDelay2: 0,
    // 検討用。読み終えたときに必ず読み筋を出す
    ConsiderationMode: true,
    ...evalInfo.options,
    ...config.extraOptions,
  });
  await engine.ready();
  const label = evalInfo.name
    ? `${engine.name} / ${evalInfo.name}`
    : engine.name || "unknown engine";
  return { engine, label };
}

function progress(io: CliIo, prefix: string) {
  return (done: number, total: number) => {
    if (done === total || done % 20 === 0) io.stderr(`${prefix}${done}/${total} 局面\n`);
  };
}

async function analyzeKif(
  kif: string,
  state: { engine: UsiEngine | null; label: string },
  config: EngineConfig,
  onProgress: (done: number, total: number) => void,
): Promise<AnalysisInput> {
  const parsed = await parseKif(kif);
  if (!parsed.ok) throw new UsageError(`棋譜を読めませんでした: ${parsed.error.message}`);
  if (!state.engine?.alive) Object.assign(state, await startEngine(config));
  const engine = state.engine!;
  try {
    return await analyzeRecord(engine, parsed.record, {
      limit: config.limit,
      pvLength: config.pvLength,
      timeoutMs: config.timeoutMs ?? undefined,
      engineLabel: state.label,
      onProgress,
    });
  } catch (e) {
    // 落ちた・応答しないエンジンは使い続けず、次の対局で起動し直す
    engine.kill();
    state.engine = null;
    throw e;
  }
}

async function runFile(path: string, out: string | undefined, config: EngineConfig, io: CliIo) {
  const state = { engine: null as UsiEngine | null, label: "" };
  try {
    const kif = await readFile(path, "utf8");
    const result = await analyzeKif(kif, state, config, progress(io, ""));
    const json = `${JSON.stringify(result)}\n`;
    if (out) await writeFile(out, json);
    else io.stdout(json);
  } finally {
    await state.engine?.quit();
  }
  return 0;
}

async function runUpload(
  client: AppClient,
  opts: { ids: string[]; limit: number; dryRun: boolean },
  config: EngineConfig,
  io: CliIo,
) {
  const ids =
    opts.ids.length > 0 ? opts.ids : (await client.listPending(opts.limit)).map((g) => g.id);
  if (ids.length === 0) {
    io.stderr("解析していない対局はありません\n");
    return 0;
  }
  const state = { engine: null as UsiEngine | null, label: "" };
  let failed = 0;
  try {
    for (const [i, id] of ids.entries()) {
      const prefix = `[${i + 1}/${ids.length}] ${id}: `;
      try {
        const { game } = await client.getGame(id);
        io.stderr(`${prefix}${game.senteName} 対 ${game.goteName}（${game.moveCount}手）\n`);
        const result = analysisInputSchema.parse(
          await analyzeKif(game.kif, state, config, progress(io, prefix)),
        );
        if (opts.dryRun) io.stdout(`${JSON.stringify({ id, ...result })}\n`);
        else await client.putAnalysis(id, result);
        io.stderr(`${prefix}${opts.dryRun ? "解析しました（送っていません）" : "送りました"}\n`);
      } catch (e) {
        failed++;
        io.stderr(`${prefix}失敗しました: ${e instanceof Error ? e.message : String(e)}\n`);
        // 認証の誤りは、ほかの対局でも同じなので止める
        if (e instanceof AppError && (e.status === 401 || e.status === 403)) break;
      }
    }
  } finally {
    await state.engine?.quit();
  }
  return failed > 0 ? 1 : 0;
}

/** CLI を動かし、終了コードを返す */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        out: { type: "string" },
        limit: { type: "string" },
        game: { type: "string", multiple: true },
        "dry-run": { type: "boolean" },
        byoyomi: { type: "string" },
        nodes: { type: "string" },
        threads: { type: "string" },
        hash: { type: "string" },
        pv: { type: "string" },
        option: { type: "string", multiple: true },
        timeout: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
    const [command, ...rest] = positionals;
    if (values.help || command === undefined) {
      io.stdout(`${USAGE}\n`);
      return values.help ? 0 : 2;
    }
    const extraOptions: Record<string, string> = {};
    for (const raw of values.option ?? []) {
      const m = /^([^=\s]+)=(.*)$/.exec(raw);
      if (!m) throw new UsageError(`--option は 名前=値 の形にしてください: ${raw}`);
      extraOptions[m[1]] = m[2];
    }
    const nodes = values.nodes === undefined ? null : positiveInt("nodes", values.nodes, 0);
    const config: EngineConfig = {
      path: io.env.ENGINE_PATH || join(ENGINE_HOME, "yaneuraou/bin/yaneuraou"),
      evalDir: io.env.EVAL_DIR || join(ENGINE_HOME, "eval"),
      limit:
        nodes !== null
          ? { byoyomiMs: null, nodes }
          : { byoyomiMs: positiveInt("byoyomi", values.byoyomi, 1000, 600_000), nodes: null },
      threads: positiveInt("threads", values.threads, Math.min(4, availableParallelism()), 1024),
      hashMb: positiveInt("hash", values.hash, 256, 65_536),
      pvLength: positiveInt("pv", values.pv, 5, MAX_PV_MOVES),
      timeoutMs: values.timeout === undefined ? null : positiveInt("timeout", values.timeout, 0),
      extraOptions,
    };

    if (command === "check") {
      const { engine, label } = await startEngine(config);
      await engine.quit();
      io.stdout(`${label}\n`);
      return 0;
    }
    if (command === "file") {
      if (rest.length !== 1) throw new UsageError("file には KIF のファイルを 1 つ渡してください");
      return await runFile(rest[0], values.out, config, io);
    }
    if (command === "upload") {
      const url = io.env.KIFU_APP_URL;
      if (!url) throw new UsageError("KIFU_APP_URL にアプリの URL を入れてください");
      const token = io.env.KIFU_TOKEN;
      if (!token) {
        throw new UsageError("KIFU_TOKEN に API トークン（権限 analysis）を入れてください");
      }
      const client = createAppClient({ url, token, fetch: io.fetch });
      return await runUpload(
        client,
        {
          ids: values.game ?? [],
          limit: positiveInt("limit", values.limit, 10, 100),
          dryRun: values["dry-run"] ?? false,
        },
        config,
        io,
      );
    }
    throw new UsageError(`知らないコマンドです: ${command}`);
  } catch (e) {
    if (e instanceof UsageError || (e instanceof TypeError && "code" in e)) {
      io.stderr(`${e.message}\n\n${USAGE}\n`);
      return 2;
    }
    if (e instanceof EngineError || e instanceof AppError) {
      io.stderr(`${e.message}\n`);
      return 1;
    }
    throw e;
  }
}
