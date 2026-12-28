import { describe, expect, it } from "vitest";
import { isSameOrigin, isWriteMethod, needsOriginCheck } from "./same-origin";

describe("isWriteMethod", () => {
  it("treats GET, HEAD and OPTIONS as read-only", () => {
    for (const method of ["GET", "HEAD", "OPTIONS", "get"]) {
      expect(isWriteMethod(method)).toBe(false);
    }
  });

  it("treats other methods as writes", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      expect(isWriteMethod(method)).toBe(true);
    }
  });
});

describe("isSameOrigin", () => {
  const url = "https://kifu.example/api/games";

  it("accepts the request's own origin", () => {
    expect(isSameOrigin("https://kifu.example", url)).toBe(true);
  });

  it("rejects a missing or empty Origin header", () => {
    expect(isSameOrigin(null, url)).toBe(false);
    expect(isSameOrigin(undefined, url)).toBe(false);
    expect(isSameOrigin("", url)).toBe(false);
  });

  it("rejects other origins, including other schemes, ports and the null origin", () => {
    for (const origin of [
      "https://evil.example",
      "http://kifu.example",
      "https://kifu.example:8443",
      "https://sub.kifu.example",
      "null",
    ]) {
      expect(isSameOrigin(origin, url)).toBe(false);
    }
  });
});

describe("needsOriginCheck", () => {
  it("checks writes to the API", () => {
    expect(needsOriginCheck("POST", "/api/games")).toBe(true);
    expect(needsOriginCheck("DELETE", "/api/games/abc")).toBe(true);
    expect(needsOriginCheck("PATCH", "/api")).toBe(true);
  });

  it("skips reads", () => {
    expect(needsOriginCheck("GET", "/api/games")).toBe(false);
  });

  it("skips Better Auth, which checks the origin itself", () => {
    expect(needsOriginCheck("POST", "/api/auth/sign-out")).toBe(false);
  });

  it("still checks paths that only look like Better Auth", () => {
    expect(needsOriginCheck("POST", "/api/auth")).toBe(true);
    expect(needsOriginCheck("POST", "/api/authx/games")).toBe(true);
  });

  it("skips paths outside the API", () => {
    expect(needsOriginCheck("POST", "/")).toBe(false);
    expect(needsOriginCheck("POST", "/apis")).toBe(false);
  });
});
