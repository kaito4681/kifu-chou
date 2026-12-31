import { describe, expect, it } from "vitest";
import { DEMO_SCENES, sceneAt, sceneLength, sceneProgress } from "./demoScenes";

describe("sceneAt", () => {
  it("returns the scene that contains the time", () => {
    expect(sceneAt(0)).toBe(0);
    expect(sceneAt(3.19)).toBe(0);
    expect(sceneAt(3.2)).toBe(1);
    expect(sceneAt(10)).toBe(4);
    expect(sceneAt(18)).toBe(5);
  });

  it("stays on the last scene after the end of the video", () => {
    expect(sceneAt(99)).toBe(DEMO_SCENES.length - 1);
  });
});

describe("sceneProgress", () => {
  it("is 0 before the scene, 1 after it, and proportional inside it", () => {
    expect(sceneProgress(1, 1)).toBe(0);
    expect(sceneProgress(0, 1.6)).toBeCloseTo(0.5);
    expect(sceneProgress(0, 5)).toBe(1);
  });
});

describe("sceneLength", () => {
  it("adds up to the end of the last scene", () => {
    const total = DEMO_SCENES.reduce((sum, _, i) => sum + sceneLength(i), 0);
    expect(total).toBeCloseTo(DEMO_SCENES[DEMO_SCENES.length - 1]!.end);
  });
});
