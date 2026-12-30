/**
 * 詳細ページの解析の状態（エンジンの読み込み・全体の解析・今の局面の解析・ブラウザへの保存）。
 * エンジンは「解析する」を押したときに初めて読み込む（engine.ts も、そのときに読み込む）。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { KifRecord } from "../shogi/kif";
import type { Replay } from "../shogi/replay";
import { usiMoves, usiPosition } from "../shogi/usi";
import type { Side } from "../shogi/types";
import {
  CACHE_FORMAT,
  isUsable,
  loadCached,
  loadLatestForGame,
  saveCached,
  type CachedAnalysis,
} from "./cache";
import type { LoadProgress, UsiEngine } from "./engine";
import {
  AnalysisRunner,
  PASS_MOVETIME_MS,
  targetKey,
  type CurrentEval,
  type CurrentTarget,
  type PositionEval,
  type RunnerSnapshot,
} from "./runner";

/** 手数を動かしてから今の局面を読み始めるまでの待ち時間（続けて動かしている間は読まない） */
const CURRENT_DEBOUNCE_MS = 150;
/** エンジンが止まったときに黙って起動し直すのは、この時間に 1 回まで */
const AUTO_RESTART_WINDOW_MS = 5 * 60 * 1000;

export type EngineState =
  | { status: "idle" }
  | { status: "loading"; progress: LoadProgress | null }
  | { status: "ready"; label: string }
  | { status: "error"; message: string };

export type AnalysisView = {
  engine: EngineState;
  /** 全体の解析の結果（evals[n] は n 手指したあとの局面）。何もなければ null */
  evals: (PositionEval | null)[] | null;
  /** 長く読んだ結果（今の局面の解析・悪手の確かめ）。何もなければ null */
  deep: (PositionEval | null)[] | null;
  passRunning: boolean;
  /** 悪手を確かめている途中なら、その進み具合 */
  verifying: RunnerSnapshot["verifying"];
  /** 今の局面の解析 */
  current: CurrentEval | null;
  /** sides[n] は n 手指したあとの局面の手番 */
  sides: Side[];
  /** moves[n] は n 手目の指し手（USI。moves[0] は null） */
  moves: (string | null)[];
  /**
   * 解析中だが、今は読むものがないか（今の局面を上限まで読み終え、全体の解析もしていない）。
   * 別の局面に移ると、また読む
   */
  resting: boolean;
  /** 全体の解析で 1 局面に使う時間（見せている結果のもの。まだ何もなければ、これから読む時間） */
  passMs: number;
  start: () => void;
  /** 全体の解析を、1 局面 ms ずつで初めから読み直す（エンジンがまだなら読み込む） */
  reanalyze: (ms: number) => void;
  stopPass: () => void;
  /** 解析をすべて止めて、エンジンを捨てる（それまでの結果は残す。次に start で読み込み直す） */
  stop: () => void;
};

