import { describe, expect, it } from "vitest";
import config from "../void.config";

const headers: Record<string, readonly string[]> = config.routing.headers;

function header(path: string, name: string): string | undefined {
  const line = headers[path]?.find((h) => h.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line?.slice(name.length + 1).trim();
}

describe("security headers", () => {
  it("sends baseline headers on every response", () => {
    expect(header("/*", "X-Content-Type-Options")).toBe("nosniff");
    expect(header("/*", "X-Frame-Options")).toBe("DENY");
    expect(header("/*", "Referrer-Policy")).toBe("same-origin");
    expect(header("/*", "Strict-Transport-Security")).toMatch(/^max-age=\d+; includeSubDomains$/);
  });

  it("does not block the clipboard used on the top page", () => {
    expect(header("/*", "Permissions-Policy")).not.toMatch(/clipboard/);
  });

  it("keeps the engine worker off the network", () => {
    const csp = header("/engine/*", "Content-Security-Policy");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
  });

  it("enforces the page CSP and forbids framing", () => {
    const csp: { reportOnly?: boolean; directives: Record<string, readonly string[]> } = config.csp;
    expect(csp.reportOnly).not.toBe(true);
    expect(csp.directives.frameAncestors).toEqual(["'none'"]);
    expect(csp.directives.workerSrc).toEqual(["'self'"]);
  });
});
