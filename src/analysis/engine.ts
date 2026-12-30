/**
 * ブラウザの中で動かす将棋エンジン（やねうら王の WebAssembly 版）とのやりとり。
 *
 * エンジンは専用の Web Worker（/engine/usi-worker.js）で動かし、USI の文字の行だけでやりとりする。
 * ファイルは「解析する」を押したときに初めて読み込む。サーバー（Cloudflare Worker）では動かさない。
 */
import { browserInfo, chooseBuilds, engineOptions, hashMb } from "./engine-config";
import {
  engineLabel,
  ENGINE_BASE,
  evalFiles,
  fileUrl,
  findFile,
  manifestSchema,
  type EngineFile,
  type EngineManifest,
} from "./manifest";
import { SearchCollector, type SearchResult, type UsiInfo } from "./usi";

export { engineLabel };

/** 探索だけを使う側から見たエンジン（runner.ts はこれだけに頼るので、テストでは偽物に差し替える） */
export interface SearchEngine {
  /** position コマンドの局面を movetimeMs ミリ秒読む。前の探索が終わるまで待ってから始める */
  search(
    position: string,
    movetimeMs: number,
    onInfo?: (info: UsiInfo) => void,
  ): Promise<SearchResult>;
  /** 今の探索を早めに終わらせる（1 スレッド版では効かず、時間まで読む） */
  stop(): void;
  /** stop で探索が本当に早く終わるか。false なら stop しても時間まで読んだ結果が返る */
  readonly stopsEarly: boolean;
}

export type LoadProgress = { loaded: number; total: number };

/** エンジンの準備が終わるまでの待ち時間の上限 */
const START_TIMEOUT_MS = 30_000;

/**
 * ページが最後に隠れていた時刻。iPhone の Safari では、ほかのアプリに切り替えるとページもエンジンも止まり、
 * 戻ったときに応答待ちの時間が過ぎたことになってしまう。そのあいだはエンジンが動けないので、時間切れにしない
 */
let lastHiddenAt = 0;
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) lastHiddenAt = Date.now();
  });
}
function hiddenSince(start: number): boolean {
  return (typeof document !== "undefined" && document.hidden) || lastHiddenAt >= start;
}

/** スレッド版を起動できなかったら、このページでは次から 1 スレッド版だけを使う */
let threadedFailed = false;

