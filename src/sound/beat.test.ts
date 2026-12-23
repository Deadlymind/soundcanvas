import { describe, expect, it } from "vitest";
import { analyse, thin } from "./analyse";
import { beatBefore, type Beats, firstOf, paced, steadied, tempoAt } from "./beat";
import { strongest } from "./strongest";

const rate = 24_000;
/** A short knock at every beat, and a soft hiss in between. */
const clicks = (tempo: number, seconds: number, from = 0): Float32Array => knocks(Array.from({ length: Math.ceil(((seconds - from) * tempo) / 60) }, (_, i) => from + (i * 60) / tempo), seconds);
function knocks(times: readonly number[], seconds: number): Float32Array {
  const out = Float32Array.from({ length: seconds * rate }, (_, i) => ((i * 7919) % 101) / 101_000);
  for (const at of times) {
    const start = Math.round(at * rate);
    for (let i = 0; i < rate / 12 && start + i < out.length; i += 1) out[start + i] += 0.8 * Math.sin((2 * Math.PI * 90 * i) / rate) * Math.exp(-i / 500);
  }
  return out;
}
const heard = (left: Float32Array) => analyse({ rate, length: left.length, left }).beats;
/** The beats of a song whose tempo goes evenly from `a` to `b` in `seconds`: where a·t + (b − a)·t² / (2 · seconds) reaches 60, 120, 180 … */
const evenly = (a: number, b: number, seconds: number): number[] => {
  const out: number[] = [];
  for (let i = 0; ; i += 1) {
    const at = (seconds * (Math.sqrt(a * a + (120 * i * (b - a)) / seconds) - a)) / (b - a);
    if (!(at < seconds)) return out;
    out.push(at);
  }
};
const furthest = (from: ArrayLike<number>, to: ArrayLike<number>): number => Math.max(...Array.from(from, (a) => Math.min(...Array.from(to, (b) => Math.abs(a - b)))));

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

  for (const [a, b, seconds] of [
    [100, 140, 60],
    [90, 180, 90],
    [140, 90, 60],
  ]) {
    it(`follows a song from ${a} to ${b} beats a minute`, () => {
      const truth = evenly(a, b, seconds);
      const beats = heard(knocks(truth, seconds));
      // Every knock has its beat, and every beat its knock. A search for one tempo missed a quarter of them.
      expect(furthest(truth.slice(0, -1), beats.times)).toBeLessThan(0.035);
      expect(furthest(beats.times, truth)).toBeLessThan(0.035);
      const [slow, fast] = beats.range ?? [0, 0];
      expect(Math.abs(slow - Math.min(a, b))).toBeLessThan(8);
      expect(Math.abs(fast - Math.max(a, b))).toBeLessThan(8);
    });
  }

  it("follows a song that changes its speed at once, with silence before it", () => {
    // 5 s of nothing, then 50 beats at 100, then 75 at 150.
    const truth = [...Array.from({ length: 50 }, (_, i) => 5 + i * 0.6), ...Array.from({ length: 75 }, (_, i) => 35 + i * 0.4)];
    const beats = heard(knocks(truth, 65));
    expect(furthest(beats.times, truth)).toBeLessThan(0.05);
    expect(beats.times).toHaveLength(125);
    expect(beats.range).toEqual([100, 150]);
    // One tempo from start to end has no range to speak of.
    expect(heard(clicks(120, 40)).range).toBeUndefined();
  });

  it("does not make up a beat for notes that fall anywhere", () => {
    // These three were once said to have 108.8, 87.1 and 113.7 beats a minute.
    for (const start of [7919, 11, 2026]) {
      let seed = start;
      const chance = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const times: number[] = [];
      for (let at = 0.5; at < 30; at += 0.25 + 0.9 * chance()) times.push(at);
      expect(heard(knocks(times, 30)), `notes ${start}`).toMatchObject({ tempo: 0, times: new Float32Array(0) });
    }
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
    // Or every third, from the second one on.
    expect(beatBefore(beats, 1.2, 3, 1)).toMatchObject({ index: -1 });
    expect(beatBefore(beats, 1.6, 3, 1)).toMatchObject({ index: 1 });
    expect(beatBefore(beats, 2.9, 3, 1)).toMatchObject({ index: 1 });
    expect(beatBefore(beats, 3, 3, 1)).toMatchObject({ since: 0, index: 4 });
  });

  it("counts from the hard beats", () => {
    const song = (force: number[]): Beats => ({ tempo: 120, times: Float32Array.from(force, (_, i) => i / 2), force: Float32Array.from(force) });
    // A waltz with one beat before its first bar.
    const waltz = song([0.4, ...Array.from({ length: 12 }, () => [1, 0.4, 0.5]).flat()]);
    expect([firstOf(waltz, 3), firstOf(waltz, 1)]).toEqual([1, 0]);
    // As long as all of them are about equal, the first one is the first.
    expect(firstOf(song(Array.from({ length: 16 }, (_, i) => 0.8 + (i % 4 === 2 ? 0.02 : 0))), 4)).toBe(0);
    expect(firstOf(song([]), 4)).toBe(0);
  });

  it("knows how fast a passage is", () => {
    const times = [...Array.from({ length: 20 }, (_, i) => i * 0.6), ...Array.from({ length: 20 }, (_, i) => 12 + i * 0.4)];
    const song: Beats = { tempo: 120, range: [100, 150], times: Float32Array.from(times), force: new Float32Array(40) };
    expect([5, 30, 0, 39].map((i) => Math.round(tempoAt(song, i)))).toEqual([100, 150, 100, 150]);
    expect(tempoAt({ ...song, range: undefined }, 5)).toBe(120);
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
