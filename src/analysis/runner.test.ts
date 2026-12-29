import { describe, expect, it, vi } from "vitest";
import type { SearchEngine } from "./engine";
import { AnalysisRunner, toPositionEval, type RunnerSnapshot } from "./runner";
import type { SearchResult, UsiInfo } from "./usi";

type Call = {
  position: string;
  movetimeMs: number;
  onInfo?: (info: UsiInfo) => void;
  resolve: (r: SearchResult) => void;
  reject: (e: unknown) => void;
};

/** 呼ばれた探索を覚えておき、テストから 1 つずつ終わらせる偽のエンジン */
class FakeEngine implements SearchEngine {
  calls: Call[] = [];
  stopsEarly = true;
  stops = 0;
  search(position: string, movetimeMs: number, onInfo?: (info: UsiInfo) => void) {
    return new Promise<SearchResult>((resolve, reject) => {
      this.calls.push({ position, movetimeMs, onInfo, resolve, reject });
    });
  }
  stop() {
    this.stops++;
  }
  /** 一番古い探索を、手番の側から見た cp で終わらせる */
  async finish(cp: number, pv = ["7g7f"]) {
    const call = this.calls.shift();
    if (!call) throw new Error("no search running");
    call.resolve({
      score: { cp, mate: null },
      pv,
      depth: 10,
      nodes: 100,
      bestmove: pv[0],
    });
    await flush();
    return call;
  }
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

const game = {
  positions: [
    "position startpos",
    "position startpos moves 7g7f",
    "position startpos moves 7g7f 3c3d",
  ],
  sides: ["sente", "gote", "sente"] as const,
  moves: [null, "7g7f", "3c3d"],
};

function setup(options: Partial<ConstructorParameters<typeof AnalysisRunner>[2]> = {}) {
  const engine = new FakeEngine();
  const snapshots: RunnerSnapshot[] = [];
  const runner = new AnalysisRunner(engine, game, {
    onChange: (s) => snapshots.push(s),
    ...options,
  });
  const last = () => snapshots.at(-1);
  return { engine, runner, last };
}

describe("toPositionEval", () => {
  it("converts the side-to-move score to sente's view", () => {
    const result = { score: { cp: 120, mate: null }, pv: ["3c3d"], depth: 8 };
    expect(toPositionEval(result, "gote").score).toEqual({
      cp: -120,
      mate: null,
    });
    expect(toPositionEval(result, "sente").score).toEqual({
      cp: 120,
      mate: null,
    });
    expect(toPositionEval({ ...result, score: { cp: null, mate: 3 } }, "gote").score).toEqual({
      cp: null,
      mate: -3,
    });
  });
});

describe("AnalysisRunner", () => {
  it("analyzes every position in order at the pass time and reports progress", async () => {
    const progress = vi.fn();
    const { engine, runner, last } = setup({ onProgress: progress });
    runner.startPass();
    await flush();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      ["position startpos", 200],
    ]);
    await engine.finish(50);
    await engine.finish(80); // 後手番なので先手から見ると -80
    await engine.finish(10);
    expect(last()?.evals.map((e) => e?.score?.cp)).toEqual([50, -80, 10]);
    expect(last()?.passRunning).toBe(false);
    expect(progress).toHaveBeenCalledTimes(3);
    expect(progress.mock.calls.at(-1)?.[0].complete).toBe(true);
    expect(progress.mock.calls[0][0].complete).toBe(false);
  });

  it("skips positions that were already analyzed", async () => {
    const { engine, runner } = setup({
      initial: [{ score: { cp: 1, mate: null }, pv: [], depth: 1 }, null, null],
    });
    runner.startPass();
    await flush();
    expect(engine.calls[0].position).toBe(game.positions[1]);
  });

