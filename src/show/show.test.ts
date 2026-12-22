import { describe, expect, it } from "vitest";
import { analyse } from "../sound/analyse";
import { Ear, type Sound } from "../sound/ear";
import { palettes } from "./colour";
import { awayFrom } from "./frame";
import { creditPlaces, effects, firstLook, type Look, places, styleNames, wordStyles } from "./look";
import { drawFilm, fadeAt, flashEvery, type Scene } from "./show";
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
  it("never flashes more than twice a second", () => {
    for (let tempo = 30; tempo <= 400; tempo += 1) for (const every of [1, 2, 4]) expect((flashEvery(tempo, every) * 60) / tempo).toBeGreaterThanOrEqual(0.5);
    expect(flashEvery(100, 1)).toBe(1);
    expect(flashEvery(180, 1)).toBe(2);
    expect(flashEvery(0, 1)).toBe(1);
  });
  it("fades in and out at the ends of the clip", () => {
    expect([1, 1.25, 1.5, 3, 4.75, 5].map((time) => fadeAt(time, clip))).toEqual([0, 0.5, 1, 1, 0.5, 0]);
    expect(fadeAt(1, { start: 1, end: 5, fadeIn: 0, fadeOut: 0 })).toBe(1);
    expect([0.5, 5.5].map((time) => fadeAt(time, clip))).toEqual([1, 1]);
  });
});
