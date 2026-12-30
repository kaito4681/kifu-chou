/**
 * 解析の順番を決める。エンジンは 1 つ以上持ち、それぞれ 1 つずつ探索する（複数あれば、別々の局面を並べて読む）。
 *
 * - 全体の解析（「解析する」）: 開始局面から順に、1 局面 passMovetimeMs ずつ読む（既定は PASS_MOVETIME_MS。
 *   PASS_MOVETIMES から選べ、setPassMovetime で変えられる。のばしたら、その時間に満たない局面を読み直す）
 * - 今の局面の解析: 見ている局面を、区切りながら読み続ける。同じ局面は合わせて CURRENT_LIMIT_MS まで読んだら止める
 *   （分岐・編集した局面も読む。その結果は対局の結果と混ぜず、このページを開いている間だけ覚えておく）
 * - 悪手の確かめ: 全体の解析を読み終えたら、印の候補の手の前後の局面を CURRENT_MOVETIME_MS 読み直す（verify.ts）。
 *   全体の解析をその時間以上で読んだときは、全体の解析の結果をそのまま長く読んだ結果（deep）にするので、確かめは要らない
 *
 * 1 つ目のエンジンは、今の局面の解析と全体の解析・確かめを 1 回ずつ交互に読む（見ている局面の答えを早く出しつつ、グラフも進める）。
 * ただし全体の解析の最初の 1 周のあいだは、今の局面は最初の 1 区切りだけ読み、グラフを先にそろえる。
 * 2 つ目からのエンジンは、全体の解析・確かめだけを、ほかのエンジンと重ならない局面で読む。
 * 今の局面の解析と確かめは、結果（deep）を共有する。
 * 点数はここで先手から見た値に直す。
 */
import type { Side } from "../shogi/types";
import type { SearchEngine } from "./engine";
import { toSentePov, type Score } from "./score";
import { USI_MOVE_PATTERN, type SearchResult, type UsiInfo } from "./usi";
import { verificationPlan } from "./verify";

/** 全体の解析で選べる、1 局面に使う時間（ミリ秒） */
export const PASS_MOVETIMES = [1000, 3000, 5000, 10000] as const;
/** 全体の解析で 1 局面に使う時間の既定（ミリ秒） */
export const PASS_MOVETIME_MS = 5000;
/** 悪手の確かめで 1 局面を読む時間（ミリ秒） */
export const CURRENT_MOVETIME_MS = 1000;
/**
 * 今の局面の解析で、同じ局面を読む時間の合計の上限（ミリ秒）。全体の解析で読んだ時間も含める
 * （全体の解析で 5 秒読んだ局面は、残りの 15 秒を読む）。ページが見えないあいだも数える
 */
export const CURRENT_LIMIT_MS = 20_000;
/**
 * 今の局面を区切って読むときの、最初の区切りの長さ。全体の解析の最初の 1 周のあいだは、この長さだけ読む。
 *
 * stop が効くエンジン（スレッド版）は、残りの時間を 1 回の探索で読み、別の局面に移ったら止める
 * （探索は区切るたびに初めから読み直すので、区切ると深くならない）。
 * stop が効かないエンジン（1 スレッド版）は、読んでいる途中で局面を切り替えられないので、区切って読む
 */
export const CHUNK_MS = 1000;
/** stop が効かないエンジンで、区切りをのばす最長の長さ（全体の解析の 5 秒より長く読めるように） */
export const MAX_CHUNK_MS = 8000;

/** stop が効かないエンジンで、今の局面を elapsed ミリ秒読んだあとの、次の区切りの長さ（1 秒 → 2 秒 → 4 秒 → 8 秒 …） */
export function nextChunkMs(elapsed: number): number {
  return Math.min(MAX_CHUNK_MS, Math.max(CHUNK_MS, elapsed + CHUNK_MS));
}

/** ある局面の解析結果。点数は先手から見た値 */
export type PositionEval = {
  score: Score | null;
  /** 読み筋（USI の指し手）。最初の手が最善手 */
  pv: string[];
  depth: number | null;
};