  it("runs the current position first, at the current time, then resumes the pass", async () => {
    const { engine, runner, last } = setup();
    runner.startPass();
    await flush();
    runner.setCurrent(2);
    await engine.finish(50); // ply 0 の全体の解析
    expect(engine.calls[0]).toMatchObject({
      position: game.positions[2],
      movetimeMs: 1000,
    });
    engine.calls[0].onInfo?.({
      depth: 5,
      multipv: 1,
      nodes: 1,
      score: { cp: 30, mate: null },
      bound: null,
      pv: ["2g2f"],
    });
    expect(last()?.current).toEqual({
      key: "ply:2",
      ply: 2,
      eval: { score: { cp: 30, mate: null }, pv: ["2g2f"], depth: 5 },
      final: false,
    });
    await engine.finish(40, ["2g2f", "8c8d"]);
    expect(last()?.current).toMatchObject({ ply: 2, final: true });
    expect(last()?.current?.eval?.score).toEqual({ cp: 40, mate: null });
    expect(engine.calls[0]).toMatchObject({
      position: game.positions[1],
      movetimeMs: 200,
    });
  });

  it("does not search the current position again after it is done", async () => {
    const { engine, runner, last } = setup();
    runner.setCurrent(1);
    await flush();
    await engine.finish(100);
    expect(last()?.current?.eval?.score).toEqual({ cp: -100, mate: null });
    runner.setCurrent(0);
    await flush();
    await engine.finish(5);
    runner.setCurrent(1);
    await flush();
    expect(engine.calls).toHaveLength(0);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
  });

