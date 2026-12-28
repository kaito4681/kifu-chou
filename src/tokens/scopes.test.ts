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
    expect(matchTokenRoute(["games:write"], "post", "/api/games")).toBe("POST /api/games");
    expect(matchTokenRoute(["games:write"], "GET", "/api/games")).toBeNull();
    expect(matchTokenRoute(["games:write"], "HEAD", "/api/games")).toBeNull();
    expect(matchTokenRoute(["games:write"], "DELETE", "/api/games/g1")).toBeNull();
    expect(matchTokenRoute(["games:write"], "PUT", "/api/games/g1/side")).toBeNull();
  });

  it("does not let tokens read games", () => {
    for (const path of ["/api/games", "/api/games/g1"]) {
      expect(matchTokenRoute(API_SCOPES, "GET", path)).toBeNull();
      expect(matchTokenRoute(API_SCOPES, "HEAD", path)).toBeNull();
    }
  });

  it("matches the whole path exactly", () => {
    expect(matchTokenRoute(["games:write"], "POST", "/api/games/")).toBeNull();
    expect(matchTokenRoute(["games:write"], "POST", "/api/games/g1")).toBeNull();
    expect(matchTokenRoute(["games:write"], "POST", "/api/game")).toBeNull();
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

  it("rate-limits only routes that some scope allows", () => {
    const all = new Set<string>(Object.values(SCOPE_ROUTES).flat());
    for (const route of RATE_LIMITED_ROUTES) expect(all.has(route)).toBe(true);
  });
});

describe("scope strings", () => {
  it("has games:write as the only scope", () => {
    expect(API_SCOPES).toEqual(["games:write"]);
  });

  it("formats scopes without duplicates", () => {
    expect(formatScopes(["games:write", "games:write"])).toBe("games:write");
    expect(formatScopes([])).toBe("");
  });

  it("parses only known scopes", () => {
    expect(parseScopes("admin games:write")).toEqual(["games:write"]);
    expect(parseScopes("games:write games:write")).toEqual(["games:write"]);
    expect(parseScopes("")).toEqual([]);
  });

  it("ignores the removed analysis scope in stored strings", () => {
    expect(parseScopes("games:write analysis")).toEqual(["games:write"]);
    expect(parseScopes("analysis")).toEqual([]);
    expect(isApiScope("analysis")).toBe(false);
  });

  it("recognizes scope names", () => {
    expect(isApiScope("games:write")).toBe(true);
    expect(isApiScope("toString")).toBe(false);
  });
});