/**
 * 今の局面の解析で読む局面。
 * - ply: 本譜の ply 手指したあとの局面（結果は全体の解析と共有し、保存する）
 * - position: 分岐や編集した局面。key（SFEN など）で見分け、結果は保存しない
 */
export type CurrentTarget =
  | { kind: "ply"; ply: number }
  | {
      kind: "position";
      key: string;
      /** USI の position コマンド */
      position: string;
      /** 手番（点数を先手から見た値に直すのに使う） */
      side: Side;
    };

/** 今の局面の解析の対象を見分ける文字（本譜は `ply:12`、それ以外は対象の key） */
export function targetKey(target: CurrentTarget): string {
  return target.kind === "ply" ? `ply:${target.ply}` : `position:${target.key}`;
}

/** 分岐・編集した局面の結果を覚えておく数（古いものから捨てる） */
const POSITION_CACHE_LIMIT = 500;

export type CurrentEval = {
  /** 読んでいる対象（targetKey） */
  key: string;
  /** 本譜の局面なら手数、分岐・編集した局面なら null */
  ply: number | null;
  eval: PositionEval | null;
  /** 読み終えたか（false なら読んでいる途中の値） */
  final: boolean;
};

export type RunnerSnapshot = {
  /** 全体の解析の結果。evals[n] は n 手指したあとの局面。まだなら null */
  evals: (PositionEval | null)[];
  /** 長く読んだ結果（今の局面の解析・確かめ）。deep[n] は n 手指したあとの局面。まだなら null */
  deep: (PositionEval | null)[];
  /** evals をそれぞれ 1 局面何ミリ秒で読んだか（まだなら 0） */
  evalMs: number[];
  /** 全体の解析で 1 局面に使う時間 */
  passMovetimeMs: number;
  /** 全体の解析で、今読んでいる時間（読み終えていれば null） */
  passMs: number | null;
  /** 並べて読むエンジンの数 */
  engines: number;
  /** 全体の解析（確かめを含む）の途中か */
  passRunning: boolean;
  /** 悪手を確かめている途中なら、確かめに要る局面の数と読み終えた数 */
  verifying: { done: number; total: number } | null;
  /** 今の局面の解析。まだ何も読んでいなければ null */
  current: CurrentEval | null;
};

export type RunnerGame = {
  /** positions[n] は n 手指したあとの局面の USI の position コマンド */
  positions: readonly string[];
  /** sides[n] は n 手指したあとの局面の手番 */
  sides: readonly Side[];
  /** moves[n] は n 手目の指し手（USI。moves[0] は null） */
  moves: readonly (string | null)[];
};

export type RunnerProgress = {
  evals: (PositionEval | null)[];
  evalMs: number[];
  deep: (PositionEval | null)[];
  deepMs: number[];
  complete: boolean;
};

export type RunnerOptions = {
  /** 全体の解析で 1 局面に使う時間（既定は PASS_MOVETIME_MS） */
  passMovetimeMs?: number;
  /** 今の局面の解析で、同じ局面を読む時間の合計の上限 */
  currentLimitMs?: number;
  /** 悪手の確かめで読む時間 */
  verifyMovetimeMs?: number;
  /** 前に保存した全体の解析の結果（あれば続きから読む） */
  initial?: readonly (PositionEval | null)[];
  /** 前に保存した全体の解析の結果を、それぞれ何ミリ秒で読んだか（なければ 1 局面の時間で読んだものとする） */
  initialEvalMs?: readonly (number | null)[];
  /** 前に保存した、長く読んだ結果 */
  initialDeep?: readonly (PositionEval | null)[];
  /** 長く読んだ結果を、それぞれ何ミリ秒読んだか（なければ CURRENT_MOVETIME_MS 読んだものとする） */
  initialDeepMs?: readonly (number | null)[];
  onChange: (snapshot: RunnerSnapshot) => void;
  /**
   * 1 局面読み終えるたびに呼ぶ（保存用）。complete は、全体の解析と悪手の確かめをどちらも終えたか
   */
  onProgress?: (progress: RunnerProgress) => void;
  /** 1 つ目のエンジンが止まった（解析を続けられない） */
  onError?: (error: unknown) => void;
  /** 2 つ目からのエンジンが止まったので外した（残りのエンジンで読み続ける） */
  onEngineLost?: (engine: SearchEngine, error: unknown) => void;
};