  it("reads the current position in chunks up to the depth and shows each chunk", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 3000 });
    runner.setCurrent(1);
    await flush();
    expect((await engine.finish(100)).movetimeMs).toBe(1000);
    expect(last()?.current).toMatchObject({ ply: 1, final: false });
    expect(last()?.current?.eval?.score).toEqual({ cp: -100, mate: null });
    expect(last()?.deep[1]).toBeNull();
    // 区切りは倍にのびる（1 秒 → 2 秒）
    expect((await engine.finish(200)).movetimeMs).toBe(2000);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
    expect(last()?.deep[1]?.score).toEqual({ cp: -200, mate: null });
    expect(engine.calls).toHaveLength(0);
  });

  it("switches to a new position after the running chunk and drops the partial result", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 5000 });
    engine.stopsEarly = false;
    runner.setCurrent(1);
    await flush();
    runner.setCurrent(2);
    await engine.finish(100);
    expect(last()?.deep[1]).toBeNull();
    expect(engine.calls.map((c) => c.position)).toEqual([game.positions[2]]);
  });

  it("searches the current position again for longer when the depth is raised", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 1000 });
    runner.setCurrent(1);
    await flush();
    await engine.finish(100);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
    runner.setCurrentMovetime(2000);
    await flush();
    expect(last()?.current).toMatchObject({ ply: 1, final: false });
    await engine.finish(200);
    await engine.finish(300);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
    expect(last()?.deep[1]?.score).toEqual({ cp: -300, mate: null });
    // 浅くしても、深く読んだ結果を使い、読み直さない
    runner.setCurrentMovetime(1000);
    await flush();
    expect(engine.calls).toHaveLength(0);
  });

  it("follows a depth change in the middle of chunked reading", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 2000 });
    runner.setCurrent(2);
    await flush();
    runner.setCurrentMovetime(4000);
    await engine.finish(10);
    expect((await engine.finish(20)).movetimeMs).toBe(2000);
    expect(last()?.deep[2]).toBeNull();
    expect((await engine.finish(30)).movetimeMs).toBe(1000);
    expect(last()?.deep[2]?.score).toEqual({ cp: 30, mate: null });
    expect(engine.calls).toHaveLength(0);
  });

  it("keeps a deeper earlier result over a shallower later chunk", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 3000 });
    runner.setCurrent(2);
    await flush();
    const deep = engine.calls[0];
    deep?.resolve({
      score: { cp: 50, mate: null },
      pv: ["2g2f"],
      depth: 18,
      nodes: 1,
      bestmove: "2g2f",
    });
    await flush();
    const next = engine.calls.at(-1);
    next?.onInfo?.({
      depth: 9,
      multipv: null,
      nodes: 1,
      score: { cp: 0, mate: null },
      bound: null,
      pv: ["7g7f"],
    } as never);
    expect(last()?.current?.eval?.depth).toBe(18);
    next?.resolve({
      score: { cp: 0, mate: null },
      pv: ["7g7f"],
      depth: 12,
      nodes: 1,
      bestmove: "7g7f",
    });
    await flush();
    expect(last()?.deep[2]).toMatchObject({ depth: 18, pv: ["2g2f"] });
  });

  it("keeps reading the current position until it changes when reading continuously", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: Number.POSITIVE_INFINITY });
    runner.setCurrent(1);
    await flush();
    const times = [];
    for (let i = 0; i < 5; i++) times.push((await engine.finish(100 + i)).movetimeMs);
    expect(times).toEqual([1000, 2000, 4000, 4000, 4000]);
    expect(last()?.current).toMatchObject({ ply: 1, final: false });
    expect(last()?.current?.eval?.score).toEqual({ cp: -104, mate: null });
    expect(engine.calls).toHaveLength(1);
    runner.setCurrent(2);
    await engine.finish(0);
    expect(engine.calls.map((c) => c.position)).toEqual([game.positions[2]]);
  });

  it("searches variation positions again for longer when the depth is raised", async () => {
    const { engine, runner } = setup({ currentMovetimeMs: 1000 });
    const target = {
      kind: "position" as const,
      key: "k1",
      position: "position startpos moves 2g2f",
      side: "gote" as const,
    };
    runner.setCurrent(target);
    await flush();
    await engine.finish(10);
    runner.setCurrentMovetime(2000);
    await flush();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      ["position startpos moves 2g2f", 1000],
    ]);
  });

  it("does not start the next search while paused and continues on resume", async () => {
    const { engine, runner, last } = setup();
    runner.startPass();
    await flush();
    runner.pause();
    await engine.finish(10);
    expect(engine.calls).toHaveLength(0);
    expect(last()?.evals[0]?.score).toEqual({ cp: 10, mate: null });
    runner.resume();
    await flush();
    expect(engine.calls.map((c) => c.position)).toEqual([game.positions[1]]);
  });

  it("drops a partly read current position when paused and reads it again on resume", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 3000 });
    engine.stopsEarly = false;
    runner.setCurrent(1);
    await flush();
    runner.pause();
    await engine.finish(100);
    expect(engine.calls).toHaveLength(0);
    expect(last()?.deep[1]).toBeNull();
    expect(last()?.current?.eval?.score).toEqual({ cp: -100, mate: null });
    runner.resume();
    await flush();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[1], 1000],
    ]);
  });

  it("stops the running current search at once on pause when the engine can stop early", async () => {
    const { engine, runner } = setup({ currentMovetimeMs: 3000 });
    runner.setCurrent(1);
    await flush();
    runner.pause();
    expect(engine.stops).toBe(1);
  });

  it("asks the engine to stop when the position changes and only keeps the latest request", async () => {
    const { engine, runner, last } = setup();
    runner.setCurrent(0);
    await flush();
    runner.setCurrent(1);
    runner.setCurrent(2);
    expect(engine.stops).toBe(2);
    expect(last()?.current).toEqual({
      key: "ply:2",
      ply: 2,
      eval: null,
      final: false,
    });
    await engine.finish(10); // ply 0 の結果（今は見ていない）
    expect(last()?.current).toEqual({
      key: "ply:2",
      ply: 2,
      eval: null,
      final: false,
    });
    expect(engine.calls[0].position).toBe(game.positions[2]);
  });

  it("keeps a full-time result when the engine cannot stop early", async () => {
    const { engine, runner, last } = setup();
    engine.stopsEarly = false;
    runner.setCurrent(0);
    await flush();
    runner.setCurrent(1);
    await engine.finish(10);
    expect(last()?.deep[0]).not.toBeNull();
  });

  it("does not keep a stopped search as a long search result", async () => {
    const { engine, runner, last } = setup();
    runner.setCurrent(0);
    await flush();
    runner.setCurrent(1);
    await engine.finish(10); // ply 0 は途中で止めた読み
    expect(last()?.deep[0]).toBeNull();
    runner.setCurrent(0);
    await engine.finish(20); // ply 1 も途中で止めた読み
    expect(last()?.deep[1]).toBeNull();
    // 戻ってきたら読み直す
    expect(engine.calls[0].position).toBe(game.positions[0]);
  });

  it("searches variation positions by key, keeps them apart from the game and remembers them", async () => {
    const onProgress = vi.fn();
    const { engine, runner, last } = setup({ onProgress });
    const target = {
      kind: "position" as const,
      key: "sfen-a",
      position: "position startpos moves 6g6f",
      side: "gote" as const,
    };
    runner.setCurrent(target);
    await flush();
    expect(engine.calls[0]).toMatchObject({
      position: target.position,
      movetimeMs: 1000,
    });
    expect(last()?.current).toEqual({
      key: "position:sfen-a",
      ply: null,
      eval: null,
      final: false,
    });
    engine.calls[0].onInfo?.({
      depth: 3,
      multipv: 1,
      nodes: 1,
      score: { cp: 80, mate: null },
      bound: null,
      pv: ["3c3d"],
    });
    expect(last()?.current?.eval?.score).toEqual({ cp: -80, mate: null });
    await engine.finish(90, ["3c3d"]);
    expect(last()?.current).toMatchObject({
      key: "position:sfen-a",
      final: true,
    });
    expect(last()?.current?.eval?.score).toEqual({ cp: -90, mate: null });
    // 対局の結果（保存するもの）には入れない
    expect(onProgress).not.toHaveBeenCalled();
    expect(last()?.deep).toEqual([null, null, null]);
    // 戻ってきたら読み直さない
    runner.setCurrent(0);
    await flush();
    await engine.finish(1);
    runner.setCurrent(target);
    await flush();
    expect(engine.calls).toHaveLength(0);
    expect(last()?.current).toMatchObject({
      key: "position:sfen-a",
      final: true,
    });
  });

  it("supersedes a variation search when the target changes", async () => {
    const { engine, runner, last } = setup();
    runner.setCurrent({
      kind: "position",
      key: "a",
      position: "position startpos",
      side: "sente",
    });
    await flush();
    runner.setCurrent({
      kind: "position",
      key: "b",
      position: "position sfen x",
      side: "sente",
    });
    expect(engine.stops).toBe(1);
    await engine.finish(10); // a の結果（今は見ていない）
    expect(last()?.current).toMatchObject({
      key: "position:b",
      eval: null,
      final: false,
    });
    expect(engine.calls[0].position).toBe("position sfen x");
    runner.setCurrent(null);
    expect(engine.stops).toBe(2);
    expect(last()?.current).toBeNull();
  });

  it("does not remember a stopped variation search and searches it again on return", async () => {
    const { engine, runner, last } = setup();
    const a = {
      kind: "position" as const,
      key: "a",
      position: "position startpos",
      side: "sente" as const,
    };
    const b = {
      kind: "position" as const,
      key: "b",
      position: "position sfen x",
      side: "sente" as const,
    };
    runner.setCurrent(a);
    await flush();
    runner.setCurrent(b);
    runner.setCurrent(a); // 止めた読みがまだ返ってきていないうちに戻る
    await engine.finish(10); // a の途中で止めた読み
    // 見ている局面なので出すが、読み終えた扱いにはしない
    expect(last()?.current).toMatchObject({ key: "position:a", final: false });
    expect(last()?.current?.eval?.score).toEqual({ cp: 10, mate: null });
    // 覚えていないので読み直す
    expect(engine.calls[0].position).toBe("position startpos");
    await engine.finish(30);
    expect(last()?.current).toMatchObject({ key: "position:a", final: true });
    expect(last()?.current?.eval?.score).toEqual({ cp: 30, mate: null });
  });

  it("remembers a variation search that ran to time because the engine cannot stop early", async () => {
    const { engine, runner, last } = setup();
    engine.stopsEarly = false;
    const a = {
      kind: "position" as const,
      key: "a",
      position: "position startpos",
      side: "sente" as const,
    };
    runner.setCurrent(a);
    await flush();
    runner.setCurrent(1);
    runner.setCurrent(a);
    await engine.finish(10);
    expect(last()?.current).toMatchObject({ key: "position:a", final: true });
    expect(engine.calls).toHaveLength(0);
  });

  it("re-searches the positions around candidate marks for longer before finishing", async () => {
    const progress = vi.fn();
    const { engine, runner, last } = setup({ onProgress: progress });
    runner.startPass();
    await flush();
    await engine.finish(0, ["2g2f"]); // 最善手は 2g2f（指したのは 7g7f）
    await engine.finish(700, ["8c8d"]); // 先手が 7g7f で -700（悪手の候補）
    await engine.finish(-650, ["2g2f"]);
    expect(last()?.passRunning).toBe(true);
    expect(last()?.verifying).toEqual({ done: 0, total: 2 });
    expect(progress.mock.calls.at(-1)?.[0].complete).toBe(false);
    expect(engine.calls[0]).toMatchObject({
      position: game.positions[0],
      movetimeMs: 1000,
    });
    await engine.finish(0, ["2g2f"]);
    expect(last()?.verifying).toEqual({ done: 1, total: 2 });
    // 長く読むと 1 手目のあとはほぼ互角だった → 候補が消えて確かめ終わる
    await engine.finish(20, ["3c3d"]);
    expect(engine.calls).toHaveLength(0);
    expect(last()?.passRunning).toBe(false);
    expect(last()?.verifying).toBeNull();
    expect(last()?.deep.map((e) => e?.score?.cp ?? null)).toEqual([0, -20, null]);
    expect(progress.mock.calls.at(-1)?.[0].complete).toBe(true);
  });

  it("verifies candidate marks at the fixed time whatever depth is chosen", async () => {
    const { engine, runner } = setup({ currentMovetimeMs: Number.POSITIVE_INFINITY });
    runner.startPass();
    await flush();
    await engine.finish(0, ["2g2f"]);
    await engine.finish(700, ["8c8d"]);
    await engine.finish(-650, ["2g2f"]);
    expect(engine.calls[0]?.movetimeMs).toBe(1000);
  });

  it("stops reading continuously when the position has no move to play", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: Number.POSITIVE_INFINITY });
    runner.setCurrent(1);
    await flush();
    const call = engine.calls.shift();
    call?.resolve({
      score: { cp: null, mate: -1 },
      pv: [],
      depth: 0,
      nodes: 0,
      bestmove: "resign",
    });
    await flush();
    expect(engine.calls).toHaveLength(0);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
  });

  it("keeps showing the current reading while the depth change is read again", async () => {
    const { engine, runner, last } = setup({ currentMovetimeMs: 1000 });
    runner.setCurrent(1);
    await flush();
    await engine.finish(100);
    runner.setCurrentMovetime(2000);
    expect(last()?.current).toMatchObject({ ply: 1, final: false });
    expect(last()?.current?.eval?.score).toEqual({ cp: -100, mate: null });
  });

  it("does not re-search positions already searched as the current position", async () => {
    const deep = { score: { cp: 0, mate: null }, pv: ["2g2f"], depth: 20 };
    const { engine, runner } = setup({
      initial: [
        { score: { cp: 0, mate: null }, pv: [], depth: 1 },
        { score: { cp: -700, mate: null }, pv: [], depth: 1 },
        { score: { cp: -650, mate: null }, pv: [], depth: 1 },
      ],
      initialDeep: [deep, null, null],
    });
    runner.startPass();
    await flush();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[1], 1000],
    ]);
  });

  it("keeps the best move from bestmove when the search printed no pv", () => {
    const result = {
      score: { cp: 10, mate: null },
      pv: [],
      depth: 1,
      bestmove: "7g7f",
    };
    expect(toPositionEval(result, "sente").pv).toEqual(["7g7f"]);
    expect(toPositionEval({ ...result, bestmove: "resign" }, "sente").pv).toEqual([]);
  });

  it("stops and reports errors from the engine", async () => {
    const onError = vi.fn();
    const { engine, runner, last } = setup({ onError });
    runner.startPass();
    await flush();
    engine.calls[0].reject(new Error("boom"));
    await flush();
    expect(onError).toHaveBeenCalledWith(new Error("boom"));
    expect(last()?.passRunning).toBe(false);
  });
});
