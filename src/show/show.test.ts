import { describe, expect, it } from "vitest";
import { analyse } from "../sound/analyse";
import { type Beats, paced } from "../sound/beat";
import { Ear, type Sound } from "../sound/ear";
import { palettes } from "./colour";
import { apart, calmGlow, flashesOf, heldBack } from "./flash";
import { awayFrom } from "./frame";
import { creditPlaces, effects, firstLook, type Look, places, styleNames, wordStyles } from "./look";
import { drawFilm, fadeAt, type Scene } from "./show";
import { singingTimes } from "./words";

/** A canvas that draws nothing, but does not let a broken number pass. */
function canvas() {
  const calls = new Map<string, number>();
  const wrong: string[] = [];
  const kept = new Map<string | symbol, unknown>();
  const gradient = { addColorStop: () => undefined };
  const c = new Proxy({} as CanvasRenderingContext2D, {
    get(_, name) {
      if (kept.has(name)) return kept.get(name);
      return (...values: unknown[]) => {
        calls.set(String(name), (calls.get(String(name)) ?? 0) + 1);
        if (values.some((value) => typeof value === "number" && !Number.isFinite(value))) wrong.push(`${String(name)}(${values.join(", ")})`);
        if (name === "measureText") return { width: String(values[0]).length * (Number.parseFloat(/([\d.]+)px/.exec(String(kept.get("font")))?.[1] ?? "10") * 0.7) };
        if (String(name).startsWith("create")) return gradient;
        return undefined;
      };
    },
    set(_, name, value) {
      if (typeof value === "number" && !Number.isFinite(value)) wrong.push(`${String(name)} = ${value}`);
      if (typeof value === "string" && /NaN|undefined/.test(value)) wrong.push(`${String(name)} = ${value}`);
      kept.set(name, value);
      return true;
    },
  });
  return { c, calls, wrong };
}

const rate = 24_000;
const seconds = 6;
const left = Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin(i / 20) * 0.5 * Math.exp(-(i % 12_000) / 3000) + Math.sin(i / 3) * 0.1);
const sound: Sound = { rate, length: left.length, left, right: left.map((value) => value * 0.6) };
const analysis = analyse(sound);
const ear = new Ear(sound, analysis.lift);
const clip = { start: 1, end: 5, fadeIn: 0.5, fadeOut: 0.5 };
const lines = singingTimes([
  { text: "The kettle knows a song", at: 1.2 },
  { text: "أغنية بعد منتصف الليل", at: 2.4 },
  { text: "夜の街は静かだ", at: 3.4, end: 4 },
]);
const scene = (look: Partial<Look>, more: Partial<Scene> = {}): Scene => ({ ear, analysis, beats: analysis.beats, look: { ...firstLook, ...look }, clip, title: "Kettle", artist: "The Spouts", lines, fonts: { display: "Arial", text: "Arial" }, ...more });
const moments = [-1, 0, 0.001, 1.3, 2.5, 3.7, 5, 6, 99];