/** エンジンの結果（手番の側から見た値）を、先手から見た値の PositionEval にする */
export function toPositionEval(
  result: (Pick<SearchResult, "score" | "pv" | "depth"> & { bestmove?: string }) | UsiInfo,
  sideToMove: Side,
): PositionEval {
  // 読み筋が出なかったときは、bestmove を最善手として残す（最善手と指した手を比べるのに使う）
  const bestmove = "bestmove" in result ? result.bestmove : undefined;
  const pv =
    result.pv.length === 0 && bestmove && USI_MOVE_PATTERN.test(bestmove) ? [bestmove] : result.pv;
  return {
    score: result.score && toSentePov(result.score, sideToMove),
    pv,
    depth: result.depth,
  };
}

type Job =
  | { kind: "pass"; ply: number; ms: number }
  | { kind: "current" | "verify"; ply: number }
  | { kind: "position"; target: Extract<CurrentTarget, { kind: "position" }> };

/** 読んだ結果と、それを合わせて何ミリ秒読んだか */
type Stored = { value: PositionEval | null; ms: number };

/** 1 つのエンジンと、それが今読んでいるもの */
type Slot = {
  engine: SearchEngine;
  running: Job | null;
  /** stop を送った読み。途中で切り上げた浅い結果なので覚えない */
  stopped: Job | null;
  /** 最後に読んだのが今の局面か（1 つ目のエンジンで、今の局面と全体の解析を交互に読むため） */
  lastWasCurrent: boolean;
};

export class AnalysisRunner {
  /** 並べたエンジン。2 つ目からのエンジンが止まったら、そのエンジンだけ外す */
  private slots: Slot[];
  private readonly game: RunnerGame;
  private readonly opts: RunnerOptions;
  private readonly evals: (PositionEval | null)[];
  /** evals をそれぞれ何ミリ秒で読んだか（まだなら 0） */
  private readonly evalMs: number[];
  /** 長く読んだ結果（今の局面の解析と確かめ）。読み途中のものも入れる（deepMs が上限より短い） */
  private readonly deep: (PositionEval | null)[];
  /** deep を合わせて何ミリ秒読んだか（まだなら 0） */
  private readonly deepMs: number[];
  private passRunning = false;
  /** 全体の解析で 1 局面に使う時間。setPassMovetime で変える */
  private passMovetimeMs: number;
  private target: CurrentTarget | null = null;
  /** 分岐・編集した局面を長く読んだ結果（key ごと。保存しない） */
  private readonly positions = new Map<string, Stored>();
  private current: CurrentEval | null = null;
  /** 別の局面に移ったので、交互の順番によらず、次は今の局面を読む */
  private currentFirst = false;
  private waiters: (() => void)[] = [];
  private disposed = false;

  /** engines は 1 つ以上。1 つ目が今の局面を読む */
  constructor(
    engines: SearchEngine | readonly SearchEngine[],
    game: RunnerGame,
    opts: RunnerOptions,
  ) {
    const list = Array.isArray(engines) ? engines : [engines as SearchEngine];
    if (list.length === 0) throw new Error("エンジンがありません");
    this.slots = list.map((engine) => ({
      engine,
      running: null,
      stopped: null,
      lastWasCurrent: false,
    }));
    this.game = game;
    this.opts = opts;
    const n = game.positions.length;
    this.passMovetimeMs = opts.passMovetimeMs ?? PASS_MOVETIME_MS;
    this.evals = Array.from({ length: n }, (_, i) => opts.initial?.[i] ?? null);
    this.evalMs = this.evals.map((e, i) =>
      e ? (opts.initialEvalMs?.[i] ?? this.passMovetimeMs) : 0,
    );
    this.deep = Array.from({ length: n }, (_, i) => opts.initialDeep?.[i] ?? null);
    this.deepMs = this.deep.map((d, i) =>
      d ? (opts.initialDeepMs?.[i] ?? CURRENT_MOVETIME_MS) : 0,
    );
    for (const slot of this.slots) void this.loop(slot);
  }

