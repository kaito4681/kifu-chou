import { describe, expect, it } from "vitest";
import { SHORTCUT_NAME, shortcutRegisterUrl } from "./config";

describe("shortcutRegisterUrl", () => {
  it("runs the shortcut by its name with the token as text input", () => {
    const token = `kc_${"Ab-_".repeat(10)}xyz`;
    const url = new URL(shortcutRegisterUrl(token));
    expect(url.protocol).toBe("shortcuts:");
    expect(url.host).toBe("run-shortcut");
    expect(url.searchParams.get("name")).toBe(SHORTCUT_NAME);
    expect(url.searchParams.get("input")).toBe("text");
    expect(url.searchParams.get("text")).toBe(token);
  });

  it("percent-encodes the Japanese name", () => {
    expect(shortcutRegisterUrl("kc_x")).toContain(`name=${encodeURIComponent(SHORTCUT_NAME)}&`);
    expect(shortcutRegisterUrl("kc_x")).not.toContain(SHORTCUT_NAME);
  });
});