describe("drawing the show", () => {
  for (const style of styleNames) {
    it(`draws ${style} at any moment and in any shape without a broken number`, () => {
      const { c, calls, wrong } = canvas();
      for (const [w, h] of [[320, 180], [180, 320], [240, 240], [104, 60]]) {
        for (const time of moments) drawFilm(c, w, h, scene({ style, detail: 24 + ((w * 7) % 144) }), time, clip);
      }
      expect(wrong).toEqual([]);
      expect(calls.size).toBeGreaterThan(5);
    });
  }

  it("draws every way to show words, credits and the beat", () => {
    const { c, wrong } = canvas();
    for (const style of wordStyles) for (const place of places) for (const time of moments) drawFilm(c, 320, 180, scene({ words: { style, size: 160, place } }), time, clip);
    for (const effect of effects) for (const every of [1, 2, 4] as const) drawFilm(c, 320, 180, scene({ beat: { effect, strength: 100, every } }), 2.52, clip);
    for (const credits of creditPlaces) drawFilm(c, 180, 320, scene({ credits, colours: palettes.Matinee }, { title: "A title that is much too long for the picture it stands in", artist: "" }), 2, clip);
    expect(wrong).toEqual([]);
  });

  it("keeps the longest words, titles and names inside the picture", () => {
    const long = singingTimes([
      { text: "Donaudampfschifffahrtsgesellschaftskapitän ahoi", at: 1.2 },
      { text: "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch", at: 3.2 },
    ]);
    const names = { title: "Hottentottenstottertrottelmutterbeutelrattenlattengitterkofferattentäter", artist: "Wolfeschlegelsteinhausenbergerdorffwelchevoralternwarengewissenhaft" };
    for (const [w, h] of [[320, 180], [180, 320], [240, 240]]) {
      for (const style of wordStyles) {
        for (const credits of creditPlaces) {
          const { c } = canvas();
          const outside: string[] = [];
          c.fillText = (text: string, x: number) => {
            const { width } = c.measureText(text);
            const left = c.textAlign === "center" ? x - width / 2 : c.textAlign === "right" ? x - width : x;
            if (left < 0 || left + width > w) outside.push(`${text} from ${Math.round(left)} to ${Math.round(left + width)} of ${w}`);
          };
          for (const time of [1.5, 2.2, 3.1, 3.4, 4.6]) drawFilm(c, w, h, scene({ words: { style, size: 160, place: "bottom" }, credits }, { lines: long, ...names }), time, clip);
          expect(outside, `${style}, ${credits}`).toEqual([]);
        }
      }
    }
  });

  it("stands still without a song", () => {
    const { c, wrong } = canvas();
    const quiet = new Ear({ rate, length: 0, left: new Float32Array(0) });
    const none = { tempo: 0, times: new Float32Array(0), force: new Float32Array(0) };
    for (const style of styleNames) drawFilm(c, 320, 180, scene({ style }, { ear: quiet, analysis: undefined, beats: none, lines: [] }), 0, clip);
    expect(wrong).toEqual([]);
  });

  it("draws an own picture behind the show", () => {
    const { c, calls } = canvas();
    drawFilm(c, 320, 180, scene({}, { picture: { image: {} as CanvasImageSource, width: 400, height: 100 } }), 2, clip);
    expect(calls.get("drawImage")).toBe(1);
  });
});

describe("the quiet places of the picture", () => {
  const size = { w: 400, h: 200, base: 200 };
  const words = [{ x: 0.25, y: 0.25, wide: 0.25, tall: 0.5 }];
  it("keep every speck of dust out, and let it come back softly around them", () => {
    expect([[150, 100], [101, 51], [199, 149]].map(([x, y]) => awayFrom(words, x, y, size))).toEqual([0, 0, 0]);
    expect(awayFrom(words, 300, 100, size)).toBe(1);
    const way = [200, 202, 204, 206, 210].map((x) => awayFrom(words, x, 100, size));
    for (const [i, free] of way.entries()) if (i) expect(free).toBeGreaterThanOrEqual(way[i - 1]);
    expect(way.at(-1)).toBe(1);
    expect(awayFrom([], 150, 100, size)).toBe(1);
  });
});

