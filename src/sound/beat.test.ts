import { describe, expect, it } from "vitest";
import { analyse, thin } from "./analyse";
import { beatBefore, type Beats, paced, steadied } from "./beat";
import { strongest } from "./strongest";

const rate = 24_000;
/** A short knock at every beat, and a soft hiss in between. */
function clicks(tempo: number, seconds: number, from = 0): Float32Array {
  const out = Float32Array.from({ length: seconds * rate }, (_, i) => ((i * 7919) % 101) / 101_000);
  for (let at = from; at < seconds; at += 60 / tempo) {
    const start = Math.round(at * rate);
    for (let i = 0; i < rate / 12 && start + i < out.length; i += 1) out[start + i] += 0.8 * Math.sin((2 * Math.PI * 90 * i) / rate) * Math.exp(-i / 500);
  }
  return out;
}
const heard = (left: Float32Array) => analyse({ rate, length: left.length, left }).beats;

describe("finding the beat", () => {
  for (const tempo of [84, 120, 128, 150]) {
    it(`taps along at ${tempo} beats a minute`, () => {
      const beats = heard(clicks(tempo, 24, 0.3));
      expect(beats.tempo).toBeGreaterThan(tempo * 0.985);
      expect(beats.tempo).toBeLessThan(tempo * 1.015);
      // Every beat it finds lies on a knock, and none comes before the first one.
      for (const time of beats.times) {
        const steps = ((time - 0.3) * tempo) / 60;
        expect(Math.abs(steps - Math.round(steps)) * (60 / tempo)).toBeLessThan(0.012);
      }
      expect(beats.times[0]).toBeGreaterThan(0.28);
      expect(beats.times.length).toBeGreaterThan((24 * tempo) / 60 - 3);
    });
  }

  it("is not pulled off by the claps between the drums", () => {
    // Every second beat was heard 30 ms late, and one far too early.
    const times = Array.from({ length: 24 }, (_, i) => 2 + i * 0.5 + (i % 2 ? 0.03 : 0) - (i === 13 ? 0.05 : 0));
    for (const [i, time] of steadied(times).entries()) expect(Math.abs(time - (2 + i * 0.5)), `beat ${i}`).toBeLessThan(0.008);
    // A band that gets faster stays itself.
    const faster = Array.from({ length: 30 }, (_, i) => 180 * Math.log(1 + i / 300));
    for (const [i, time] of steadied(faster).entries()) expect(Math.abs(time - faster[i])).toBeLessThan(0.012);
    expect(steadied([1, 2])).toEqual([1, 2]);
  });

  it("says so when there is no beat", () => {
    expect(heard(new Float32Array(rate * 6))).toMatchObject({ tempo: 0 });
    expect(heard(new Float32Array(rate * 6)).times).toHaveLength(0);
    expect(heard(new Float32Array(100)).tempo).toBe(0);
  });

  const beats: Beats = { tempo: 120, times: Float32Array.of(1, 1.5, 2, 2.5, 3), force: Float32Array.of(1, 0.4, 1, 0.4, 1) };
  it("halves and doubles the pace", () => {
    const half = paced(beats, 0.5);
    expect([half.tempo, [...half.times]]).toEqual([60, [1, 2, 3]]);
    const double = paced(beats, 2);
    expect(double.tempo).toBe(240);
    expect([...double.times]).toEqual([1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3]);
    expect(paced(beats, 1)).toBe(beats);
  });

  it("knows the last beat at any moment", () => {
    expect(beatBefore(beats, 0.5)).toEqual({ since: Number.POSITIVE_INFINITY, force: 0, index: -1 });
    expect(beatBefore(beats, 1)).toMatchObject({ since: 0, index: 0 });
    expect(beatBefore(beats, 2.75)).toMatchObject({ since: 0.25, index: 3 });
    // Only every second one counts.
    expect(beatBefore(beats, 2.75, 2)).toMatchObject({ since: 0.75, index: 2 });
  });
});

describe("the strongest part", () => {
  const pace = 100;
  const loud = Float32Array.from({ length: 60 * pace }, (_, i) => (i > 30 * pace && i < 46 * pace ? 1 : 0.3));
  const beats: Beats = { tempo: 60, times: Float32Array.from({ length: 60 }, (_, i) => i + 0.2), force: new Float32Array(60).fill(0.8) };
  it("is the loudest one, and starts on a beat", () => {
    const { start, end } = strongest({ loud, beats, seconds: 60 }, 15);
    expect(end - start).toBeCloseTo(15, 5);
    expect(start).toBeGreaterThan(29);
    expect(start).toBeLessThan(31.5);
    expect(beats.times).toContain(start);
  });
  it("is the whole song when that is shorter", () => {
    expect(strongest({ loud, beats, seconds: 60 }, 90)).toEqual({ start: 0, end: 60 });
  });
});

it("makes a sound thinner without moving it", () => {
  expect([...thin(Float32Array.of(1, 3, 5, 7), 2)]).toEqual([2, 6]);
  expect([...thin(Float32Array.of(1, 3), 1)]).toEqual([1, 3]);
});
