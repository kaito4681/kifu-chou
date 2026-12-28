import { createCookieGetter, getCookies } from "better-auth/cookies";
import { describe, expect, it } from "vitest";
import { HOST_COOKIE_PREFIX, hostCookieOptions } from "./cookies";

function cookiesFor(origin: string) {
  return getCookies({ baseURL: origin, advanced: hostCookieOptions(origin) });
}

describe("hostCookieOptions", () => {
  it("changes nothing on plain HTTP such as local development", () => {
    expect(hostCookieOptions("http://localhost:5173")).toEqual({});
  });

  it("uses the __Host- prefix with Secure and Path=/ on HTTPS", () => {
    expect(hostCookieOptions("https://kifu-chou.kaito4681.workers.dev")).toEqual({
      useSecureCookies: false,
      cookiePrefix: HOST_COOKIE_PREFIX,
      defaultCookieAttributes: { secure: true, path: "/" },
    });
  });
});

describe("Better Auth cookies with hostCookieOptions", () => {
  it("names the session cookie with __Host- and sets no Domain on HTTPS", () => {
    const { sessionToken, sessionData, dontRememberToken } = cookiesFor(
      "https://kifu-chou.kaito4681.workers.dev",
    );
    for (const cookie of [sessionToken, sessionData, dontRememberToken]) {
      expect(cookie.name.startsWith("__Host-better-auth.")).toBe(true);
      expect(cookie.attributes.secure).toBe(true);
      expect(cookie.attributes.path).toBe("/");
      expect(cookie.attributes.domain).toBeUndefined();
    }
    expect(sessionToken.name).toBe("__Host-better-auth.session_token");
  });

  it("also prefixes the OAuth state cookie on HTTPS", () => {
    const origin = "https://kifu-chou.kaito4681.workers.dev";
    const state = createCookieGetter({ baseURL: origin, advanced: hostCookieOptions(origin) })(
      "oauth_state",
    );
    expect(state.name).toBe("__Host-better-auth.oauth_state");
    expect(state.attributes.secure).toBe(true);
    expect(state.attributes.domain).toBeUndefined();
  });

  it("keeps the default non-secure names on http://localhost", () => {
    const { sessionToken } = cookiesFor("http://localhost:5173");
    expect(sessionToken.name).toBe("better-auth.session_token");
    expect(sessionToken.attributes.secure).toBe(false);
  });
});
