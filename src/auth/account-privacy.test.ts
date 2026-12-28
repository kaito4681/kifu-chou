import { describe, expect, it, vi } from "vitest";
import { withoutOAuthTokens } from "./account-privacy";

const account = {
  id: "a1",
  userId: "u1",
  providerId: "google",
  accountId: "sub-1",
  accessToken: "ya29.access",
  refreshToken: "1//refresh",
  idToken: "eyJ.id.token",
  accessTokenExpiresAt: new Date(1),
  refreshTokenExpiresAt: new Date(2),
  scope: "openid",
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

const cleared = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

describe("withoutOAuthTokens", () => {
  it("clears the tokens and their expiry before an account is created", async () => {
    const hooks = withoutOAuthTokens();
    await expect(hooks.account?.create?.before?.(account, null)).resolves.toEqual({
      data: cleared,
    });
  });

  it("clears the tokens before an account is updated on sign-in", async () => {
    const hooks = withoutOAuthTokens();
    const update = {
      idToken: "eyJ.new.id",
      accessToken: "ya29.new",
      accessTokenExpiresAt: new Date(3),
    };
    await expect(hooks.account?.update?.before?.(update, null)).resolves.toEqual({
      data: cleared,
    });
  });

  it("keeps existing hooks and their changes", async () => {
    const after = vi.fn();
    const hooks = withoutOAuthTokens({
      session: { create: { after } },
      account: {
        create: {
          before: async () => ({ data: { scope: "openid", accessToken: "from another hook" } }),
          after,
        },
        update: {
          before: async () => ({ data: { scope: "openid", idToken: "from another hook" } }),
          after,
        },
      },
    });
    expect(hooks.session?.create?.after).toBe(after);
    expect(hooks.account?.create?.after).toBe(after);
    expect(hooks.account?.update?.after).toBe(after);
    await expect(hooks.account?.create?.before?.(account, null)).resolves.toEqual({
      data: { scope: "openid", ...cleared },
    });
    await expect(hooks.account?.update?.before?.({}, null)).resolves.toEqual({
      data: { scope: "openid", ...cleared },
    });
  });

  it("lets an existing hook cancel the write", async () => {
    const hooks = withoutOAuthTokens({
      account: {
        create: { before: async () => false },
        update: { before: async () => false },
      },
    });
    await expect(hooks.account?.create?.before?.(account, null)).resolves.toBe(false);
    await expect(hooks.account?.update?.before?.({}, null)).resolves.toBe(false);
  });
});
