import { describe, expect, it } from "vitest";
import { sampleTown } from "../show/sample-town";
import { sketchOf, unpackSketch } from "../show/city";
import { sampleLines } from "../show/sample-words";
import { analyse } from "./analyse";
import { songSeconds } from "./score";
import { playSong, rate } from "./song";
import { thinned } from "./thin";

describe("the sample song", () => {
  const parts: number[] = [];
  const sound = playSong((part) => parts.push(part));
  const analysis = analyse(thinned(sound));

  it("is as long as its score, in stereo, clean and never too loud", () => {
    expect(sound.rate).toBe(rate);
    expect(sound.length).toBe(songSeconds * rate);
    let peak = 0;
    let apart = 0;
    for (let i = 0; i < sound.length; i += 1) {
      const right = sound.right?.[i] ?? 0;
      peak = Math.max(peak, Math.abs(sound.left[i]), Math.abs(right));
      apart = Math.max(apart, Math.abs(sound.left[i] - right));
    }
    expect(Number.isFinite(peak)).toBe(true);
    expect(peak).toBeGreaterThan(0.6);
    expect(peak).toBeLessThan(1);
    expect(apart).toBeGreaterThan(0.05);
    expect(parts.at(-1)).toBeLessThanOrEqual(1);
  });

  it("has a beat that the analysis finds where the score puts it", () => {
    expect(analysis.beats.tempo).toBeCloseTo(120, 0);
    for (const time of analysis.beats.times) expect(Math.abs(time * 2 - Math.round(time * 2)) / 2).toBeLessThan(0.05);
  });

  it("still looks like the town that comes with the page", () => {
    const now = sketchOf(analysis);
    const kept = unpackSketch(sampleTown);
    expect(kept.seconds).toBe(now.seconds);
    expect(kept.loud.length).toBe(now.loud.length);
    let far = 0;
    for (const [i, loud] of now.loud.entries()) far = Math.max(far, Math.abs(loud - kept.loud[i]));
    expect(far).toBeLessThan(0.07);
    let other = 0;
    for (const [i, lit] of now.lit.entries()) if (lit !== kept.lit[i]) other += 1;
    expect(other / now.lit.length).toBeLessThan(0.01);
  });

  it("has its words where they are sung", () => {
    const lines = sampleLines();
    expect(lines).toHaveLength(8);
    for (const [i, line] of lines.entries()) {
      expect(line.words).toHaveLength(line.text.split(" ").length);
      expect(line.at).toBeGreaterThan(lines[i - 1]?.end ?? 0);
      expect(line.end).toBeLessThan(songSeconds);
    }
  });
});
