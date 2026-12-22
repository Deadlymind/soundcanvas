import { describe, expect, it } from "vitest";
import { Ear, noteName, type Sound } from "./ear";
import { strengths } from "./fft";

const rate = 48_000;
const tone = (hertz: number, seconds = 1, level = 1): Float32Array => Float32Array.from({ length: seconds * rate }, (_, i) => level * Math.sin((2 * Math.PI * hertz * i) / rate));
const sound = (left: Float32Array, right?: Float32Array): Sound => ({ rate, length: left.length, left, ...(right ? { right } : {}) });
const peakOf = (list: Float32Array) => list.reduce((best, value, i) => (value > list[best] ? i : best), 0);

describe("the spectrum", () => {
  it("finds a tone at its place and at its strength", () => {
    const size = 2048;
    // Exactly on the 64th step, so nothing leaks away.
    const spectrum = strengths(tone((64 * rate) / size), undefined, rate / 2, size);
    expect(peakOf(spectrum)).toBe(64);
    expect(spectrum[64]).toBeCloseTo(1, 1);
    expect(spectrum[300]).toBeLessThan(0.001);
  });

  it("hears what is only on the right, and stereo that would cancel out in mono", () => {
    const silent = new Float32Array(rate);
    const loud = tone(1500);
    expect(Math.max(...strengths(silent, loud, rate / 2))).toBeGreaterThan(0.8);
    expect(Math.max(...strengths(loud, loud.map((value) => -value), rate / 2))).toBeGreaterThan(0.8);
  });

  it("is zero in silence, before the start and after the end", () => {
    expect(Math.max(...strengths(new Float32Array(rate), undefined, rate / 2))).toBe(0);
    expect(Math.max(...strengths(tone(440), undefined, -5 * rate))).toBe(0);
    expect(Math.max(...strengths(tone(440), undefined, 9 * rate))).toBe(0);
  });
});

describe("the ear", () => {
  it("raises the band a tone belongs to, and more so with more sensitivity", () => {
    const ear = new Ear(sound(tone(220, 1, 0.2)));
    const levels = ear.levels(0.5, 24);
    const band = peakOf(levels);
    expect(band).toBeGreaterThan(4);
    expect(band).toBeLessThan(10);
    expect(ear.levels(0.5, 24, 1.5)[band]).toBeGreaterThan(levels[band]);
    expect(levels[22]).toBe(0);
  });

  it("stays between 0 and 1, whatever comes in", () => {
    const noise = Float32Array.from({ length: rate }, (_, i) => (i % 7 < 3 ? 4 : -4));
    const ear = new Ear(sound(noise, noise), 30);
    for (const time of [-3, 0, 0.4, 1, 60]) {
      for (const level of ear.levels(time, 168, 2)) {
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });

  it("lets a level sink slowly after the sound is gone", () => {
    const short = tone(220, 1, 0.5).fill(0, rate / 2);
    const ear = new Ear(sound(short));
    const band = peakOf(ear.levels(0.4, 24));
    const [then, soon, later] = [0.4, 0.62, 0.95].map((time) => ear.levels(time, 24)[band]);
    expect(soon).toBeLessThan(then);
    expect(soon).toBeGreaterThan(0.1);
    expect(later).toBe(0);
  });

  it("names the strongest tone", () => {
    const ear = new Ear(sound(tone(440)));
    expect(ear.tone(0.5)).toBeGreaterThan(436);
    expect(ear.tone(0.5)).toBeLessThan(444);
    expect(new Ear(sound(new Float32Array(rate))).tone(0.5)).toBe(0);
    expect(noteName(440)).toBe("A4");
    expect(noteName(261.6)).toBe("C4");
    expect(noteName(0)).toBe("");
  });

  it("measures loudness in decibels and shows a wave that stands still", () => {
    const ear = new Ear(sound(tone(200)));
    expect(ear.loudness(0.5)).toBeCloseTo(-3, 0);
    expect(new Ear(sound(new Float32Array(rate))).loudness(0.5)).toBeLessThan(-90);
    const [one, other] = [0.5, 0.507].map((time) => ear.wave(time, 0.01, 64));
    for (const [i, value] of one.entries()) expect(other[i]).toBeCloseTo(value, 1);
  });
});