describe("safety and fades", () => {
  let seed = 5;
  const chance = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  /** A beat after every `gap`, for 120 seconds. */
  const song = (gap: (at: number) => number): Beats => {
    const times: number[] = [];
    for (let at = 0.3; at < 120; at += gap(at)) times.push(at);
    return { tempo: 120, times: Float32Array.from(times), force: new Float32Array(times.length).fill(1) };
  };
  const steady = (tempo: number) => song(() => 60 / tempo);
  const everything = { start: 0, end: 120 };
  const songs = {
    ...Object.fromEntries([60, 100, 120, 120.3, 121, 125, 150, 180, 200].map((tempo) => [`steady ${tempo}`, steady(tempo)])),
    "loose hands around 120": song(() => 0.5 + 0.034 * (chance() - 0.5)),
    "from 100 to 180": song((at) => 60 / (100 + (80 * at) / 120)),
    "sways from 108 to 132": song((at) => 60 / (120 + 12 * Math.sin(at / 5))),
    "beats that fall anywhere": song(() => 0.12 + chance()),
  };

  for (const [name, beats] of Object.entries(songs)) {
    it(`never flashes more than twice a second: ${name}`, () => {
      for (const pace of [0.5, 1, 2] as const) {
        for (const every of [1, 2, 3, 4]) {
          for (let turn = 0; turn < 40; turn += 1) {
            // Clips of every length, also ones that are over in half a second and start again.
            const start = turn ? Math.round(chance() * 5000) / 100 : 0;
            const end = turn ? Math.round((start + 0.5 + chance() * (turn % 2 ? 1.5 : 60)) * 100) / 100 : 120;
            const { times } = flashesOf(paced(beats, pace), every, { start, end });
            for (const [i, at] of times.entries()) if (i) expect(at - times[i - 1]).toBeGreaterThanOrEqual(apart - 1e-9);
            const inside = times.filter((at) => at >= start && at < end);
            if (inside.length) expect(end - inside[inside.length - 1] + inside[0] - start).toBeGreaterThanOrEqual(apart - 0.002);
            // Nothing before the clip shines into it.
            const before = times.filter((at) => at < start).pop();
            if (before !== undefined) expect(start - before).toBeGreaterThanOrEqual(apart - 1e-9);
          }
        }
      }
    });
  }

  it("flashes at every beat where that is slow enough, and evenly at every second one where it is not", () => {
    const share = (tempo: number, every = 1) => {
      const beats = steady(tempo);
      return flashesOf(beats, every, everything).beats.size / beats.times.length;
    };
    expect(share(100)).toBe(1);
    expect(share(120)).toBeGreaterThan(0.99);
    expect([125, 180, 200].map((tempo) => share(tempo))).toEqual([0.5, 0.5, 0.5]);
    expect(share(100, 3)).toBeCloseTo(1 / 3, 2);
    // Hands that are a hundredth of a second off now and then do not cost more than a few flashes.
    const loose = songs["loose hands around 120"];
    expect(flashesOf(loose, 1, everything).beats.size / loose.times.length).toBeGreaterThan(0.75);
    // A beat that was cut off by rounding still opens the clip.
    expect(flashesOf(steady(100), 1, { start: 6.31, end: 12.3 }).times).toContain(6.31);
    expect(flashesOf({ tempo: 0, times: new Float32Array(0), force: new Float32Array(0) }, 1, everything).times).toEqual([]);
    // The panel says so when wanted beats stay dark.
    expect([steady(100), steady(180)].map((beats) => heldBack(beats, 1, everything))).toEqual([false, true]);
    expect(heldBack(steady(180), 2, everything)).toBe(false);
  });

  /** How bright the flash lies on the finished picture, from 0 to 255. */
  const lit = (beats: Beats, time: number, span: { start: number; end: number }, glow?: Scene["glow"]): number => {
    let bright = 0;
    const { c } = canvas();
    const light = firstLook.colours[3];
    c.fillRect = (x, y, w, h) => {
      const style = String(c.fillStyle);
      if (x === 0 && y === 0 && w === 32 && h === 18 && style.length === 9 && style.startsWith(light)) bright = Number.parseInt(style.slice(7), 16);
    };
    const look = { style: "scope", dust: false, credits: "hidden", beat: { effect: "flash", strength: 100, every: 1 } } as const;
    drawFilm(c, 32, 18, scene(look, { beats, lines: [], clip: span, glow }), time, { ...span, fadeIn: 0, fadeOut: 0 });
    return bright;
  };
  /** The pictures at which a flash begins: the light goes up by a tenth or more, after it has gone down by as much. */
  const flashesIn = (pictures: readonly number[]): number[] => {
    const tenth = 25;
    const out: number[] = [];
    let low = 0;
    let peak: number | null = null;
    for (const [i, bright] of pictures.entries()) {
      if (peak === null && bright > low + tenth) {
        out.push(i);
        peak = bright;
      } else if (peak !== null && bright < peak - tenth) {
        peak = null;
        low = bright;
      }
      low = Math.min(low, bright);
      if (peak !== null) peak = Math.max(peak, bright);
    }
    return out;
  };
  /** The most of them in any second. */
  const most = (pictures: readonly number[], rate: number): number => {
    const begun = flashesIn(pictures);
    return Math.max(0, ...begun.map((from) => begun.filter((at) => at >= from && at < from + rate).length));
  };

  it("keeps to it in the pictures of the video, also where the clip repeats", () => {
    for (const beats of [steady(120), steady(180), songs["loose hands around 120"], songs["from 100 to 180"], songs["beats that fall anywhere"]]) {
      for (const [rate, span] of [
        [30, { start: 7.25, end: 15.25 }],
        [60, { start: 20.4, end: 21 }],
        [60, { start: 60.13, end: 64.9 }],
      ] as const) {
        const round = Array.from({ length: Math.round((span.end - span.start) * rate) }, (_, i) => lit(beats, span.start + i / rate, span));
        const pictures = Array.from({ length: Math.max(1, Math.ceil((4 * rate) / round.length)) }, () => round).flat();
        expect(most(pictures, rate)).toBeLessThanOrEqual(2);
      }
    }
  });

  it("stays at the beats of a song with 120 of them a minute, where every flash is as close to the last as it may be", () => {
    const beatsAt = (times: number[]): Beats => ({ tempo: 120, times: Float32Array.from(times), force: new Float32Array(times.length).fill(1) });
    // Worked out by hand: a beat that is 10 ms late shares them with the three after it, instead of making all of them late.
    const { times } = flashesOf(beatsAt([1, 1.5, 2.01, 2.5, 3, 3.5]), 1, everything);
    expect(times).toHaveLength(6);
    for (const [i, at] of [1, 1.5, 2.0025, 2.5025, 3.0025, 3.5025].entries()) expect(times[i]).toBeCloseTo(at, 5);
    // One beat was heard a thousandth of a second late: every other flash still falls on the picture of its beat.
    const heard = Array.from({ length: 80 }, (_, i) => i / 2 + (i === 8 ? 0.00125 : 0));
    const pictures = Array.from({ length: 30 * 36 }, (_, i) => lit(beatsAt(heard), i / 30, { start: 0, end: 36 }));
    expect(flashesIn(pictures)).toEqual(Array.from({ length: 72 }, (_, i) => i * 15));
    // Hands that are up to 12 ms early or late: the light is not later than the sound on the whole.
    const played = beatsAt(Array.from({ length: 240 }, (_, i) => 0.3 + i / 2 + 0.024 * (chance() - 0.5)));
    const flashes = flashesOf(played, 1, everything);
    const off = [...flashes.beats].map((beat, i) => (flashes.times[i] - played.times[beat]) * 1000);
    expect(off.length).toBeGreaterThan(230);
    expect(Math.abs(off.reduce((sum, one) => sum + one, 0) / off.length)).toBeLessThan(2);
    expect(Math.max(...off.map(Math.abs))).toBeLessThan(24);
  });

  it("keeps to it under a hand that drags the song along", () => {
    const beats = steady(120);
    let now = 0;
    const view = (moment: (real: number) => number) => {
      const glow = calmGlow(() => now);
      return Array.from({ length: 300 }, (_, i) => {
        now = i / 60;
        return lit(beats, moment(now), everything, glow);
      });
    };
    expect(most(view((real) => real * 6), 60)).toBeLessThanOrEqual(2);
    expect(most(view((real) => 100 - real * 5), 60)).toBeLessThanOrEqual(2);
    expect(most(view((real) => 10 + 0.3 * Math.sin(real * 30)), 60)).toBeLessThanOrEqual(2);
    // A slider that makes the flash of a still picture brighter is followed at once.
    const still = calmGlow(() => now);
    expect([0.1, 0.2, 0.35, 0.6].map((bright) => still(bright, 10))).toEqual([0.1, 0.2, 0.35, 0.6]);
    expect([0.2, 0.6].map((bright) => still(bright, 10))).toEqual([0.2, 0.2]);
    // A song that simply plays loses none of its flashes.
    expect(flashesIn(view((real) => 0.01 + real))).toHaveLength(10);
  });
  it("fades in and out at the ends of the clip", () => {
    expect([1, 1.25, 1.5, 3, 4.75, 5].map((time) => fadeAt(time, clip))).toEqual([0, 0.5, 1, 1, 0.5, 0]);
    expect(fadeAt(1, { start: 1, end: 5, fadeIn: 0, fadeOut: 0 })).toBe(1);
    expect([0.5, 5.5].map((time) => fadeAt(time, clip))).toEqual([1, 1]);
  });
});