  private get limitMs() {
    return this.opts.currentLimitMs ?? CURRENT_LIMIT_MS;
  }

  private get verifyMs() {
    return this.opts.verifyMovetimeMs ?? CURRENT_MOVETIME_MS;
  }

  /** 今の局面を読むエンジン（1 つ目） */
  private get primary(): Slot {
    return this.slots[0] as Slot;
  }

  snapshot(): RunnerSnapshot {
    let verifying: RunnerSnapshot["verifying"] = null;
    if (this.passRunning && !this.evals.includes(null)) {
      const { needed, pending } = this.plan();
      if (pending.length > 0)
        verifying = {
          done: needed.length - pending.length,
          total: needed.length,
        };
    }
    return {
      evals: [...this.evals],
      deep: [...this.deep],
      evalMs: [...this.evalMs],
      passMovetimeMs: this.passMovetimeMs,
      passMs: this.passRunning && this.passLeft() ? this.passMovetimeMs : null,
      engines: this.slots.length,
      passRunning: this.passRunning,
      verifying,
      current: this.current,
    };
  }

  private plan() {
    return verificationPlan({
      pass: this.evals,
      deep: this.deep,
      sides: this.game.sides,
      moves: this.game.moves,
    });
  }

  /** 全体の解析を始める（読み終えた局面は飛ばす） */
  startPass(): void {
    if (this.disposed || this.passRunning) return;
    this.passRunning = true;
    this.emit();
    this.kick();
  }

  /**
   * 全体の解析で 1 局面に使う時間を変える。のばしたら、その時間に満たない局面を読み直す
   * （短くしても、それまでに長く読んだ結果は残す）
   */
  setPassMovetime(ms: number): void {
    if (this.disposed || ms === this.passMovetimeMs) return;
    this.passMovetimeMs = ms;
    // 新しい時間より長く読んでいる全体の解析は、止められるなら止める（途中の結果は捨てる）
    for (const slot of this.slots) {
      const running = slot.running;
      if (running?.kind === "pass" && running.ms > ms && slot.engine.stopsEarly) {
        slot.stopped = running;
        slot.engine.stop();
      }
    }
    if (this.passLeft()) this.passRunning = true;
    this.emit();
    this.kick();
  }

  /** 全体の解析で、まだ 1 局面の時間に満たない局面があるか */
  private passLeft(): boolean {
    return this.evalMs.some((m) => m < this.passMovetimeMs);
  }

  /** 全体の解析・確かめで、どれかのエンジンが読んでいる局面 */
  private busyPlies(except: Slot): Set<number> {
    const busy = new Set<number>();
    for (const slot of this.slots) {
      const job = slot.running;
      // 1 つ目のエンジンが今の局面として読んでいる局面も、ほかのエンジンには読ませない
      if (slot !== except && job && job.kind !== "position") busy.add(job.ply);
    }
    return busy;
  }

  /** 全体の解析で次に読む局面（ほかのエンジンが読んでいる局面は飛ばす） */
  private nextPass(busy: Set<number>): { ply: number; ms: number } | null {
    const ms = this.passMovetimeMs;
    const ply = this.evalMs.findIndex((m, i) => m < ms && !busy.has(i));
    return ply >= 0 ? { ply, ms } : null;
  }

  /** 全体の解析を止める（読んでいる局面は最後まで読む） */
  stopPass(): void {
    if (!this.passRunning) return;
    this.passRunning = false;
    this.emit();
  }

