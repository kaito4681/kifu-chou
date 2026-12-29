/**
 * ブラウザの中で動かす将棋エンジン（やねうら王の WebAssembly 版）とのやりとり。
 *
 * エンジンは専用の Web Worker（/engine/usi-worker.js）で動かし、USI の文字の行だけでやりとりする。
 * ファイルは「解析する」を押したときに初めて読み込む。サーバー（Cloudflare Worker）では動かさない。
 */
import {
  engineLabel,
  ENGINE_BASE,
  fileUrl,
  manifestSchema,
  requiredFiles,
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

/** エンジンに設定するオプション */
const ENGINE_OPTIONS: Record<string, string> = {
  USI_Hash: "16",
  Threads: "1",
  EvalDir: "/eval",
  BookFile: "no_book",
  // 探索の途中の読みも毎回出す（グラフと読み筋を早めに見せる）
  PvInterval: "0",
  // 時間で打ち切ったときも読み筋を最後まで出す
  ConsiderationMode: "true",
  // 1 手の時間は go movetime で決めるので、通信の遅れの分を引かない
  NetworkDelay: "0",
  NetworkDelay2: "0",
  MinimumThinkingTime: "1",
};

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
 * エンジンと評価関数を読み込み、USI で使える状態にする。
 * WebAssembly が使えないブラウザや、読み込みに失敗したときは Error を投げる。
 */
export async function loadEngine({
  onProgress,
  signal,
}: {
  onProgress?: (p: LoadProgress) => void;
  signal?: AbortSignal;
} = {}): Promise<UsiEngine> {
  if (typeof WebAssembly !== "object" || typeof Worker === "undefined") {
    throw new Error("このブラウザは WebAssembly か Web Worker に対応していません");
  }
  const manifest = await fetchManifest(signal);
  const files = requiredFiles(manifest);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  let loaded = 0;
  onProgress?.({ loaded, total });
  const buffers = await Promise.all(
    files.map((file: EngineFile) =>
      fetchBytes(
        fileUrl(file),
        (n) => {
          loaded += n;
          onProgress?.({ loaded: Math.min(loaded, total), total });
        },
        signal,
      ),
    ),
  );
  const [wasm, ...evalFiles] = buffers;
  const workerFile = manifest.files.find((f) => f.name === "usi-worker.js");
  if (!workerFile) throw new Error("manifest.json に usi-worker.js がありません");
  const worker = new Worker(fileUrl(workerFile));
  const engine = new UsiEngine(worker, manifest);
  try {
    await engine.start(
      wasm,
      Object.fromEntries(files.slice(1).map((f, i) => [f.name, evalFiles[i]])),
    );
  } catch (e) {
    engine.dispose();
    throw e;
  }
  return engine;
}

type LineHandler = (line: string) => void;

/** Worker の中のエンジンと、USI の行でやりとりする。 */
export class UsiEngine implements SearchEngine {
  readonly manifest: EngineManifest;
  private readonly worker: Worker;
  private handler: LineHandler | null = null;
  private failure: Error | null = null;
  private failListeners: ((e: Error) => void)[] = [];
  /** 探索を 1 つずつ順に行うための鎖 */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(worker: Worker, manifest: EngineManifest) {
    this.worker = worker;
    this.manifest = manifest;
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

  /** 評価関数を渡して起動し、`usi` → オプション → `isready` まで済ませる */
  async start(wasm: ArrayBuffer, files: Record<string, ArrayBuffer>): Promise<void> {
    const ready = this.waitFor((l) => l === "\u0000ready", { timeoutMs: START_TIMEOUT_MS });
    this.worker.postMessage({ type: "init", wasm, files }, [wasm, ...Object.values(files)]);
    await ready;
    const usiok = this.waitFor((l) => l === "usiok", { timeoutMs: START_TIMEOUT_MS });
    this.send("usi");
    await usiok;
    for (const [name, value] of Object.entries(ENGINE_OPTIONS)) {
      this.send(`setoption name ${name} value ${value}`);
    }
    const readyok = this.waitFor((l) => l === "readyok", { timeoutMs: START_TIMEOUT_MS });
    this.send("isready");
    await readyok;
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

  /** 1 スレッド版は探索中にメッセージを受け取れないので、stop が効くのは 2 スレッド以上のとき */
  get stopsEarly(): boolean {
    return this.manifest.engine.threads > 1;
  }

  dispose(): void {
    this.handler = null;
    this.worker.terminate();
  }
}

function isMessage<T extends "error" | "ready">(
  data: unknown,
  type: T,
): data is { type: T; message: string } {
  return typeof data === "object" && data !== null && (data as { type?: unknown }).type === type;
}
