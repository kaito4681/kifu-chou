/**
 * 解析の順番を決める。エンジンは 1 つなので、探索は 1 つずつ行う。
 *
 * - 全体の解析（「解析する」）: 開始局面から順に、1 局面 PASS_MOVETIME_MS ずつ読む
 * - 今の局面の解析: 盤面の手数が変わったら、その局面を CURRENT_MOVETIME_MS 読む
 *   （分岐・編集した局面も読む。その結果は対局の結果と混ぜず、このページを開いている間だけ覚えておく）
 *
 * - 悪手の確かめ: 全体の解析を読み終えたら、印の候補の手の前後の局面を CURRENT_MOVETIME_MS 読み直す（verify.ts）
 *
 * 今の局面の解析を先に行い、空いたら全体の解析・確かめを続ける（全体の途中でも、見ている局面の答えを早く出す）。
 * 今の局面の解析と確かめは同じ時間で読むので、結果（deep）を共有する。
 * 点数はここで先手から見た値に直す。
 */
import type { Side } from "../shogi/types";
import type { SearchEngine } from "./engine";
import { toSentePov, type Score } from "./score";
import { USI_MOVE_PATTERN, type SearchResult, type UsiInfo } from "./usi";
import { verificationPlan } from "./verify";

/** 全体の解析で 1 局面に使う時間（ミリ秒） */
export const PASS_MOVETIME_MS = 200;
/** 今の局面の解析に使う時間（ミリ秒） */
export const CURRENT_MOVETIME_MS = 1000;
/**
 * 今の局面は、この長さずつ区切って読む。1 スレッドのエンジンは読んでいる途中に stop を受け取れないので、
 * 長く読むときも別の局面に移ったら、この長さのうちに切り替えられるようにする。
 * 区切っても、読んだ結果はエンジンの置換表に残るので、続けて読むほど深くなる
 */
export const CHUNK_MS = 1000;
/** 区切りは 1 回ごとに倍にのばす（毎回浅いところから読み直すので、短いままだと深くならない）。最長はこの長さ */
export const MAX_CHUNK_MS = 4000;
/** 読みの深さを「読み続ける」にしたときの時間（別の局面に移るまで、区切って読み続ける） */
export const CONTINUOUS_MS = Number.POSITIVE_INFINITY;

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
  /** 長く（CURRENT_MOVETIME_MS）読んだ結果。deep[n] は n 手指したあとの局面。まだなら null */
  deep: (PositionEval | null)[];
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

