import { describe, expect, it } from "vitest";
import { loginErrorMessage } from "./login-error";

describe("loginErrorMessage", () => {
  it("returns nothing without an error code", () => {
    expect(loginErrorMessage(undefined)).toBeNull();
    expect(loginErrorMessage("")).toBeNull();
  });

  it("returns a fixed message instead of echoing the code", () => {
    expect(loginErrorMessage("<script>")).toBe(
      "ログインできませんでした。もう一度お試しください。",
    );
  });
});
