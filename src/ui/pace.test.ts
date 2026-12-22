import { describe, expect, it } from "vitest";
import { Pace } from "./pace";

/** Plays `count` pictures on a device that needs `cost` milliseconds for one of a given quality. */
function play(pace: Pace, count: number, cost: (quality: number) => number): number[] {
  const seen: number[] = [];
  for (let i = 0; i < count; i += 1) {
    pace.hear(cost(pace.quality));
    seen.push(pace.quality);
  }
  return seen;
}

describe("how finely the page draws", () => {
  it("stays fine on a device that keeps up, also with a hiccup", () => {
    const pace = new Pace();
    const seen = [...play(pace, 300, () => 16.7), ...play(pace, 4, () => 200), ...play(pace, 300, () => 16.7)];
    expect(seen.every((quality) => quality === 1)).toBe(true);
  });

  it("gets coarser where that makes the pictures come faster", () => {
    const pace = new Pace();
    // Nearly all of the time goes into pixels.
    const seen = play(pace, 1500, (quality) => 4 + 64 * quality ** 2);
    expect(seen[0]).toBe(1);
    expect(seen.slice(300).every((quality) => quality === 0.5)).toBe(true);
  });

  it("becomes fine again when something else had been slow", () => {
    const pace = new Pace();
    play(pace, 92, () => 40);
    expect(pace.quality).toBe(0.75);
    play(pace, 900, () => 16.7);
    expect(pace.quality).toBe(1);
  });

  it("goes back to fine pictures where the screen itself is slow, and stays there", () => {
    const pace = new Pace();
    const seen = play(pace, 2000, () => 33.4);
    expect(Math.min(...seen)).toBe(0.75);
    expect(seen.slice(200).every((quality) => quality === 1)).toBe(true);
  });
});