  /**
   * 見ている局面を変える。数なら本譜の手数。null なら今の局面の解析をしない
   */
  setCurrent(target: CurrentTarget | number | null): void {
    if (this.disposed) return;
    const next: CurrentTarget | null =
      typeof target === "number" ? { kind: "ply", ply: target } : target;
    const changed =
      (this.target === null ? null : targetKey(this.target)) !==
      (next === null ? null : targetKey(next));
    this.target = next;
    if (changed) this.currentFirst = true;
    if (next === null) {
      this.current = null;
    } else {
      const { value, ms } = this.stored(next);
      this.current = {
        key: targetKey(next),
        ply: next.kind === "ply" ? next.ply : null,
        eval: value,
        final: ms >= this.limitMs,
      };
    }
    // 今の局面は 1 つ目のエンジンが読む。別の局面を読んでいたら早めに切り上げる（1 スレッド版では区切りの時間まで読む）
    const slot = this.primary;
    const running = slot.running;
    const runningKey =
      running?.kind === "current"
        ? `ply:${running.ply}`
        : running?.kind === "position"
          ? targetKey(running.target)
          : null;
    if (runningKey !== null && (next === null || runningKey !== targetKey(next))) {
      // stop が効かないエンジンでは区切りの時間まで読んだ結果が返るので、捨てずに使う
      if (slot.engine.stopsEarly) slot.stopped = running;
      slot.engine.stop();
    } else if (
      changed &&
      running?.kind === "pass" &&
      running.ms > CHUNK_MS &&
      slot.engine.stopsEarly &&
      next !== null &&
      !(next.kind === "ply" && next.ply === running.ply) &&
      this.stored(next).ms < this.limitMs
    ) {
      // 長い時間で読んでいる全体の解析は、移った局面を先に読めるよう切り上げる（その局面はあとで読み直す）。
      // 移った先が、全体の解析で読んでいる局面なら、そのまま読ませる
      slot.stopped = running;
      slot.engine.stop();
    }
    this.emit();
    this.kick();
  }

  /** これまでに読んだ結果と、合わせて読んだ時間 */
  private stored(target: CurrentTarget): Stored {
    if (target.kind === "ply") {
      return { value: this.deep[target.ply] ?? null, ms: this.deepMs[target.ply] ?? 0 };
    }
    return this.positions.get(target.key) ?? { value: null, ms: 0 };
  }

  dispose(): void {
    this.disposed = true;
    this.kick();
  }

  private emit() {
    if (!this.disposed) this.opts.onChange(this.snapshot());
  }

  /** 待っているエンジンをすべて起こす（読むものが増えたかもしれない） */
  private kick() {
    const waiters = this.waiters;
    this.waiters = [];
    for (const wake of waiters) wake();
  }

  private nextJob(slot: Slot): Job | null {
    let pass: Job | null = null;
    if (this.passRunning) {
      const busy = this.busyPlies(slot);
      // 全部の局面を一度読んだら、悪手を確かめる
      const verify = this.evals.includes(null)
        ? undefined
        : this.plan().pending.find((ply) => !busy.has(ply));
      const next = verify === undefined ? this.nextPass(busy) : null;
      if (verify !== undefined) pass = { kind: "verify", ply: verify };
      else if (next) pass = { kind: "pass", ...next };
      else if (
        !this.passLeft() &&
        this.plan().pending.length === 0 &&
        !this.slots.some(
          (s) => s !== slot && (s.running?.kind === "pass" || s.running?.kind === "verify"),
        )
      ) {
        // 読む局面も確かめる局面も残っておらず、ほかのエンジンも読んでいなければ、全体の解析は終わり
        // （1 つ目のエンジンが今の局面を読んでいても待たない。ただし、その局面が全体の解析でまだ読まれて
        // いなかったり、確かめが要ったりするときは、読み終えたあとで 1 つ目のエンジンが読むので終えない）
        this.passRunning = false;
        this.emit();
      }
    }
    if (slot !== this.primary) return pass;

    const target = this.target;
    // 全体の解析の最初の 1 周（全部の局面を一度読む）のあいだは、今の局面は最初の 1 区切りだけ読み、
    // グラフを先にそろえる。そろったら、今の局面の続き（上限まで）を全体の解析と交互に読む
    const firstRound = this.passRunning && this.evals.includes(null);
    const currentLimit = firstRound ? CHUNK_MS : this.limitMs;
    const current: Job | null =
      target && this.stored(target).ms < currentLimit
        ? target.kind === "ply"
          ? { kind: "current", ply: target.ply }
          : { kind: "position", target }
        : null;
    // 今の局面と全体の解析を交互に読む（別の局面に移ったら、今読んでいる 1 回のあとですぐ読む）
    if (current && (!pass || !slot.lastWasCurrent || this.currentFirst)) {
      this.currentFirst = false;
      return current;
    }
    return pass ?? current;
  }

