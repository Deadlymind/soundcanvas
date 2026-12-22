import { describe, expect, it } from "vitest";
import { packLine, packSketch, sketchOf, unpackLine, unpackSketch } from "../show/city";
import { sampleNotes } from "../show/notes";
import { sampleSwing, sampleTown } from "../show/sample-town";
import { sampleLines } from "../show/sample-words";
import { goodMoment, sampleMoment } from "../show/scene";
import { analyse } from "./analyse";
import { Ear } from "./ear";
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
    expect(analysis.beats.times[0]).toBe(0);
    for (const time of analysis.beats.times) expect(Math.abs(time * 2 - Math.round(time * 2)) / 2).toBeLessThan(0.02);
  });

  it("still looks like the town that comes with the page", () => {
    const now = sketchOf(analysis);
    const kept = unpackSketch(sampleTown);
    const outlined = Array.from({ length: Math.ceil(analysis.swing.length / 2) }, (_, i) => Math.max(analysis.swing[i * 2], analysis.swing[i * 2 + 1] ?? 0));
    // Whoever changes the score finds the new texts in the message of this test.
    const remedy = () => `sample-town.ts needs sampleTown = "${packSketch(now)}" and sampleSwing = "${packLine(outlined)}"`;
    expect(kept.seconds).toBe(now.seconds);
    expect(kept.loud.length).toBe(now.loud.length);
    let far = 0;
    for (const [i, loud] of now.loud.entries()) far = Math.max(far, Math.abs(loud - kept.loud[i]));
    expect(far, far < 0.07 ? undefined : remedy()).toBeLessThan(0.07);
    let other = 0;
    for (const [i, lit] of now.lit.entries()) if (lit !== kept.lit[i]) other += 1;
    expect(other / now.lit.length).toBeLessThan(0.01);
    const outline = unpackLine(sampleSwing);
    expect(outline.length).toBe(outlined.length);
    let off = 0;
    for (const [i, value] of outline.entries()) off = Math.max(off, Math.abs(value - outlined[i]));
    expect(off, off < 0.03 ? undefined : remedy()).toBeLessThan(0.03);
  });

  it("is close to the notes that stand in for it at first", () => {
    const { ear, analysis: notes } = sampleNotes();
    const real = new Ear(sound, analysis.lift);
    expect(notes.beats.times).toHaveLength(analysis.beats.times.length);
    expect(notes.loud.length).toBe(analysis.loud.length);
    expect(notes.swing.length).toBe(analysis.swing.length);
    expect(Math.max(...analysis.swing)).toBeCloseTo(1, 5);
    let off = 0;
    const times = [2.1, 9.1, 15.1, 26.1, 30.6, 36.1, 40.1];
    for (const time of times) {
      const heard = real.levels(time, 24);
      for (const [i, level] of ear.levels(time, 24).entries()) off += Math.abs(level - heard[i]) / 24 / times.length;
    }
    expect(off).toBeLessThan(0.12);
    expect(goodMoment({ sample: false, analysis })).toBeCloseTo(sampleMoment, 1);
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
