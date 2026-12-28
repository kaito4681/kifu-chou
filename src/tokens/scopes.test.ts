import { describe, expect, it } from "vitest";
import {
  API_SCOPES,
  formatScopes,
  isApiScope,
  matchTokenRoute,
  parseScopes,
  RATE_LIMITED_ROUTES,
  SCOPE_ROUTES,
} from "./scopes";

describe("matchTokenRoute", () => {
  it("lets games:write post a KIF and nothing else", () => {
    expect(matchTokenRoute(["games:write"], "POST", "/api/games")).toBe("POST /api/games");
    expect(matchTokenRoute(["games:write"], "GET", "/api/games")).toBeNull();
    expect(matchTokenRoute(["games:write"], "DELETE", "/api/games/g1")).toBeNull();
  });

  it("lets analysis list pending games and write results", () => {
    expect(matchTokenRoute(["analysis"], "GET", "/api/analysis/pending")).toBe(
      "GET /api/analysis/pending",
    );
    expect(matchTokenRoute(["analysis"], "PUT", "/api/games/g1/analysis")).toBe(
      "PUT /api/games/:id/analysis",
    );
    expect(matchTokenRoute(["analysis"], "GET", "/api/games/g1/analysis")).toBeNull();
    expect(matchTokenRoute(["analysis"], "PUT", "/api/games//analysis")).toBeNull();
    expect(matchTokenRoute(["games:write"], "PUT", "/api/games/g1/analysis")).toBeNull();
    expect(matchTokenRoute(["games:write"], "GET", "/api/analysis/pending")).toBeNull();
  });

  it("lets analysis read games", () => {
    expect(matchTokenRoute(["analysis"], "GET", "/api/games")).toBe("GET /api/games");
    expect(matchTokenRoute(["analysis"], "GET", "/api/games/g1")).toBe("GET /api/games/:id");
    expect(matchTokenRoute(["analysis"], "HEAD", "/api/games/g1")).toBe("GET /api/games/:id");
    expect(matchTokenRoute(["analysis"], "POST", "/api/games")).toBeNull();
    expect(matchTokenRoute(["analysis"], "DELETE", "/api/games/g1")).toBeNull();
    expect(matchTokenRoute(["analysis"], "PUT", "/api/games/g1/side")).toBeNull();
  });

  it("matches one whole segment for a parameter", () => {
    expect(matchTokenRoute(["analysis"], "GET", "/api/games/")).toBeNull();
    expect(matchTokenRoute(["analysis"], "GET", "/api/games/g1/side")).toBeNull();
    expect(matchTokenRoute(["analysis"], "GET", "/api/games/g1/")).toBeNull();
  });

  it("never allows token management or other APIs", () => {
    for (const [method, path] of [
      ["GET", "/api/tokens"],
      ["POST", "/api/tokens"],
      ["DELETE", "/api/tokens/t1"],
      ["GET", "/api/player-names"],
      ["POST", "/api/player-names"],
    ] as const) {
      expect(matchTokenRoute(API_SCOPES, method, path)).toBeNull();
    }
  });

  it("allows nothing without scopes", () => {
    expect(matchTokenRoute([], "POST", "/api/games")).toBeNull();
  });
});

describe("SCOPE_ROUTES", () => {
  it("writes every route as a method and a path under /api", () => {
    for (const routes of Object.values(SCOPE_ROUTES)) {
      for (const route of routes) expect(route).toMatch(/^(GET|POST|PUT|PATCH|DELETE) \/api\/\S+$/);
    }
  });

  it("does not rate-limit analysis routes", () => {
    for (const route of SCOPE_ROUTES.analysis) expect(RATE_LIMITED_ROUTES.has(route)).toBe(false);
  });

  it("rate-limits only routes that some scope allows", () => {
    const all = new Set<string>(Object.values(SCOPE_ROUTES).flat());
    for (const route of RATE_LIMITED_ROUTES) expect(all.has(route)).toBe(true);
  });
});

describe("scope strings", () => {
  it("formats scopes in a fixed order without duplicates", () => {
    expect(formatScopes(["analysis", "games:write", "analysis"])).toBe("games:write analysis");
  });

  it("parses only known scopes", () => {
    expect(parseScopes("analysis games:write")).toEqual(["games:write", "analysis"]);
    expect(parseScopes("admin games:write")).toEqual(["games:write"]);
    expect(parseScopes("")).toEqual([]);
  });

  it("recognizes scope names", () => {
    expect(isApiScope("games:write")).toBe(true);
    expect(isApiScope("toString")).toBe(false);
  });
});
