/**
 * USI のエンジンを子プロセスとして動かす。自分のパソコンだけで使う（Worker には入れない）。
 * 応答がない・落ちたときは EngineError を投げる。
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { parseBestmove, parseInfo, type UsiInfo } from "./usi";

export class EngineError extends Error {
  override name = "EngineError";
}

type Waiter = {
  match: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/** 1 局面の読みの結果（点数はエンジンが返すまま、手番の側から見た値） */
export type SearchResult = {
  /** 最後に届いた、点数のある info（multipv 1 のもの） */
  info: UsiInfo | null;
  /** 最善手。投了（resign）や入玉宣言（win）なら null */
  bestmove: string | null;
};

export type SearchLimit = { byoyomiMs: number; nodes: null } | { byoyomiMs: null; nodes: number };

export class UsiEngine {
  /** `id name` で名乗った名前 */
  name = "";
  /** usi に対して返した option の名前 */
  readonly options = new Set<string>();
  private readonly waiters = new Set<Waiter>();
  private readonly listeners = new Set<(line: string) => void>();
  private exited: string | null = null;
  private readonly stderr: string[] = [];

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    createInterface({ input: child.stdout }).on("line", (line) => this.onLine(line));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      // エラーの説明に添えるため、最後のほうだけ取っておく
      this.stderr.push(chunk);
      if (this.stderr.length > 20) this.stderr.shift();
    });
    child.on("error", (e) => this.fail(`could not run the engine: ${e.message}`));
    child.on("exit", (code, signal) =>
      this.fail(`the engine exited (${signal ?? `code ${String(code)}`})`),
    );
    // 落ちたあとに書き込んでも、プロセスごと止めない
    child.stdin.on("error", () => {});
  }

  /** エンジンを起動して `usi` を送り、`usiok` を待つ */
  static async start(
    path: string,
    { args = [], timeoutMs = 10_000 }: { args?: string[]; timeoutMs?: number } = {},
  ): Promise<UsiEngine> {
    const engine = new UsiEngine(spawn(path, args, { stdio: ["pipe", "pipe", "pipe"] }));
    try {
      engine.send("usi");
      await engine.waitFor(
        (line) => line.trim() === "usiok",
        timeoutMs,
        (line) => {
          const id = /^id name (.+)$/.exec(line.trim());
          if (id) engine.name = id[1];
          const option = /^option name (\S+)/.exec(line.trim());
          if (option) engine.options.add(option[1]);
        },
      );
    } catch (e) {
      engine.kill();
      throw e;
    }
    return engine;
  }

  get alive(): boolean {
    return this.exited === null;
  }

  send(command: string): void {
    if (this.exited) throw new EngineError(this.exited);
    this.child.stdin.write(`${command}\n`);
  }

  /** エンジンが知っている option だけを送る（知らない option はエンジンによっては落ちる） */
  setOptions(options: Readonly<Record<string, string | number | boolean>>): void {
    for (const [name, value] of Object.entries(options)) {
      if (this.options.has(name)) this.send(`setoption name ${name} value ${String(value)}`);
    }
  }

  /** `isready` を送って `readyok` を待つ（評価関数の読み込みに時間がかかる） */
  async ready(timeoutMs = 60_000): Promise<void> {
    this.send("isready");
    await this.waitFor((line) => line.trim() === "readyok", timeoutMs);
  }

  /**
   * position を送って読ませ、bestmove を待つ。
   * 決めた時間を過ぎても返らなければ stop を送り、それでも返らなければ EngineError。
   */
  async search(position: string, limit: SearchLimit, timeoutMs: number): Promise<SearchResult> {
    let info: UsiInfo | null = null;
    this.send(position);
    this.send(
      limit.nodes !== null
        ? `go nodes ${limit.nodes}`
        : `go btime 0 wtime 0 byoyomi ${limit.byoyomiMs}`,
    );
    const collect = (line: string) => {
      const parsed = parseInfo(line);
      if (parsed?.score && (parsed.multipv === null || parsed.multipv === 1)) info = parsed;
    };
    const isBest = (line: string) => parseBestmove(line) !== undefined;
    let line: string;
    try {
      line = await this.waitFor(isBest, timeoutMs, collect);
    } catch (e) {
      if (!(e instanceof TimeoutError) || !this.alive) throw e;
      this.send("stop");
      line = await this.waitFor(isBest, 5_000, collect).catch(() => {
        throw new EngineError(`the engine did not answer within ${timeoutMs}ms`);
      });
    }
    return { info, bestmove: parseBestmove(line)?.move ?? null };
  }

  /** quit を送り、終わらなければ止める */
  async quit(timeoutMs = 3_000): Promise<void> {
    if (!this.alive) return;
    const done = new Promise<void>((resolve) => this.child.once("exit", () => resolve()));
    try {
      this.send("quit");
    } catch {
      return;
    }
    const timer = setTimeout(() => this.kill(), timeoutMs);
    await done;
    clearTimeout(timer);
  }

  kill(): void {
    if (this.alive) this.child.kill("SIGKILL");
  }

  private onLine(line: string) {
    for (const listener of this.listeners) listener(line);
    for (const waiter of this.waiters) {
      if (waiter.match(line)) {
        this.waiters.delete(waiter);
        clearTimeout(waiter.timer);
        waiter.resolve(line);
      }
    }
  }

  private fail(reason: string) {
    if (this.exited) return;
    const detail = this.stderr.join("").trim().split("\n").slice(-3).join(" / ");
    this.exited = detail ? `${reason}: ${detail}` : reason;
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new EngineError(this.exited));
    }
    this.waiters.clear();
  }

  /** match に合う行を待つ。待つあいだの行は onLine にも渡す */
  private waitFor(
    match: (line: string) => boolean,
    timeoutMs: number,
    onLine?: (line: string) => void,
  ): Promise<string> {
    if (this.exited) return Promise.reject(new EngineError(this.exited));
    if (onLine) this.listeners.add(onLine);
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = {
        match,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters.delete(waiter);
          reject(new TimeoutError(`no answer from the engine within ${timeoutMs}ms`));
        }, timeoutMs),
      };
      this.waiters.add(waiter);
    }).finally(() => {
      if (onLine) this.listeners.delete(onLine);
    });
  }
}

class TimeoutError extends EngineError {
  override name = "TimeoutError";
}
