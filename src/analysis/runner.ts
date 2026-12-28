/**
 * 解析の順番を決める。エンジンは 1 つなので、探索は 1 つずつ行う。
 *
 * - 全体の解析（「解析する」）: 開始局面から順に、1 局面 PASS_MOVETIME_MS ずつ読む
 * - 今の局面の解析: 盤面の手数が変わったら、その局面を CURRENT_MOVETIME_MS 読む
 *
 * 今の局面の解析を先に行い、空いたら全体の解析を続ける（全体の途中でも、見ている局面の答えを早く出す）。
 * 点数はここで先手から見た値に直す。
 */
import type { Side } from "../shogi/types";
import type { SearchEngine } from "./engine";
import { toSentePov, type Score } from "./score";
import type { SearchResult, UsiInfo } from "./usi";

/** 全体の解析で 1 局面に使う時間（ミリ秒） */
export const PASS_MOVETIME_MS = 200;
/** 今の局面の解析に使う時間（ミリ秒） */
export const CURRENT_MOVETIME_MS = 1000;

/** ある局面の解析結果。点数は先手から見た値 */
export type PositionEval = {
  score: Score | null;
  /** 読み筋（USI の指し手）。最初の手が最善手 */
  pv: string[];
  depth: number | null;
};

export type CurrentEval = {
  ply: number;
  eval: PositionEval | null;
  /** 読み終えたか（false なら読んでいる途中の値） */
  final: boolean;
};

export type RunnerSnapshot = {
  /** 全体の解析の結果。evals[n] は n 手指したあとの局面。まだなら null */
  evals: (PositionEval | null)[];
  passRunning: boolean;
  /** 今の局面の解析。まだ何も読んでいなければ null */
  current: CurrentEval | null;
};

export type RunnerGame = {
  /** positions[n] は n 手指したあとの局面の USI の position コマンド */
  positions: readonly string[];
  /** sides[n] は n 手指したあとの局面の手番 */
  sides: readonly Side[];
};

export type RunnerOptions = {
  passMovetimeMs?: number;
  currentMovetimeMs?: number;
  /** 前に保存した全体の解析の結果（あれば続きから読む） */
  initial?: readonly (PositionEval | null)[];
  onChange: (snapshot: RunnerSnapshot) => void;
  /** 全体の解析で 1 局面読み終えるたびに呼ぶ（保存用） */
  onPassProgress?: (evals: readonly (PositionEval | null)[], complete: boolean) => void;
  onError?: (error: unknown) => void;
};

/** エンジンの結果（手番の側から見た値）を、先手から見た値の PositionEval にする */
export function toPositionEval(
  result: Pick<SearchResult, "score" | "pv" | "depth"> | UsiInfo,
  sideToMove: Side,
): PositionEval {
  return {
    score: result.score && toSentePov(result.score, sideToMove),
    pv: result.pv,
    depth: result.depth,
  };
}

type Job = { kind: "pass" | "current"; ply: number };

export class AnalysisRunner {
  private readonly engine: SearchEngine;
  private readonly game: RunnerGame;
  private readonly opts: RunnerOptions;
  private readonly evals: (PositionEval | null)[];
  /** 今の局面の解析の結果（手数ごと）。同じ局面に戻ったときは読み直さない */
  private readonly currentResults = new Map<number, PositionEval>();
  private passRunning = false;
  private currentPly: number | null = null;
  private current: CurrentEval | null = null;
  private running: Job | null = null;
  private wake: (() => void) | null = null;
  private disposed = false;

  constructor(engine: SearchEngine, game: RunnerGame, opts: RunnerOptions) {
    this.engine = engine;
    this.game = game;
    this.opts = opts;
    const n = game.positions.length;
    this.evals = Array.from({ length: n }, (_, i) => opts.initial?.[i] ?? null);
    void this.loop();
  }

  snapshot(): RunnerSnapshot {
    return { evals: [...this.evals], passRunning: this.passRunning, current: this.current };
  }

  /** 全体の解析を始める（読み終えた局面は飛ばす） */
  startPass(): void {
    if (this.disposed || this.passRunning) return;
    this.passRunning = true;
    this.emit();
    this.kick();
  }

  /** 全体の解析を止める（読んでいる局面は最後まで読む） */
  stopPass(): void {
    if (!this.passRunning) return;
    this.passRunning = false;
    this.emit();
  }

  /** 見ている局面を変える。null なら今の局面の解析をしない */
  setCurrent(ply: number | null): void {
    if (this.disposed) return;
    this.currentPly = ply;
    if (ply === null) {
      this.current = null;
    } else {
      const done = this.currentResults.get(ply);
      this.current = done ? { ply, eval: done, final: true } : { ply, eval: null, final: false };
    }
    // 別の局面を読んでいたら早めに切り上げる（1 スレッド版では時間まで読む）
    if (this.running?.kind === "current" && this.running.ply !== ply) this.engine.stop();
    this.emit();
    this.kick();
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
    const ply = this.currentPly;
    if (ply !== null && !this.currentResults.has(ply)) return { kind: "current", ply };
    if (this.passRunning) {
      const next = this.evals.indexOf(null);
      if (next >= 0) return { kind: "pass", ply: next };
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

  private async run({ kind, ply }: Job) {
    const side = this.game.sides[ply];
    const position = this.game.positions[ply];
    if (kind === "pass") {
      const result = await this.engine.search(
        position,
        this.opts.passMovetimeMs ?? PASS_MOVETIME_MS,
      );
      if (this.disposed) return;
      this.evals[ply] = toPositionEval(result, side);
      const complete = !this.evals.includes(null);
      this.opts.onPassProgress?.([...this.evals], complete);
      this.emit();
      return;
    }
    const result = await this.engine.search(
      position,
      this.opts.currentMovetimeMs ?? CURRENT_MOVETIME_MS,
      (info) => {
        if (this.disposed || this.currentPly !== ply) return;
        this.current = { ply, eval: toPositionEval(info, side), final: false };
        this.emit();
      },
    );
    if (this.disposed) return;
    const value = toPositionEval(result, side);
    this.currentResults.set(ply, value);
    if (this.currentPly === ply) {
      this.current = { ply, eval: value, final: true };
      this.emit();
    }
  }
}