export function useAnalysis({
  gameId,
  movesHash,
  record,
  replay,
  target,
  passMovetimeMs = PASS_MOVETIME_MS,
}: {
  gameId: string;
  movesHash: string;
  record: KifRecord | null;
  replay: Replay | null;
  /** 今の局面の解析で読む局面（本譜の手数か、分岐・編集した局面）。null なら読まない */
  target: CurrentTarget | null;
  /** これから全体の解析をするときに、1 局面に使う時間（前の結果があれば、その時間で続ける） */
  passMovetimeMs?: number;
}): AnalysisView {
  const [engine, setEngine] = useState<EngineState>({ status: "idle" });
  const [snapshot, setSnapshot] = useState<RunnerSnapshot | null>(null);
  const [cached, setCached] = useState<CachedAnalysis | null>(null);
  const runnerRef = useRef<AnalysisRunner | null>(null);
  const engineRef = useRef<UsiEngine | null>(null);
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);
  const currentKey = target ? targetKey(target) : null;

  const game = useMemo(() => {
    if (!record || !replay) return null;
    const positions = replay.frames.map((_, n) => usiPosition(record, n));
    // 手番は局面から決める（駒落ちは後手から指す）
    const sides = replay.frames.map((f) => f.toMove);
    const moves = [null, ...usiMoves(record)].slice(0, positions.length);
    return { positions, sides, moves };
  }, [record, replay]);

  // 前に解析した結果があれば、エンジンを読み込まずに見せる
  useEffect(() => {
    if (!game) return;
    let cancelled = false;
    loadLatestForGame({
      gameId,
      movesHash,
      positions: game.positions.length,
    })
      .then((r) => {
        if (!cancelled && r) setCached(r);
      })
      .catch(() => {
        // 読めなければ、保存した結果がないものとして扱う
      });
    return () => {
      cancelled = true;
    };
  }, [game, gameId, movesHash]);

  /** 最後に黙って起動し直した時刻（何度も止まるときは、起動し直さずにエラーを出す） */
  const lastAutoRestartRef = useRef(0);
  const restartPendingRef = useRef(false);
  /** 読み込み中のエンジンを止める合図。対局を離れたり失敗したりしたら止める */
  const loadAbortRef = useRef<AbortController | null>(null);

  /** エンジンを止めて捨てる（次に「解析する」を押したら読み込み直す） */
  const shutdown = () => {
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    runnerRef.current?.dispose();
    engineRef.current?.dispose();
    runnerRef.current = null;
    engineRef.current = null;
  };

  // 対局を離れたら、エンジンを止める
  useEffect(() => shutdown, []);

  // 局面が変わったら、少し待ってから今の局面を読む（対象は key で見分ける）
  useEffect(() => {
    const runner = runnerRef.current;
    if (!runner) return;
    const timer = setTimeout(() => runner.setCurrent(targetRef.current), CURRENT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [currentKey, engine.status]);

  // 全体の解析で 1 局面に使う時間。前の結果があればその時間で続け、なければ選んだ時間で読む
  const passMs = snapshot?.passMs ?? cached?.movetimeMs ?? passMovetimeMs;
  const passMsRef = useRef(passMs);
  useEffect(() => {
    passMsRef.current = passMs;
  });
  /** 読み込んだら、全体の解析をこの時間で初めから読み直す（読み込む前に「解析し直す」を押したとき） */
  const restartMsRef = useRef<number | null>(null);

  const start = (restarting = false) => {
    if (!game) return;
    if (runnerRef.current) {
      runnerRef.current.startPass();
      return;
    }
    if (engine.status === "loading" && !restarting) return;
    setEngine({ status: "loading", progress: null });
    const abort = new AbortController();
    loadAbortRef.current = abort;
    void (async () => {
      try {
        // サーバーで描くときは押せないが、エンジンのコードをサーバーの束に入れないよう明示しておく
        if (import.meta.env.SSR) return;
        const { loadEngine, engineLabel } = await import("./engine");
        const usi = await loadEngine({
          onProgress: (progress) => setEngine({ status: "loading", progress }),
          signal: abort.signal,
        });
        // 読み込みのあいだに対局を離れたら、エンジンを捨てて何もしない
        if (abort.signal.aborted) {
          usi.dispose();
          return;
        }
        engineRef.current = usi;
        const { manifest } = usi;
        const label = engineLabel(manifest);
        const base = { gameId, engineId: manifest.engine.id, evalId: manifest.eval.id };
        const startMs = passMsRef.current;
        const saved = await loadCached({ ...base, movetimeMs: startMs }).catch(() => undefined);
        if (abort.signal.aborted) return;
        const usable = isUsable(saved, { movesHash, positions: game.positions.length });
        const runner = new AnalysisRunner(usi, game, {
          passMovetimeMs: startMs,
          initial: usable ? saved.evals : undefined,
          initialDeep: usable ? saved.deep : undefined,
          initialDeepMs: usable ? saved.deepMs : undefined,
          onChange: setSnapshot,
          onProgress: ({ passMs: ms, evals, deep, deepMs, complete }) => {
            const r: CachedAnalysis = {
              ...base,
              movetimeMs: ms,
              format: CACHE_FORMAT,
              movesHash,
              engineLabel: label,
              evals,
              deep,
              deepMs,
              complete,
              updatedAt: Date.now(),
            };
            setCached(r);
            saveCached(r).catch(() => {
              // 保存できなくても解析は続ける（次に開いたときに読み直すだけ）
            });
          },
          onError: (e) => fail(e),
        });
        usi.onFailure((e) => fail(e));
        runnerRef.current = runner;
        const restartMs = restartMsRef.current;
        restartMsRef.current = null;
        if (restartMs !== null) runner.restartPass(restartMs);
        setSnapshot(runner.snapshot());
        // 画面には、スレッド版で動いているときのスレッドの数も出す（保存する名前には入れない）
        setEngine({ status: "ready", label: engineLabel(manifest, usi.threads) });
        runner.startPass();
        runner.setCurrent(targetRef.current);
      } catch (e) {
        if (!abort.signal.aborted) fail(e);
      }
    })();
  };

  const fail = (e: unknown) => {
    // 起動し直しを予約したあとに届いた、同じ止まり方の 2 回目の知らせ（ランナーの onError と onFailure）は無視する
    if (restartPendingRef.current) return;
    const wasReady = engineRef.current !== null && runnerRef.current !== null;
    shutdown();
    setSnapshot((s) => s && { ...s, passRunning: false, current: null });
    // 動いていたエンジンが止まったとき（iPhone で裏に回したあとに止められた、など）は、
    // 「解析中」のまま 1 回だけ黙って起動し直す（AUTO_RESTART_WINDOW_MS のあいだに 2 回止まったらエラーを出す）
    const now = Date.now();
    if (wasReady && now - lastAutoRestartRef.current > AUTO_RESTART_WINDOW_MS) {
      lastAutoRestartRef.current = now;
      setEngine({ status: "loading", progress: null });
      // 状態を描き直してから（start が新しい状態を見るように）起動し直す
      restartPendingRef.current = true;
      setTimeout(() => {
        restartPendingRef.current = false;
        startRef.current(true);
      }, 0);
      return;
    }
    setEngine({ status: "error", message: errorMessage(e) });
  };

  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });

  const stopPass = () => runnerRef.current?.stopPass();

  const reanalyze = (ms: number) => {
    if (runnerRef.current) {
      runnerRef.current.restartPass(ms);
      return;
    }
    restartMsRef.current = ms;
    start();
  };

  const stop = () => {
    shutdown();
    setSnapshot((s) => s && { ...s, passRunning: false, verifying: null, current: null });
    setEngine({ status: "idle" });
  };

  const fromRunner =
    snapshot && (snapshot.evals.some((e) => e !== null) || snapshot.deep.some((e) => e !== null));
  const source = fromRunner ? snapshot : (cached ?? snapshot);
  return {
    engine,
    evals: source?.evals ?? null,
    deep: source?.deep ?? null,
    passRunning: snapshot?.passRunning ?? false,
    resting:
      engine.status === "ready" &&
      snapshot !== null &&
      !snapshot.passRunning &&
      (snapshot.current === null || snapshot.current.final),
    passMs,
    verifying: snapshot?.verifying ?? null,
    current: snapshot?.current ?? null,
    sides: game?.sides ?? [],
    moves: game?.moves ?? [],
    start: () => start(),
    reanalyze,
    stopPass,
    stop,
  };
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}
