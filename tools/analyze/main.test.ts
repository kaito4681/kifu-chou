import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analysisInputSchema } from "../../src/analysis/schema";
import type { AnalysisInput } from "../../src/analysis/types";
import { FORMAT_A_KIF } from "../../src/shogi/test-fixtures";
import { runCli } from "./main";

// 本物のエンジンの代わりに、決まった答えを返す作りもののエンジンを使う
const FAKE_ENGINE = fileURLToPath(new URL("./testing/fake-usi-engine.mjs", import.meta.url));
// FORMAT_A_KIF は 22 手（開始局面を含めて 23 局面）
const POSITIONS = 23;

let dir = "";
let kifPath = "";
let logPath = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "kifu-analyze-"));
  kifPath = join(dir, "game.kif");
  logPath = join(dir, "engine.log");
  await writeFile(kifPath, FORMAT_A_KIF);
  await writeFile(
    join(dir, "eval-info.json"),
    JSON.stringify({ name: "TestEval", options: { FV_SCALE: 20 } }),
  );
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function run(args: string[], env: Record<string, string> = {}, fetchImpl?: typeof fetch) {
  const out: string[] = [];
  const err: string[] = [];
  const done = runCli(args, {
    env: { ENGINE_PATH: FAKE_ENGINE, EVAL_DIR: dir, ...env },
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    fetch: fetchImpl,
  });
  return done.then((code) => ({ code, stdout: out.join(""), stderr: err.join("") }));
}

// 子プロセスの環境変数は process.env から渡るので、作りもののエンジンの設定はここで入れる
function withEngineEnv(vars: Record<string, string>) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}

describe("analysis CLI: file", () => {
  it("analyzes every position of a KIF file and prints sente-view JSON", async () => {
    const restore = withEngineEnv({ FAKE_ENGINE_LOG: logPath });
    try {
      const { code, stdout } = await run(["file", kifPath, "--byoyomi", "50", "--pv", "2"]);
      expect(code).toBe(0);
      const result = analysisInputSchema.parse(JSON.parse(stdout)) as AnalysisInput;
      expect(result.engine).toBe("FakeEngine 1.0 / TestEval");
      expect(result.settings).toEqual({ byoyomiMs: 50, nodes: null });
      expect(result.plies).toHaveLength(POSITIONS);
      // 手番の側から見た 100 + 手数を、先手から見た値に直している
      expect(result.plies[0]).toEqual({ cp: 100, mate: null, pv: ["7g7f", "3c3d"] });
      expect(result.plies[1]).toEqual({ cp: -101, mate: null, pv: ["7g7f", "3c3d"] });
      expect(result.plies[22].cp).toBe(122);
    } finally {
      restore();
    }
    const log = await readFile(logPath, "utf8");
    expect(log).toContain("setoption name FV_SCALE value 20");
    expect(log).toContain(`setoption name EvalDir value ${dir}`);
    // エンジンが知らない option は送らない
    expect(log).not.toContain("NetworkDelay");
    expect(log).toContain("position startpos\n");
    expect(log).toContain("position startpos moves 7g7f 3c3d 8h2b+\n");
    expect(log).toContain("go btime 0 wtime 0 byoyomi 50");
    expect(log.trim().endsWith("quit")).toBe(true);
  });

  it("uses a node limit when --nodes is given", async () => {
    const restore = withEngineEnv({ FAKE_ENGINE_LOG: logPath });
    try {
      const { code, stdout } = await run(["file", kifPath, "--nodes", "10000"]);
      expect(code).toBe(0);
      expect(JSON.parse(stdout).settings).toEqual({ byoyomiMs: null, nodes: 10000 });
    } finally {
      restore();
    }
    expect(await readFile(logPath, "utf8")).toContain("go nodes 10000");
  });

  it("records a mated position with the winner's sign and no pv", async () => {
    // 3 手指した局面（後手の番）で後手が詰んでいる、とする
    const restore = withEngineEnv({ FAKE_ENGINE_MATE_AT: "3" });
    try {
      const { stdout } = await run(["file", kifPath, "--byoyomi", "10"]);
      expect(JSON.parse(stdout).plies[3]).toEqual({ cp: null, mate: 1, pv: [] });
    } finally {
      restore();
    }
  });

  it("fails cleanly when the engine crashes", async () => {
    const restore = withEngineEnv({ FAKE_ENGINE_CRASH_AT: "4" });
    try {
      const { code, stdout, stderr } = await run(["file", kifPath, "--byoyomi", "10"]);
      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain("the engine exited");
      expect(stderr).toContain("crashed on purpose");
    } finally {
      restore();
    }
  });

  it("fails cleanly when the engine stops answering", async () => {
    const restore = withEngineEnv({ FAKE_ENGINE_HANG_AT: "2" });
    try {
      const { code, stderr } = await run(["file", kifPath, "--byoyomi", "10", "--timeout", "200"]);
      expect(code).toBe(1);
      expect(stderr).toContain("did not answer");
    } finally {
      restore();
    }
  }, 15_000);

  it("reports a missing engine", async () => {
    const { code, stderr } = await run(["check"], { ENGINE_PATH: join(dir, "no-such-engine") });
    expect(code).toBe(1);
    expect(stderr).toContain("could not run the engine");
  });

  it("rejects bad options with usage", async () => {
    const { code, stderr } = await run(["file", kifPath, "--pv", "99"]);
    expect(code).toBe(2);
    expect(stderr).toContain("--pv");
  });
});

