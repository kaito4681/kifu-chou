import { describe, expect, it, vi } from "vitest";
import { withoutSessionClientInfo } from "./session-privacy";

const session = {
  id: "s1",
  userId: "u1",
  token: "t1",
  expiresAt: new Date(0),
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ipAddress: "203.0.113.1",
  userAgent: "Mozilla/5.0",
};

describe("withoutSessionClientInfo", () => {
  it("clears the IP address and user agent before a session is created", async () => {
    const hooks = withoutSessionClientInfo();
    await expect(hooks.session?.create?.before?.(session, null)).resolves.toEqual({
      data: { ipAddress: null, userAgent: null },
    });
  });

  it("clears the IP address and user agent before a session is updated", async () => {
    const hooks = withoutSessionClientInfo();
    await expect(
      hooks.session?.update?.before?.({ expiresAt: new Date(0) }, null),
    ).resolves.toEqual({ data: { ipAddress: null, userAgent: null } });
  });

  it("keeps existing hooks and their changes", async () => {
    const after = vi.fn();
    const hooks = withoutSessionClientInfo({
      user: { create: { after } },
      session: {
        create: {
          before: async () => ({
            data: { expiresAt: new Date(1), userAgent: "from another hook" },
          }),
          after,
        },
      },
    });
    expect(hooks.user?.create?.after).toBe(after);
    expect(hooks.session?.create?.after).toBe(after);
    await expect(hooks.session?.create?.before?.(session, null)).resolves.toEqual({
      data: { expiresAt: new Date(1), ipAddress: null, userAgent: null },
    });
  });

  it("lets an existing hook cancel the write", async () => {
    const hooks = withoutSessionClientInfo({
      session: { update: { before: async () => false } },
    });
    await expect(hooks.session?.update?.before?.({}, null)).resolves.toBe(false);
  });
});