export type RunnerOptions = {
  passMovetimeMs?: number;
  /** 今の局面を読む時間（読みの深さ）の初めの値。あとから setCurrentMovetime で変えられる */
  currentMovetimeMs?: number;
  /** 悪手の確かめで読む時間。読みの深さによらず決まった時間で読む */
  verifyMovetimeMs?: number;
  /** 前に保存した全体の解析の結果（あれば続きから読む） */
  initial?: readonly (PositionEval | null)[];
  /** 前に保存した、長く読んだ結果 */
  initialDeep?: readonly (PositionEval | null)[];
  onChange: (snapshot: RunnerSnapshot) => void;
  /**
   * 1 局面読み終えるたびに呼ぶ（保存用）。complete は、全体の解析と悪手の確かめをどちらも終えたか
   */
  onProgress?: (progress: {
    evals: (PositionEval | null)[];
    deep: (PositionEval | null)[];
    complete: boolean;
  }) => void;
  onError?: (error: unknown) => void;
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
  | { kind: "pass" | "current" | "verify"; ply: number }
  | { kind: "position"; target: Extract<CurrentTarget, { kind: "position" }> };

export class AnalysisRunner {
  private readonly engine: SearchEngine;
  private readonly game: RunnerGame;
  private readonly opts: RunnerOptions;
  private readonly evals: (PositionEval | null)[];
  /** 長く読んだ結果（今の局面の解析と確かめ）。同じ局面に戻ったときは読み直さない */
  private readonly deep: (PositionEval | null)[];
  private passRunning = false;
  private target: CurrentTarget | null = null;
  /** 分岐・編集した局面を長く読んだ結果（key ごと。保存しない） */
  private readonly positions = new Map<string, PositionEval>();
  /** 今の局面を読む時間（読みの深さ）。setCurrentMovetime で変える */
  private currentMs: number;
  /** 長く読んだ結果を、何ミリ秒読んだものか（今の読みの深さより短ければ、その局面に来たら読み直す） */
  private readonly deepMs: number[];
  private readonly positionMs = new Map<string, number>();
  private current: CurrentEval | null = null;
  private running: Job | null = null;
  private wake: (() => void) | null = null;
  private disposed = false;
  /** 一時停止中か（ページが見えないあいだ）。読んでいる区切りが終わったら、次の読みを始めない */
  private paused = false;
  /** stop を送った読み。途中で切り上げた浅い結果なので、長く読んだ結果（deep）として残さない */
  private stopped: Job | null = null;

  constructor(engine: SearchEngine, game: RunnerGame, opts: RunnerOptions) {
    this.engine = engine;
    this.game = game;
    this.opts = opts;
    const n = game.positions.length;
    this.evals = Array.from({ length: n }, (_, i) => opts.initial?.[i] ?? null);
    this.deep = Array.from({ length: n }, (_, i) => opts.initialDeep?.[i] ?? null);
    this.currentMs = opts.currentMovetimeMs ?? CURRENT_MOVETIME_MS;
    // 保存してあった結果は、ふつうの深さ（CURRENT_MOVETIME_MS）で読んだものとして扱う
    this.deepMs = this.deep.map(() => CURRENT_MOVETIME_MS);
    void this.loop();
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
   * 一時停止する（ページが見えなくなったとき）。読んでいる区切りが終わったら止まり、resume まで次を読まない。
   * 今の局面を区切って読んでいる途中なら、その途中の結果は覚えない（再開したら読み直す）
   */
  pause(): void {
    if (this.disposed || this.paused) return;
    this.paused = true;
    const running = this.running;
    // stop が効くエンジン（スレッド版）なら、今の読みをすぐ切り上げる
    if ((running?.kind === "current" || running?.kind === "position") && this.engine.stopsEarly) {
      this.stopped = running;
      this.engine.stop();
    }
  }

  /** 一時停止をやめて、続きから読む */
  resume(): void {
    if (this.disposed || !this.paused) return;
    this.paused = false;
    this.kick();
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
    this.target = next;
    if (next === null) {
      this.current = null;
    } else {
      const done = this.lookup(next);
      const key = targetKey(next);
      const ply = next.kind === "ply" ? next.ply : null;
      this.current = done
        ? { key, ply, eval: done, final: true }
        : { key, ply, eval: null, final: false };
    }
    // 別の局面を読んでいたら早めに切り上げる（1 スレッド版では時間まで読む）
    const running = this.running;
    const runningKey =
      running?.kind === "current"
        ? `ply:${running.ply}`
        : running?.kind === "position"
          ? targetKey(running.target)
          : null;
    if (runningKey !== null && (next === null || runningKey !== targetKey(next))) {
      // stop が効かないエンジンでは時間まで読んだ結果が返るので、捨てずに使う
      if (this.engine.stopsEarly) this.stopped = running;
      this.engine.stop();
    }
    this.emit();
    this.kick();
  }

  /**
   * 今の局面を読む時間（読みの深さ）を変える。今の局面をまだその深さで読んでいなければ、すぐ読み直す
   */
  setCurrentMovetime(ms: number): void {
    if (this.disposed || ms === this.currentMs) return;
    this.currentMs = ms;
    // 今の局面を区切って読んでいる途中なら、次の区切りから新しい深さに合わせて読み続ける（searchCurrent）
    const shown = this.current;
    if (this.target) this.setCurrent(this.target);
    // 同じ局面を読み直すだけなので、新しい深さの結果が出るまで、今出している読みを残す
    if (shown?.eval && this.current && this.current.key === shown.key && !this.current.eval) {
      this.current = { ...shown, final: false };
      this.emit();
    }
  }

  /** 今の読みの深さ以上に長く読み終えた結果（なければ null） */
  private lookup(target: CurrentTarget): PositionEval | null {
    if (target.kind === "ply") {
      return (this.deepMs[target.ply] ?? 0) >= this.currentMs
        ? (this.deep[target.ply] ?? null)
        : null;
    }
    return (this.positionMs.get(target.key) ?? 0) >= this.currentMs
      ? (this.positions.get(target.key) ?? null)
      : null;
  }

  dispose(): void {
    this.disposed = true;
    this.kick();
  }

  private emit() {
    if (!this.disposed) this.opts.onChange(this.snapshot());
  }

  private kick() {
    const wake = this.wake;
    this.wake = null;
    wake?.();
  }

  private nextJob(): Job | null {
    if (this.paused) return null;
    const target = this.target;
    if (target && !this.lookup(target)) {
      return target.kind === "ply"
        ? { kind: "current", ply: target.ply }
        : { kind: "position", target };
    }
    if (this.passRunning) {
      const next = this.evals.indexOf(null);
      if (next >= 0) return { kind: "pass", ply: next };
      const verify = this.plan().pending[0];
      if (verify !== undefined) return { kind: "verify", ply: verify };
      this.passRunning = false;
      this.emit();
    }
    return null;
  }

  private async loop() {
    while (!this.disposed) {
      const job = this.nextJob();
      if (!job) {
        await new Promise<void>((resolve) => (this.wake = resolve));
        continue;
      }
      this.running = job;
      try {
        await this.run(job);
      } catch (e) {
        this.passRunning = false;
        this.emit();
        this.disposed = true;
        this.opts.onError?.(e);
        return;
      } finally {
        this.running = null;
      }
    }
  }

  private progress() {
    const complete = !this.evals.includes(null) && this.plan().pending.length === 0;
    this.opts.onProgress?.({
      evals: [...this.evals],
      deep: [...this.deep],
      complete,
    });
  }

  private async run(job: Job) {
    if (job.kind === "position") {
      await this.runPosition(job);
      return;
    }
    const { kind, ply } = job;
    const side = this.game.sides[ply];
    const position = this.game.positions[ply];
    if (kind === "pass") {
      const result = await this.engine.search(
        position,
        this.opts.passMovetimeMs ?? PASS_MOVETIME_MS,
      );
      if (this.disposed) return;
      this.evals[ply] = toPositionEval(result, side);
      this.progress();
      this.emit();
      return;
    }
    // 今の局面の解析と確かめ（結果を共有する）
    const key = `ply:${ply}`;
    let value: PositionEval;
    let ms: number;
    if (kind === "verify") {
      // 確かめは、読みの深さによらず決まった時間で読む
      ms = this.opts.verifyMovetimeMs ?? CURRENT_MOVETIME_MS;
      value = toPositionEval(await this.engine.search(position, ms), side);
      if (this.disposed) return;
    } else {
      const done = await this.searchCurrent(job, position, side, key, ply);
      if (!done) return;
      ({ value, ms } = done);
    }
    // 確かめで短く読んだ結果で、深く読んだ結果を上書きしない
    if ((this.deepMs[ply] ?? 0) <= ms || this.deep[ply] === null) {
      this.deep[ply] = value;
      this.deepMs[ply] = ms;
    }
    if (this.isTarget(key)) this.current = { key, ply, eval: value, final: true };
    this.progress();
    this.emit();
  }

  /** job が stop を送った読みだったか（確かめたら忘れる） */
  private takeStopped(job: Job): boolean {
    const stopped = this.stopped === job;
    this.stopped = null;
    return stopped;
  }

  private isTarget(key: string): boolean {
    return this.target !== null && targetKey(this.target) === key;
  }

  /**
   * 今の局面を CHUNK_MS ずつ区切って、読みの深さ（currentMs）まで読む。読んでいるあいだは途中の読みを出す。
   * 読みの深さまで読み終えたら結果を返す（その前に別の局面に移ったら null。途中の浅い結果は覚えない）。
   * 「読み続ける」（CONTINUOUS_MS）なら、別の局面に移るまで読み続ける（null を返す）
   */
  private async searchCurrent(
    job: Job,
    position: string,
    side: Side,
    key: string,
    ply: number | null,
  ): Promise<{ value: PositionEval; ms: number } | null> {
    let elapsed = 0;
    let chunk = CHUNK_MS;
    // これまでで一番深く読めた結果。区切りごとに浅いところから読み直すので、浅い途中の読みでは置き換えない
    let best: PositionEval | null = null;
    const deeper = (value: PositionEval) => (value.depth ?? 0) >= (best?.depth ?? 0);
    for (;;) {
      const ms = Math.min(chunk, this.currentMs - elapsed);
      chunk = Math.min(chunk * 2, MAX_CHUNK_MS);
      const result = await this.engine.search(position, ms, (info) => {
        if (this.disposed || !this.isTarget(key)) return;
        const value = toPositionEval(info, side);
        if (!deeper(value)) return;
        this.current = { key, ply, eval: value, final: false };
        this.emit();
      });
      if (this.disposed) return null;
      const value = toPositionEval(result, side);
      if (this.takeStopped(job)) {
        // 途中で切り上げた浅い結果なので覚えない（またその局面に来たら読み直す）
        if (this.isTarget(key)) this.current = { key, ply, eval: best ?? value, final: false };
        this.emit();
        return null;
      }
      if (deeper(value)) best = value;
      elapsed += ms;
      // 一時停止したら、読みの深さまで読めていない途中の結果は覚えずにやめる（再開したら読み直す）
      if (this.paused && elapsed < this.currentMs) {
        // 止めているあいだも、そこまでで一番深く読めた結果は出しておく
        if (this.isTarget(key)) {
          this.current = { key, ply, eval: best ?? value, final: false };
          this.emit();
        }
        return null;
      }
      // 指す手がない局面（詰み・宣言勝ちなど）は、読み直しても変わらないので、ここで読み終える
      // （「読み続ける」のときに、すぐ返ってくる探索を休みなく繰り返さないように）
      if (value.pv.length === 0)
        return { value: best ?? value, ms: Math.max(elapsed, this.currentMs) };
      // 読みの深さまで読めたら、別の局面に移っていても結果は覚える（時間まで読んだ結果なので）
      if (elapsed >= this.currentMs) return { value: best ?? value, ms: elapsed };
      if (!this.isTarget(key)) return null;
      this.current = { key, ply, eval: best ?? value, final: false };
      this.emit();
    }
  }

  /** 分岐・編集した局面を読む（結果はこのページを開いている間だけ覚えておく） */
  private async runPosition(job: Extract<Job, { kind: "position" }>) {
    const { target } = job;
    const key = targetKey(target);
    const done = await this.searchCurrent(job, target.position, target.side, key, null);
    if (!done) return;
    const { value, ms } = done;
    this.positions.set(target.key, value);
    this.positionMs.set(target.key, ms);
    if (this.positions.size > POSITION_CACHE_LIMIT) {
      const oldest = this.positions.keys().next().value;
      if (oldest !== undefined) {
        this.positions.delete(oldest);
        this.positionMs.delete(oldest);
      }
    }
    if (this.isTarget(key)) this.current = { key, ply: null, eval: value, final: true };
    this.emit();
  }
}
