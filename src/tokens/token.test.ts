import { describe, expect, it } from "vitest";
import { bearerToken, generateToken, hashToken, looksLikeToken } from "./token";

describe("generateToken", () => {
  it("makes a kc_ token of 32 random bytes in base64url", () => {
    const token = generateToken();
    expect(token).toMatch(/^kc_[A-Za-z0-9_-]{43}$/);
    expect(looksLikeToken(token)).toBe(true);
    expect(generateToken()).not.toBe(token);
  });
});

describe("looksLikeToken", () => {
  it("rejects other shapes", () => {
    for (const value of ["", "kc_", "kc_short", `xx_${"a".repeat(43)}`, `kc_${"a".repeat(44)}`]) {
      expect(looksLikeToken(value)).toBe(false);
    }
  });
});

describe("hashToken", () => {
  it("returns the SHA-256 in hex", async () => {
    expect(await hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("bearerToken", () => {
  it("reads the token from a Bearer header", () => {
    expect(bearerToken("Bearer kc_abc")).toBe("kc_abc");
    expect(bearerToken("bearer   kc_abc ")).toBe("kc_abc");
  });

  it("returns an empty string for a Bearer header without a token", () => {
    expect(bearerToken("Bearer")).toBe("");
    expect(bearerToken("Bearer   ")).toBe("");
  });

  it("ignores missing headers and other schemes", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
    expect(bearerToken("")).toBeNull();
    expect(bearerToken("Basic dXNlcjpwYXNz")).toBeNull();
    expect(bearerToken("Bearerkc_abc")).toBeNull();
  });
});