  private async loop(slot: Slot) {
    while (!this.disposed) {
      const job = this.nextJob(slot);
      if (!job) {
        await new Promise<void>((resolve) => this.waiters.push(resolve));
        continue;
      }
      slot.running = job;
      try {
        await this.run(slot, job);
        slot.lastWasCurrent = job.kind === "current" || job.kind === "position";
      } catch (e) {
        if (this.disposed) return;
        if (slot !== this.primary) {
          // 2 つ目からのエンジンが止まったら、そのエンジンだけ外し、読んでいた局面はほかのエンジンが読む
          slot.running = null;
          this.slots = this.slots.filter((s) => s !== slot);
          this.opts.onEngineLost?.(slot.engine, e);
          this.emit();
          this.kick();
          return;
        }
        this.passRunning = false;
        this.emit();
        this.disposed = true;
        this.kick();
        this.opts.onError?.(e);
        return;
      } finally {
        slot.running = null;
      }
      // 読み終えたら、ほかのエンジンにも知らせる（読む局面が空いた・全体の解析が終わった）
      this.kick();
    }
  }

  private progress() {
    const complete =
      !this.evals.includes(null) && this.plan().pending.length === 0 && !this.passLeft();
    this.opts.onProgress?.({
      evals: [...this.evals],
      evalMs: [...this.evalMs],
      deep: [...this.deep],
      deepMs: [...this.deepMs],
      complete,
    });
  }

  /** 長く読んだ結果を、それより長く読んだものなら入れる */
  private keepDeep(ply: number, value: PositionEval, ms: number) {
    if (this.deep[ply] !== null && (this.deepMs[ply] ?? 0) > ms) return;
    this.deep[ply] = value;
    this.deepMs[ply] = ms;
  }

  private async run(slot: Slot, job: Job) {
    if (job.kind === "position") {
      await this.runPosition(slot, job);
      return;
    }
    const { ply } = job;
    const side = this.game.sides[ply];
    const position = this.game.positions[ply];
    if (job.kind === "pass") {
      const { ms } = job;
      const result = await slot.engine.search(position, ms);
      if (this.disposed || this.takeStopped(slot, job)) return;
      const value = toPositionEval(result, side);
      // 前に短い時間で読んでいたら、長く読んだ結果に置き換える
      this.evals[ply] = value;
      this.evalMs[ply] = ms;
      // 確かめと同じだけ長く読んだなら、長く読んだ結果にも使う（確かめで読み直さない）
      if (ms >= this.verifyMs && (this.deepMs[ply] ?? 0) < ms) this.keepDeep(ply, value, ms);
      if (this.isTarget(`ply:${ply}`) && this.deep[ply] === value) {
        this.current = { key: `ply:${ply}`, ply, eval: value, final: ms >= this.limitMs };
      }
      this.progress();
      this.emit();
      return;
    }
    const key = `ply:${ply}`;
    if (job.kind === "verify") {
      const ms = this.verifyMs;
      const value = toPositionEval(await slot.engine.search(position, ms), side);
      if (this.disposed) return;
      // 確かめで短く読んだ結果で、深く読んだ結果を上書きしない
      this.keepDeep(ply, value, ms);
      if (this.isTarget(key) && this.deep[ply] === value) {
        this.current = { key, ply, eval: value, final: ms >= this.limitMs };
      }
      this.progress();
      this.emit();
      return;
    }
    const done = await this.readChunk(
      slot,
      job,
      position,
      side,
      key,
      ply,
      this.stored({ kind: "ply", ply }),
    );
    if (!done) return;
    this.keepDeep(ply, done.value, done.ms);
    // 全体の解析の 1 局面の時間以上読んだなら、全体の解析にもこの結果を使う（同じ局面を 2 度読まない）
    const passMs = this.passMovetimeMs;
    if ((this.evalMs[ply] ?? 0) < passMs && done.ms >= passMs) {
      this.evals[ply] = done.value;
      this.evalMs[ply] = passMs;
    }
    if (this.isTarget(key)) {
      this.current = { key, ply, eval: done.value, final: done.ms >= this.limitMs };
    }
    this.progress();
    this.emit();
  }

