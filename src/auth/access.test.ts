import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decideAccess, isPublicPath } from "./access";
import { SHORTCUT_FILE_PATH } from "../shortcut/config";

describe("decideAccess", () => {
  it("allows the top page, usage page, health check and auth endpoints without login", () => {
    for (const path of [
      "/",
      "/usage",
      "/licenses",
      "/api/health",
      "/logout",
      "/api/auth/sign-in/social",
      "/api/auth/callback/google",
    ]) {
      expect(decideAccess({ path, search: "", loggedIn: false })).toEqual({ type: "allow" });
    }
  });

  it("allows Void internals and static assets without login", () => {
    for (const path of ["/__void/ping", "/assets/index-abc123.js", "/favicon.ico"]) {
      expect(decideAccess({ path, search: "", loggedIn: false })).toEqual({ type: "allow" });
    }
  });

  it("keeps the shortcut setup page behind login", () => {
    expect(decideAccess({ path: "/shortcut", search: "", loggedIn: false })).toEqual({
      type: "redirect",
      location: "/?next=%2Fshortcut",
    });
  });

  it("redirects signed-out page requests to the top page with next", () => {
    expect(decideAccess({ path: "/games/123", search: "", loggedIn: false })).toEqual({
      type: "redirect",
      location: "/?next=%2Fgames%2F123",
    });
    expect(decideAccess({ path: "/games/123", search: "?tab=moves", loggedIn: false })).toEqual({
      type: "redirect",
      location: "/?next=%2Fgames%2F123%3Ftab%3Dmoves",
    });
  });

  it("drops next when the requested path is not a safe redirect target", () => {
    expect(decideAccess({ path: "//evil.example", search: "", loggedIn: false })).toEqual({
      type: "redirect",
      location: "/",
    });
  });

  it("returns unauthorized for signed-out API requests", () => {
    for (const path of ["/api/games", "/api/whatever", "/api"]) {
      expect(decideAccess({ path, search: "", loggedIn: false })).toEqual({ type: "unauthorized" });
    }
  });

  it("does not treat lookalike paths as public", () => {
    for (const path of [
      "/api/healthz",
      "/api/authx",
      "/assetsx/a.js",
      "/__voidx/a",
      "/index.html",
      "/usagex",
      "/usage/x",
    ]) {
      expect(decideAccess({ path, search: "", loggedIn: false }).type).not.toBe("allow");
    }
  });

  it("allows dev server modules only in development", () => {
    for (const path of [
      "/@vite/client",
      "/src/pages/index.tsx",
      "/src/auth/client.ts",
      "/node_modules/.vite/deps/react.js",
    ]) {
      expect(decideAccess({ path, search: "", loggedIn: false, dev: true })).toEqual({
        type: "allow",
      });
      expect(decideAccess({ path, search: "", loggedIn: false }).type).toBe("redirect");
    }
  });

  it("allows everything when signed in", () => {
    for (const path of ["/games/123", "/api/games"]) {
      expect(decideAccess({ path, search: "", loggedIn: true })).toEqual({ type: "allow" });
    }
  });
});

describe("isPublicPath", () => {
  it("covers every file in public/", () => {
    const publicDir = fileURLToPath(new URL("../../public", import.meta.url));
    for (const entry of readdirSync(publicDir, { withFileTypes: true, recursive: true })) {
      if (!entry.isFile()) continue;
      const path = `${entry.parentPath.slice(publicDir.length)}/${entry.name}`;
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  it("covers the analysis engine built into public/engine/", () => {
    for (const path of [
      "/engine/manifest.json",
      "/engine/yaneuraou.wasm",
      "/engine/usi-worker.js",
    ]) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  it("covers the signed shortcut placed into public/downloads/", () => {
    expect(isPublicPath(SHORTCUT_FILE_PATH)).toBe(true);
  });
});
