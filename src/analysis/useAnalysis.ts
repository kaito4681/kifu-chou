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
import {
  browserInfo,
  hashMb,
  keepEngineCount,
  readEngineCount,
  saveEngineCount,
} from "./engine-config";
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
  /** evals をそれぞれ 1 局面何ミリ秒で読んだか。何もなければ null */
  evalMs: number[] | null;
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
  /** 全体の解析で、今読んでいる時間と、その時間で読み終えた局面の数。読んでいなければ null */
  passStage: { ms: number; done: number } | null;
  /** 並べて読んでいるエンジンの数（エンジンを読み込むまでは null） */
  engines: number | null;
  start: () => void;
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
  /** 全体の解析で 1 局面に使う時間 */
  passMovetimeMs?: number;
}): AnalysisView {
  const [engine, setEngine] = useState<EngineState>({ status: "idle" });
  const [snapshot, setSnapshot] = useState<RunnerSnapshot | null>(null);
  const [cached, setCached] = useState<CachedAnalysis | null>(null);
  const runnerRef = useRef<AnalysisRunner | null>(null);
  const enginesRef = useRef<UsiEngine[]>([]);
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
    for (const e of enginesRef.current) e.dispose();
    runnerRef.current = null;
    enginesRef.current = [];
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

  // 1 局面の時間を変えたら、すぐ合わせる（のばしたら、その時間に満たない局面を読み直す）
  const passMovetimeRef = useRef(passMovetimeMs);
  useEffect(() => {
    passMovetimeRef.current = passMovetimeMs;
    runnerRef.current?.setPassMovetime(passMovetimeMs);
  }, [passMovetimeMs]);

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
        const { loadEngines, engineLabel } = await import("./engine");
        const saved = readEngineCount();
        const { engines: loaded, planned } = await loadEngines({
          onProgress: (progress) => setEngine({ status: "loading", progress }),
          signal: abort.signal,
          maxEngines: saved?.count,
        });
        // 読み込みのあいだに止められたら、自分のエンジンだけを捨てて何もしない
        // （そのあいだに次の起動が始まっていることがあるので、共有の ref には触らない）
        if (abort.signal.aborted) {
          for (const e of loaded) e.dispose();
          return;
        }
        // 起動したエンジンは、失敗したときや対局を離れたときに止められるよう、すぐ覚えておく
        enginesRef.current = loaded;
        // 初めてなら、実際の速さを測って並べる数を決め、多すぎる分は止める（決めた数は覚えておく）
        let engines = loaded;
        // 予定より少なくしか起動できなかった回（メモリーが一時的に足りないなど）の数は覚えない
        const allStarted = loaded.length === planned;
        if (!saved && loaded.length > 2) {
          const { fitEngineCount } = await import("./fit");
          // 最後の局面（詰みで指し手がないことがある）は、速さを測るのに使わない
          const candidates = game.positions.slice(0, -1);
          const step = Math.max(1, Math.floor(candidates.length / 8));
          const samples = candidates.filter((_, i) => i % step === 0);
          // 測っているあいだにエンジンが止まったら、測らずに起動できた数で進める（止まったエンジンはランナーが外す）
          const count = await fitEngineCount(loaded, samples).catch(() => null);
          // 測っているあいだに止められたら、自分のエンジンだけを捨てる（上と同じ）
          if (abort.signal.aborted) {
            for (const e of loaded) e.dispose();
            return;
          }
          if (count !== null && count < loaded.length) {
            for (const e of loaded.slice(count)) e.dispose();
            engines = loaded.slice(0, count);
            enginesRef.current = engines;
            // 減らしたぶん、残ったエンジンの置換表を大きくする
            const hash = hashMb(browserInfo().deviceMemory, count);
            await Promise.all(engines.map((e) => e.setHash(hash)));
          }
          // 測らなかったとき（局面がない棋譜）は覚えない
          if (allStarted && count !== null && samples.length > 0)
            saveEngineCount({ cpus: navigator.hardwareConcurrency, planned, count });
          // 測り直したのに覚えられなかったときだけ、前の数を使い続ける（測らなかったときは何もしない）
          else if (samples.length > 0) keepEngineCount(planned);
        } else if (!saved && allStarted) {
          saveEngineCount({ cpus: navigator.hardwareConcurrency, planned, count: loaded.length });
        } else if (!saved) {
          keepEngineCount(planned);
        }
        const usi = engines[0] as UsiEngine;
        const { manifest } = usi;
        const label = engineLabel(manifest);
        const base = { gameId, engineId: manifest.engine.id, evalId: manifest.eval.id };
        const cachedRecord = await loadCached(base).catch(() => undefined);
        if (abort.signal.aborted) return;
        const usable = isUsable(cachedRecord, { movesHash, positions: game.positions.length });
        const runner = new AnalysisRunner(engines, game, {
          passMovetimeMs: passMovetimeRef.current,
          initial: usable ? cachedRecord.evals : undefined,
          initialEvalMs: usable ? cachedRecord.evalMs : undefined,
          initialDeep: usable ? cachedRecord.deep : undefined,
          initialDeepMs: usable ? cachedRecord.deepMs : undefined,
          onChange: setSnapshot,
          onProgress: ({ evals, evalMs, deep, deepMs, complete }) => {
            const r: CachedAnalysis = {
              ...base,
              format: CACHE_FORMAT,
              movesHash,
              engineLabel: label,
              evals,
              evalMs,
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
          // 2 つ目からのエンジンが止まったら、そのエンジンだけ捨てて、残りで読み続ける
          onEngineLost: (lost) => {
            const e = lost as UsiEngine;
            e.dispose();
            enginesRef.current = enginesRef.current.filter((x) => x !== e);
          },
        });
        // 1 つ目のエンジンが止まったら、解析を止めて起動し直す（2 つ目からはランナーが外す）
        usi.onFailure((err) => fail(err));
        runnerRef.current = runner;
        setSnapshot(runner.snapshot());
        // 画面には、スレッドの数と並べたエンジンの数も出す（保存する名前には入れない）
        const threads = engines.reduce((sum, e) => sum + e.threads, 0);
        setEngine({ status: "ready", label: engineLabel(manifest, threads, engines.length) });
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
    const wasReady = enginesRef.current.length > 0 && runnerRef.current !== null;
    shutdown();
    setSnapshot((s) => s && { ...s, passRunning: false, passMs: null, current: null });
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

  const stop = () => {
    shutdown();
    setSnapshot(
      (s) => s && { ...s, passRunning: false, passMs: null, verifying: null, current: null },
    );
    setEngine({ status: "idle" });
  };

  const fromRunner =
    snapshot && (snapshot.evals.some((e) => e !== null) || snapshot.deep.some((e) => e !== null));
  const source = fromRunner ? snapshot : (cached ?? snapshot);
  return {
    engine,
    evals: source?.evals ?? null,
    deep: source?.deep ?? null,
    evalMs: source?.evalMs ?? null,
    passRunning: snapshot?.passRunning ?? false,
    resting:
      engine.status === "ready" &&
      snapshot !== null &&
      !snapshot.passRunning &&
      (snapshot.current === null || snapshot.current.final),
    passStage:
      snapshot?.passMs != null
        ? {
            ms: snapshot.passMs,
            done: snapshot.evalMs.filter((m) => m >= (snapshot.passMs ?? 0)).length,
          }
        : null,
    engines: snapshot?.engines ?? null,
    verifying: snapshot?.verifying ?? null,
    current: snapshot?.current ?? null,
    sides: game?.sides ?? [],
    moves: game?.moves ?? [],
    start: () => start(),
    stopPass,
    stop,
  };
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}
