import { describe, expect, it } from "vitest";
import { loginPageUrl, sanitizeNextPath } from "./next-path";

describe("sanitizeNextPath", () => {
  it("accepts same-site paths and keeps the query and hash", () => {
    expect(sanitizeNextPath("/games/123")).toBe("/games/123");
    expect(sanitizeNextPath("/games/123?tab=moves#m10")).toBe("/games/123?tab=moves#m10");
  });

  it("normalizes dot segments", () => {
    expect(sanitizeNextPath("/games/../games/1")).toBe("/games/1");
  });

  it("rejects missing, empty and relative values", () => {
    expect(sanitizeNextPath(undefined)).toBeNull();
    expect(sanitizeNextPath(null)).toBeNull();
    expect(sanitizeNextPath("")).toBeNull();
    expect(sanitizeNextPath("games/1")).toBeNull();
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(sanitizeNextPath("https://evil.example/")).toBeNull();
    expect(sanitizeNextPath("//evil.example/path")).toBeNull();
    expect(sanitizeNextPath("javascript:alert(1)")).toBeNull();
  });

  it("rejects paths that become protocol-relative after dot segments are resolved", () => {
    for (const next of ["/.//evil.example", "/a/..//evil.example", "/%2e//evil.example"]) {
      expect(sanitizeNextPath(next)).toBeNull();
    }
  });

  it("rejects backslashes and control characters that browsers may reinterpret", () => {
    expect(sanitizeNextPath("/\\evil.example")).toBeNull();
    expect(sanitizeNextPath("/games\\..\\x")).toBeNull();
    expect(sanitizeNextPath("/\t/evil.example")).toBeNull();
    expect(sanitizeNextPath("/\n/evil.example")).toBeNull();
  });

  it("rejects the top page and API paths", () => {
    expect(sanitizeNextPath("/")).toBeNull();
    expect(sanitizeNextPath("/?next=/games/1")).toBeNull();
    expect(sanitizeNextPath("/api/auth/sign-out")).toBeNull();
    expect(sanitizeNextPath("/api")).toBeNull();
  });

  it("rejects overly long values", () => {
    expect(sanitizeNextPath(`/${"a".repeat(3000)}`)).toBeNull();
  });
});

describe("loginPageUrl", () => {
  it("adds an encoded next parameter for safe paths", () => {
    expect(loginPageUrl("/games/123")).toBe("/?next=%2Fgames%2F123");
    expect(loginPageUrl("/games/1?a=b&c=d")).toBe("/?next=%2Fgames%2F1%3Fa%3Db%26c%3Dd");
  });

  it("falls back to the top page for unsafe paths", () => {
    expect(loginPageUrl("//evil.example")).toBe("/");
    expect(loginPageUrl(undefined)).toBe("/");
  });
});