describe("analysis CLI: upload", () => {
  type Call = { method: string; path: string; headers: Headers; body: unknown };

  function fakeApp(options: { status?: number } = {}) {
    const calls: Call[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
      calls.push({
        method,
        path: url.pathname + url.search,
        headers: new Headers(init?.headers),
        body,
      });
      const json = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (options.status) return json({ error: "unauthorized" }, options.status);
      if (url.pathname === "/api/analysis/pending") {
        return json({
          games: [{ id: "game-a", startedAt: 0, moveCount: 22, senteName: "a", goteName: "b" }],
        });
      }
      if (url.pathname === "/api/games/game-a" && method === "GET") {
        return json({
          game: {
            id: "game-a",
            kif: FORMAT_A_KIF,
            moveCount: 22,
            senteName: "ひよこ名人",
            goteName: "こねこ師範",
            startedAt: 0,
          },
          askSide: null,
          analysis: null,
        });
      }
      if (url.pathname === "/api/games/game-a/analysis" && method === "PUT") {
        return new Response(null, { status: 204 });
      }
      return json({ error: "not_found" }, 404);
    }) as typeof fetch;
    return { calls, fetchImpl };
  }

  const appEnv = { KIFU_APP_URL: "http://localhost:5231", KIFU_TOKEN: "test-token" };

  it("analyzes pending games and uploads the results with the bearer token", async () => {
    const app = fakeApp();
    const { code } = await run(
      ["upload", "--limit", "3", "--byoyomi", "10"],
      appEnv,
      app.fetchImpl,
    );
    expect(code).toBe(0);
    expect(app.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /api/analysis/pending?limit=3",
      "GET /api/games/game-a",
      "PUT /api/games/game-a/analysis",
    ]);
    for (const call of app.calls) {
      expect(call.headers.get("authorization")).toBe("Bearer test-token");
      expect(call.headers.get("cookie")).toBeNull();
    }
    const put = analysisInputSchema.parse(app.calls[2].body);
    expect(put.plies).toHaveLength(POSITIONS);
    expect(app.calls[2].headers.get("content-type")).toBe("application/json");
  });

  it("analyzes the given games without asking for pending ones", async () => {
    const app = fakeApp();
    const { code } = await run(
      ["upload", "--game", "game-a", "--byoyomi", "10"],
      appEnv,
      app.fetchImpl,
    );
    expect(code).toBe(0);
    expect(app.calls.map((c) => c.path)).toEqual([
      "/api/games/game-a",
      "/api/games/game-a/analysis",
    ]);
  });

  it("does not upload in dry-run mode", async () => {
    const app = fakeApp();
    const { code, stdout } = await run(
      ["upload", "--game", "game-a", "--dry-run", "--byoyomi", "10"],
      appEnv,
      app.fetchImpl,
    );
    expect(code).toBe(0);
    expect(app.calls.some((c) => c.method === "PUT")).toBe(false);
    expect(JSON.parse(stdout).id).toBe("game-a");
  });

  it("stops at the first authentication error", async () => {
    const app = fakeApp({ status: 401 });
    const { code, stderr } = await run(
      ["upload", "--game", "game-a", "--game", "game-b"],
      appEnv,
      app.fetchImpl,
    );
    expect(code).toBe(1);
    expect(app.calls).toHaveLength(1);
    expect(stderr).toContain("401");
  });

  it("keeps going after a missing game and reports failure", async () => {
    const app = fakeApp();
    const { code, stderr } = await run(
      ["upload", "--game", "missing", "--game", "game-a", "--byoyomi", "10"],
      appEnv,
      app.fetchImpl,
    );
    expect(code).toBe(1);
    expect(stderr).toContain("404");
    expect(
      app.calls.some((c) => c.method === "PUT" && c.path === "/api/games/game-a/analysis"),
    ).toBe(true);
  });

  it("requires the app URL and a token", async () => {
    expect((await run(["upload"], { KIFU_TOKEN: "x" })).code).toBe(2);
    expect((await run(["upload"], { KIFU_APP_URL: "http://localhost:5231" })).code).toBe(2);
    const cookieOnly = { KIFU_APP_URL: "http://localhost:5231", KIFU_COOKIE: "session=x" };
    expect((await run(["upload"], cookieOnly)).code).toBe(2);
  });
});