async function fetchBytes(
  url: string,
  onChunk: (bytes: number) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url} を読み込めませんでした（${res.status}）`);
  if (!res.body) {
    const buf = await res.arrayBuffer();
    onChunk(buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    onChunk(value.byteLength);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}

export async function fetchManifest(signal?: AbortSignal): Promise<EngineManifest> {
  // 新しい版を配ったらすぐ使うよう、毎回サーバーに確かめる
  const res = await fetch(`${ENGINE_BASE}manifest.json`, { cache: "no-cache", signal });
  if (!res.ok) throw new Error(`エンジンの一覧を読み込めませんでした（${res.status}）`);
  return manifestSchema.parse(await res.json());
}

/**
 * エンジンと評価関数を読み込み、USI で使える状態にする。CPU の数に合わせて、エンジンを 1 つ以上並べて起動する
 * （それぞれ別の局面を読む。ファイルは 1 回だけ読み込み、エンジンごとに写しを渡す）。
 * ページが crossOriginIsolated ならスレッド版を先に試し、起動できなければ 1 スレッド版で動かす。
 * 並べたうちの一部が起動できなかったときは、起動できたものだけを使う。ただし 1 つ目（今の局面を読むエンジン）が
 * 起動できなかったら、その版はあきらめて次の版（1 スレッド版）を試す。
 * WebAssembly が使えないブラウザや、読み込みに失敗したときは Error を投げる。
 */
export async function loadEngines({
  onProgress,
  signal,
  maxEngines,
}: {
  onProgress?: (p: LoadProgress) => void;
  signal?: AbortSignal;
  /** 並べるエンジンの数の上限（前に測って決めた数。なければ CPU とメモリーの量から決めた数） */
  maxEngines?: number;
} = {}): Promise<{ engines: UsiEngine[]; planned: number }> {
  if (typeof WebAssembly !== "object" || typeof Worker === "undefined") {
    throw new Error("このブラウザは WebAssembly か Web Worker に対応していません");
  }
  const manifest = await fetchManifest(signal);
  const browser = browserInfo();
  const all = chooseBuilds(manifest, browser).map((c) => ({
    ...c,
    threads: maxEngines ? c.threads.slice(0, Math.max(1, maxEngines)) : c.threads,
  }));
  const threadedBuild = manifest.builds.threaded;
  const choices = threadedFailed ? all.filter((c) => c.build !== threadedBuild) : all;
  const workerFile = findFile(manifest, "usi-worker.js");
  const evals = evalFiles(manifest);
  const first = findFile(manifest, choices[0].build.wasm);
  let total = [first, ...evals].reduce((sum, f) => sum + f.size, 0);
  let loaded = 0;
  const onChunk = (n: number) => {
    loaded += n;
    onProgress?.({ loaded: Math.min(loaded, total), total });
  };
  onProgress?.({ loaded, total });
  const evalBuffers = await Promise.all(
    evals.map((file: EngineFile) => fetchBytes(fileUrl(file), onChunk, signal)),
  );

  let lastError: unknown = null;
  for (const [i, choice] of choices.entries()) {
    const wasmFile = findFile(manifest, choice.build.wasm);
    if (i > 0) {
      // 1 スレッド版に切り替えたときは、その wasm の分だけ読み込む量が増える
      total += wasmFile.size;
      onProgress?.({ loaded, total });
    }
    const wasm = await fetchBytes(fileUrl(wasmFile), onChunk, signal);
    const hash = hashMb(browser.deviceMemory, choice.threads.length);
    // Worker には写しを渡す（渡したものは使えなくなるので、元はほかのエンジンと次の版のために残す）
    const started = await Promise.allSettled(
      choice.threads.map(async (threads) => {
        const files = Object.fromEntries(evals.map((f, j) => [f.name, evalBuffers[j].slice(0)]));
        const engine = new UsiEngine(new Worker(fileUrl(workerFile)), manifest, {
          threads,
          threadedBuild: choice.build === threadedBuild,
        });
        try {
          await engine.start(wasm.slice(0), files, {
            script: fileUrl(findFile(manifest, choice.build.script)),
            options: engineOptions({ hashMb: hash, threads }),
          });
          return engine;
        } catch (e) {
          engine.dispose();
          throw e;
        }
      }),
    );
    const engines = started.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (signal?.aborted) {
      for (const e of engines) e.dispose();
      break;
    }
    // 1 つ目が起動できていれば、起動できたものだけで読む
    if (started[0]?.status === "fulfilled") return { engines, planned: choice.threads.length };
    for (const e of engines) e.dispose();
    const failed = started.find((r) => r.status === "rejected");
    lastError = failed?.status === "rejected" ? failed.reason : lastError;
    if (choice.build === threadedBuild) threadedFailed = true;
  }
  throw lastError ?? new Error("エンジンを起動できませんでした");
}

type LineHandler = (line: string) => void;

/** Worker の中のエンジンと、USI の行でやりとりする。 */
export class UsiEngine implements SearchEngine {
  readonly manifest: EngineManifest;
  /** エンジンの Threads */
  readonly threads: number;
  /** スレッド版か（探索を別のスレッドで行うので、Threads が 1 でも stop が効く） */
  private readonly threadedBuild: boolean;
  private readonly worker: Worker;
  private handler: LineHandler | null = null;
  private failure: Error | null = null;
  private failListeners: ((e: Error) => void)[] = [];
  /** 探索を 1 つずつ順に行うための鎖 */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    worker: Worker,
    manifest: EngineManifest,
    choice: { threads: number; threadedBuild?: boolean },
  ) {
    this.worker = worker;
    this.manifest = manifest;
    this.threads = choice.threads;
    this.threadedBuild = choice.threadedBuild ?? choice.threads > 1;
    worker.addEventListener("message", (e: MessageEvent<unknown>) => {
      const data = e.data;
      if (typeof data === "string") this.handler?.(data);
      else if (isMessage(data, "error"))
        this.fail(new Error(`エンジンが止まりました（${data.message}）`));
      else if (isMessage(data, "ready")) this.handler?.("\u0000ready");
    });
    worker.addEventListener("error", (e) => {
      e.preventDefault();
      this.fail(new Error(`エンジンを起動できませんでした（${e.message || "Worker のエラー"}）`));
    });
  }

  /** 止まったときに呼ぶ関数を登録する */
  onFailure(listener: (e: Error) => void): void {
    this.failListeners.push(listener);
  }

  private fail(error: Error) {
    if (this.failure) return;
    this.failure = error;
    this.handler?.("\u0000fail");
    for (const l of this.failListeners) l(error);
  }

  private send(command: string) {
    this.worker.postMessage(command);
  }

  /** 条件に合う行が来るまで待つ。来た行は onLine にも渡す */
  private waitFor(
    match: (line: string) => boolean,
    { timeoutMs, onLine }: { timeoutMs?: number; onLine?: LineHandler } = {},
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const arm = () => {
        if (timeoutMs === undefined) return;
        const start = Date.now();
        timer = setTimeout(() => {
          // ページが隠れていたあいだを含むなら、待ち直す（エンジンは止まっていただけ）
          if (hiddenSince(start)) {
            arm();
            return;
          }
          this.handler = null;
          reject(new Error("エンジンの応答がありません"));
        }, timeoutMs);
      };
      arm();
      this.handler = (line) => {
        if (line === "\u0000fail") {
          clearTimeout(timer);
          this.handler = null;
          reject(this.failure ?? new Error("エンジンが止まりました"));
          return;
        }
        onLine?.(line);
        if (!match(line)) return;
        clearTimeout(timer);
        this.handler = null;
        resolve(line);
      };
    });
  }

  /**
   * 評価関数を渡して起動し、`usi` → オプション → `isready` まで済ませる。
   * script は Worker が読むエンジンの JS（1 スレッド版かスレッド版）
   */
  async start(
    wasm: ArrayBuffer,
    files: Record<string, ArrayBuffer>,
    { script, options }: { script: string; options: Record<string, string> },
  ): Promise<void> {
    const ready = this.waitFor((l) => l === "\u0000ready", { timeoutMs: START_TIMEOUT_MS });
    this.worker.postMessage({ type: "init", wasm, files, script }, [wasm, ...Object.values(files)]);
    await ready;
    const usiok = this.waitFor((l) => l === "usiok", { timeoutMs: START_TIMEOUT_MS });
    this.send("usi");
    await usiok;
    for (const [name, value] of Object.entries(options)) {
      this.send(`setoption name ${name} value ${value}`);
    }
    const readyok = this.waitFor((l) => l === "readyok", { timeoutMs: START_TIMEOUT_MS });
    this.send("isready");
    await readyok;
    // 読み込み終えた評価関数のファイルを Worker の仮想ファイルシステムから消して、メモリーを空ける
    // （エンジンが重みを読み直すのは EvalDir・EvalFile を変えたときだけ。置換表を変える setHash では読み直さない）
    this.worker.postMessage({ type: "drop-eval" });
    this.send("usinewgame");
  }

  search(
    position: string,
    movetimeMs: number,
    onInfo?: (info: UsiInfo) => void,
  ): Promise<SearchResult> {
    const run = async () => {
      const collector = new SearchCollector();
      let result: SearchResult | null = null;
      const done = this.waitFor((line) => (result = collector.finish(line)) !== null, {
        // 時間を大きく過ぎても返事がなければ、止まったとみなす
        timeoutMs: movetimeMs + START_TIMEOUT_MS,
        onLine: (line) => {
          const info = collector.feed(line);
          if (info) onInfo?.(info);
        },
      });
      this.send(position);
      this.send(`go movetime ${movetimeMs}`);
      await done;
      return result as unknown as SearchResult;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  stop(): void {
    this.send("stop");
  }

  /** 置換表の大きさを変える（探索の順番に並べて、探索していないときに行う。中身は消える） */
  setHash(hashMb: number): Promise<void> {
    const run = async () => {
      const readyok = this.waitFor((l) => l === "readyok", { timeoutMs: START_TIMEOUT_MS });
      this.send(`setoption name USI_Hash value ${hashMb}`);
      this.send("isready");
      await readyok;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /**
   * 1 スレッド版は探索中にメッセージを受け取れないので、stop が効くのはスレッド版のとき。
   * スレッド版は Threads が 1 でも探索を別のスレッド（pthread）で行うので、Worker は stop を受け取れる
   */
  get stopsEarly(): boolean {
    return this.threadedBuild;
  }

  /** Worker を止める。待っている探索は、すぐエラーで返す（止まったときの知らせ onFailure は呼ばない） */
  dispose(): void {
    this.failure ??= new Error("エンジンを止めました");
    const handler = this.handler;
    this.handler = null;
    handler?.("\u0000fail");
    this.worker.terminate();
  }
}

function isMessage<T extends "error" | "ready">(
  data: unknown,
  type: T,
): data is { type: T; message: string } {
  return typeof data === "object" && data !== null && (data as { type?: unknown }).type === type;
}
