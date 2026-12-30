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
  // 既定では、全体の解析は 200 ミリ秒の 1 回だけ、今の局面は 1 区切り（1 秒）で読み終える
  const runner = new AnalysisRunner(engine, game, {
    passMovetimeMs: 200,
    currentLimitMs: 1000,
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

  it("reads the current position in chunks up to the limit when the engine cannot stop early", async () => {
    const { engine, runner, last } = setup({ currentLimitMs: 3000 });
    engine.stopsEarly = false;
    runner.setCurrent(1);
    await flush();
    expect((await engine.finish(100)).movetimeMs).toBe(1000);
    expect(last()?.current).toMatchObject({ ply: 1, final: false });
    expect(last()?.current?.eval?.score).toEqual({ cp: -100, mate: null });
    // 読み途中の結果も覚えておく（グラフにも使う）
    expect(last()?.deep[1]?.score).toEqual({ cp: -100, mate: null });
    // 区切りは倍にのびる（1 秒 → 2 秒）
    expect((await engine.finish(200)).movetimeMs).toBe(2000);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
    expect(last()?.deep[1]?.score).toEqual({ cp: -200, mate: null });
    expect(engine.calls).toHaveLength(0);
  });

  it("keeps a deeper earlier result over a shallower later chunk", async () => {
    const { engine, runner, last } = setup({ currentLimitMs: 3000 });
    engine.stopsEarly = false;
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

  it("stops reading the current position when it has no move to play", async () => {
    const { engine, runner, last } = setup({ currentLimitMs: 30_000 });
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

  it("stops reading the same position after the limit in total", async () => {
    const { engine, runner, last } = setup({ currentLimitMs: 30_000 });
    engine.stopsEarly = false;
    runner.setCurrent(1);
    await flush();
    const times = [];
    while (engine.calls.length > 0)
      times.push((await engine.finish(100 + times.length)).movetimeMs);
    expect(times).toEqual([1000, 2000, 4000, 8000, 8000, 7000]);
    expect(times.reduce((a, b) => a + b)).toBe(30_000);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
    expect(last()?.current?.eval?.score).toEqual({ cp: -105, mate: null });
  });

  it("keeps a partly read position and continues from there on return", async () => {
    const { engine, runner, last } = setup({ currentLimitMs: 5000 });
    engine.stopsEarly = false;
    runner.setCurrent(1);
    await flush();
    runner.setCurrent(2);
    await engine.finish(100); // ply 1 の 1 区切り目（stop が効かないので時間まで読んだ）
    expect(last()?.deep[1]?.score).toEqual({ cp: -100, mate: null });
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[2], 1000],
    ]);
    runner.setCurrent(1);
    await engine.finish(0);
    // 戻ってきたら、読んだ 1 秒の続きから読む
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[1], 2000],
    ]);
    await engine.finish(200);
    expect((await engine.finish(300)).movetimeMs).toBe(2000);
    expect(last()?.current).toMatchObject({ ply: 1, final: true });
    expect(engine.calls).toHaveLength(0);
  });

  it("reads only the first chunk of the current position until the first round is done, then the rest", async () => {
    const { engine, runner } = setup({ currentLimitMs: 3000 });
    runner.setCurrent(2);
    runner.startPass();
    await flush();
    const order = [];
    while (engine.calls.length > 0) {
      const call = await engine.finish(10);
      order.push(`${game.positions.indexOf(call.position)}@${call.movetimeMs}`);
    }
    // ply 2 は今の局面の 1 区切り目を全体の解析にも使うので、読み直さない。
    // 1 周目が終わったら、今の局面の残りの時間を 1 回で読む
    expect(order).toEqual(["2@1000", "0@200", "1@200", "2@2000"]);
  });

  it("uses pass results as long results when they are read at least as long as verification", async () => {
    const progress = vi.fn();
    const { engine, runner, last } = setup({ passMovetimeMs: 1000, onProgress: progress });
    runner.startPass();
    await flush();
    await engine.finish(0, ["2g2f"]);
    await engine.finish(700, ["8c8d"]); // 悪手の候補になる手でも
    await engine.finish(-650, ["2g2f"]);
    // 読み直さずに終わる
    expect(engine.calls).toHaveLength(0);
    expect(last()?.passRunning).toBe(false);
    expect(last()?.deep.map((e) => e?.score?.cp ?? null)).toEqual([0, -700, -650]);
    expect(progress.mock.calls.at(-1)?.[0]).toMatchObject({
      evalMs: [1000, 1000, 1000],
      deepMs: [1000, 1000, 1000],
      complete: true,
    });
  });

  it("cuts a long pass read short when the position changes, and reads that position again later", async () => {
    const { engine, runner, last } = setup({ passMovetimeMs: 2000, currentLimitMs: 1000 });
    runner.startPass();
    await flush();
    expect(engine.calls.map((c) => c.movetimeMs)).toEqual([2000]);
    runner.setCurrent(2);
    expect(engine.stops).toBe(1);
    await engine.finish(99); // 切り上げた全体の解析（捨てる）
    expect(last()?.evals[0]).toBeNull();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[2], 1000],
    ]);
    await engine.finish(10);
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[0], 2000],
    ]);
  });

  it("does not cut a pass read short when the new position is already read to the limit", async () => {
    const done = { score: { cp: 1, mate: null }, pv: ["7g7f"], depth: 1 };
    const { engine, runner } = setup({
      passMovetimeMs: 2000,
      currentLimitMs: 1000,
      initialDeep: [null, null, done],
      initialDeepMs: [0, 0, 1000],
    });
    runner.startPass();
    await flush();
    runner.setCurrent(2);
    expect(engine.stops).toBe(0);
  });

  it("reads the new position right after a stopped current read, before the pass", async () => {
    const { engine, runner } = setup({ currentLimitMs: 3000 });
    runner.setCurrent(1);
    runner.startPass();
    await flush();
    expect(engine.calls[0].position).toBe(game.positions[1]);
    runner.setCurrent(2);
    await engine.finish(99); // 切り上げた ply 1 の読み
    expect(engine.calls.map((c) => c.position)).toEqual([game.positions[2]]);
  });

  it("keeps a long pass read when the target does not change or moves to the position being read", async () => {
    const { engine, runner } = setup({ passMovetimeMs: 2000, currentLimitMs: 1000 });
    runner.startPass();
    await flush();
    runner.setCurrent(0); // 全体の解析が読んでいる局面
    runner.setCurrent(0); // 同じ対象をもう一度
    expect(engine.stops).toBe(0);
  });

  it("keeps a long pass read when the same target is set again", async () => {
    const { engine, runner } = setup({ passMovetimeMs: 2000, currentLimitMs: 3000 });
    runner.setCurrent(2);
    runner.startPass();
    await flush();
    await engine.finish(10); // ply 2 の 1 区切り目
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[0], 2000],
    ]);
    runner.setCurrent(2); // 150 ミリ秒の待ちのあいだに戻ってきたなど、同じ対象をもう一度
    expect(engine.stops).toBe(0);
  });

  it("continues from saved results read at shorter times", async () => {
    const saved = { score: { cp: 1, mate: null }, pv: [], depth: 1 };
    const { engine, runner } = setup({
      passMovetimeMs: 400,
      initial: [saved, saved, saved],
      initialEvalMs: [400, 200, 200],
    });
    runner.startPass();
    await flush();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([[game.positions[1], 400]]);
  });

  it("re-reads positions read at a shorter time when the time is raised, and stops a longer read when lowered", async () => {
    const { engine, runner, last } = setup({ passMovetimeMs: 200 });
    runner.startPass();
    await flush();
    for (const cp of [10, 20, 30]) await engine.finish(cp);
    expect(last()?.passRunning).toBe(false);
    runner.setPassMovetime(400);
    await flush();
    expect(last()).toMatchObject({ passRunning: true, passMs: 400 });
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([[game.positions[0], 400]]);
    runner.setPassMovetime(200);
    expect(engine.stops).toBe(1);
    await engine.finish(99); // 止めた読み（捨てる）
    expect(last()?.evals[0]?.score).toEqual({ cp: 10, mate: null });
    expect(last()?.passRunning).toBe(false);
    expect(engine.calls).toHaveLength(0);
  });

  it("reads different positions on several engines and finishes when all of them are done", async () => {
    const a = new FakeEngine();
    const b = new FakeEngine();
    const snapshots: RunnerSnapshot[] = [];
    const runner = new AnalysisRunner([a, b], game, {
      passMovetimeMs: 200,
      currentLimitMs: 1000,
      onChange: (s) => snapshots.push(s),
    });
    runner.startPass();
    await flush();
    expect(a.calls.map((c) => c.position)).toEqual([game.positions[0]]);
    expect(b.calls.map((c) => c.position)).toEqual([game.positions[1]]);
    await a.finish(10);
    expect(a.calls.map((c) => c.position)).toEqual([game.positions[2]]);
    await a.finish(30);
    // b がまだ読んでいるので、全体の解析は終わっていない
    expect(snapshots.at(-1)).toMatchObject({ passRunning: true, engines: 2 });
    expect(a.calls).toHaveLength(0);
    await b.finish(20);
    expect(snapshots.at(-1)?.passRunning).toBe(false);
    expect(snapshots.at(-1)?.evals.map((e) => e?.score?.cp)).toEqual([10, -20, 30]);
  });

  it("drops a helper engine that stops and keeps reading on the others", async () => {
    const a = new FakeEngine();
    const b = new FakeEngine();
    const lost = vi.fn();
    const onError = vi.fn();
    const snapshots: RunnerSnapshot[] = [];
    const runner = new AnalysisRunner([a, b], game, {
      passMovetimeMs: 200,
      currentLimitMs: 1000,
      onChange: (s) => snapshots.push(s),
      onEngineLost: lost,
      onError,
    });
    runner.startPass();
    await flush();
    expect(b.calls.map((c) => c.position)).toEqual([game.positions[1]]);
    b.calls.shift()?.reject(new Error("worker died"));
    await flush();
    expect(lost).toHaveBeenCalledWith(b, expect.any(Error));
    expect(onError).not.toHaveBeenCalled();
    expect(snapshots.at(-1)?.engines).toBe(1);
    // 止まったエンジンが読んでいた局面は、残ったエンジンが読む
    await a.finish(10);
    expect(a.calls.map((c) => c.position)).toEqual([game.positions[1]]);
  });

  it("does not let another engine read the position the first engine reads as the current one", async () => {
    const a = new FakeEngine();
    const b = new FakeEngine();
    const runner = new AnalysisRunner([a, b], game, {
      passMovetimeMs: 200,
      currentLimitMs: 1000,
      onChange: () => {},
    });
    runner.setCurrent(0);
    await flush();
    runner.startPass();
    await flush();
    expect(a.calls.map((c) => c.position)).toEqual([game.positions[0]]);
    expect(b.calls.map((c) => c.position)).toEqual([game.positions[1]]);
  });

  it("finishes the pass without waiting for the current-position read on the first engine", async () => {
    const a = new FakeEngine();
    const b = new FakeEngine();
    const snapshots: RunnerSnapshot[] = [];
    const runner = new AnalysisRunner([a, b], game, {
      passMovetimeMs: 200,
      currentLimitMs: 5000,
      initial: [{ score: { cp: 1, mate: null }, pv: ["7g7f"], depth: 1 }, null, null],
      initialEvalMs: [200, 0, 0],
      onChange: (s) => snapshots.push(s),
    });
    runner.setCurrent(0);
    runner.startPass();
    await flush();
    // a は今の局面（ply 0）を読み、b が全体の解析（ply 1・2）を読む
    expect(a.calls.map((c) => c.position)).toEqual([game.positions[0]]);
    await b.finish(10);
    await b.finish(20);
    // a が今の局面を読んでいても、全体の解析は終わっている
    expect(a.calls).toHaveLength(1);
    expect(snapshots.at(-1)?.passRunning).toBe(false);
  });

  it("does not finish the pass while the position read as the current one still needs a pass read", async () => {
    const a = new FakeEngine();
    const b = new FakeEngine();
    const snapshots: RunnerSnapshot[] = [];
    const runner = new AnalysisRunner([a, b], game, {
      passMovetimeMs: 5000,
      currentLimitMs: 20_000,
      onChange: (s) => snapshots.push(s),
    });
    runner.setCurrent(2);
    runner.startPass();
    await flush();
    // a は今の局面（ply 2）を 1 秒だけ読み、b が ply 0・1 を読む
    expect(a.calls.map((c) => [c.position, c.movetimeMs])).toEqual([[game.positions[2], 1000]]);
    await b.finish(10);
    await b.finish(20);
    // ply 2 はまだ全体の解析で読んでいないので、終わらない
    expect(snapshots.at(-1)?.passRunning).toBe(true);
    await a.finish(30);
    // 1 秒の結果は 5 秒に届かないので、全体の解析で ply 2 を読む
    expect([...a.calls, ...b.calls].map((c) => [c.position, c.movetimeMs])).toContainEqual([
      game.positions[2],
      5000,
    ]);
  });

  it("reads the current position only on the first engine", async () => {
    const a = new FakeEngine();
    const b = new FakeEngine();
    const runner = new AnalysisRunner([a, b], game, {
      passMovetimeMs: 200,
      currentLimitMs: 1000,
      onChange: () => {},
    });
    runner.setCurrent(1);
    await flush();
    expect(a.calls.map((c) => c.position)).toEqual([game.positions[1]]);
    expect(b.calls).toHaveLength(0);
  });

  it("reads the rest of the limit in one search, starting from the pass result, and keeps only deeper results", async () => {
    const pass = { score: { cp: 5, mate: null }, pv: ["2g2f"], depth: 20 };
    const { engine, runner, last } = setup({
      currentLimitMs: 2000,
      initialDeep: [null, pass, null],
      initialDeepMs: [0, 500, 0],
    });
    runner.setCurrent(1);
    await flush();
    expect(engine.calls.map((c) => [c.position, c.movetimeMs])).toEqual([
      [game.positions[1], 1500],
    ]);
    const info = (depth: number, cp: number) =>
      ({
        depth,
        multipv: null,
        nodes: 1,
        score: { cp, mate: null },
        bound: null,
        pv: ["7g7f"],
      }) as never;
    engine.calls[0]?.onInfo?.(info(12, 99));
    // 全体の解析の結果より浅いので、出さない
    expect(last()?.current?.eval?.depth).toBe(20);
    engine.calls[0]?.onInfo?.(info(22, 40));
    expect(last()?.current?.eval?.depth).toBe(22);
    await engine.finish(40);
    expect(last()?.current).toMatchObject({ final: true });
    expect(last()?.deep[1]?.depth).toBe(22);
  });

  it("keeps a deeper result from a stopped long read and reads the rest on return", async () => {
    const { engine, runner, last } = setup({ currentLimitMs: 3000 });
    runner.setCurrent(1);
    await flush();
    engine.calls[0]?.onInfo?.({
      depth: 15,
      multipv: null,
      nodes: 1,
      score: { cp: 30, mate: null },
      bound: null,
      pv: ["3c3d"],
    } as never);
    runner.setCurrent(2);
    await engine.finish(30); // 止めた ply 1 の読み
    expect(last()?.deep[1]?.depth).toBe(15);
    runner.setCurrent(1);
    await engine.finish(0); // 止めた ply 2 の読み
    // 戻ってきたら、残りの時間を読む
    expect(engine.calls[0]?.position).toBe(game.positions[1]);
    expect(engine.calls[0]?.movetimeMs).toBeGreaterThan(2900);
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