  /** job が stop を送った読みだったか（確かめたら忘れる） */
  private takeStopped(slot: Slot, job: Job): boolean {
    const stopped = slot.stopped === job;
    slot.stopped = null;
    return stopped;
  }

  private isTarget(key: string): boolean {
    return this.target !== null && targetKey(this.target) === key;
  }

  /**
   * 今の局面を 1 区切り読む。読んでいるあいだは途中の読みを出す。
   * 読み終えたら、これまでで一番深く読めた結果と、合わせて読んだ時間を返す（stop で切り上げたら null。浅い結果は覚えない）。
   * 指す手がない局面（詰み・宣言勝ちなど）は、読み直しても変わらないので、上限まで読んだことにする
   */
  private async readChunk(
    slot: Slot,
    job: Job,
    position: string,
    side: Side,
    key: string,
    ply: number | null,
    before: Stored,
  ): Promise<{ value: PositionEval; ms: number } | null> {
    // 全体の解析の最初の 1 周のあいだは、最初の区切りだけ読む（グラフを先にそろえる）
    const firstRound = this.passRunning && this.evals.includes(null);
    const remaining = (firstRound ? CHUNK_MS : this.limitMs) - before.ms;
    const ms = slot.engine.stopsEarly ? remaining : Math.min(nextChunkMs(before.ms), remaining);
    // 探索は浅いところから読み直すので、前に読んだ結果（全体の解析の結果を含む）より浅い読みでは置き換えない
    let best = before.value;
    const deeper = (value: PositionEval) => (value.depth ?? 0) >= (best?.depth ?? 0);
    const startedAt = Date.now();
    const result = await slot.engine.search(position, ms, (info) => {
      if (this.disposed || !this.isTarget(key)) return;
      const value = toPositionEval(info, side);
      if (!deeper(value)) return;
      best = value;
      this.current = { key, ply, eval: value, final: false };
      this.emit();
    });
    if (this.disposed) return null;
    const value = toPositionEval(result, side);
    if (this.takeStopped(slot, job)) {
      // 途中で止めても、前より深く読めていたら、その結果と読んだ時間を覚えておく（戻ったら残りの時間を読む）
      const improved =
        best !== null && best !== before.value && (best.depth ?? 0) > (before.value?.depth ?? 0);
      if (this.isTarget(key)) this.current = { key, ply, eval: best ?? value, final: false };
      this.emit();
      if (!improved) return null;
      return { value: best as PositionEval, ms: before.ms + Math.min(ms, Date.now() - startedAt) };
    }
    if (deeper(value)) best = value;
    const total = value.pv.length === 0 ? this.limitMs : before.ms + ms;
    return { value: best ?? value, ms: total };
  }

  /** 分岐・編集した局面を 1 区切り読む（結果はこのページを開いている間だけ覚えておく） */
  private async runPosition(slot: Slot, job: Extract<Job, { kind: "position" }>) {
    const { target } = job;
    const key = targetKey(target);
    const done = await this.readChunk(
      slot,
      job,
      target.position,
      target.side,
      key,
      null,
      this.stored(target),
    );
    if (!done) return;
    // 新しく読んだものを後ろに回す（古いものから捨てる）
    this.positions.delete(target.key);
    this.positions.set(target.key, done);
    if (this.positions.size > POSITION_CACHE_LIMIT) {
      const oldest = this.positions.keys().next().value;
      if (oldest !== undefined) this.positions.delete(oldest);
    }
    if (this.isTarget(key)) {
      this.current = { key, ply: null, eval: done.value, final: done.ms >= this.limitMs };
    }
    this.emit();
  }
}
