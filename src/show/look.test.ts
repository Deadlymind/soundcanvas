import { describe, expect, it } from "vitest";
import { type Colours, coloursOf, contrast, hex, inkOn, mix, palettes, rgb } from "./colour";
import { packSketch, planCity, type Sketch, unpackSketch } from "./city";
import { firstLook, lookFrom, looksFile, looksFrom, paletteOf, readyLooks, sameLook } from "./look";

describe("looks", () => {
  it("makes something usable out of anything", () => {
    for (const odd of [null, undefined, 7, "look", [], {}, { style: "nothing", colours: ["red"], gain: Number.NaN }]) expect(lookFrom(odd)).toEqual(firstLook);
  });
  it("keeps numbers within their limits", () => {
    const look = lookFrom({ ...firstLook, gain: 9000, detail: -4, beat: { effect: "flash", strength: 400, every: 5 }, backdrop: { dim: 200 } });
    expect([look.gain, look.detail, look.beat.strength, look.beat.every, look.backdrop.dim]).toEqual([200, 24, 100, 1, 95]);
    expect(look.beat.effect).toBe("flash");
  });
  it("leaves the looks of the app as they are", () => {
    for (const { look } of readyLooks) expect(lookFrom(JSON.parse(JSON.stringify(look)))).toEqual(look);
    expect(new Set(readyLooks.map(({ look }) => look.style)).size).toBe(8);
  });
  it("travels as a file", () => {
    const mine = [{ name: "Late bus", look: { ...firstLook, gain: 140 } }];
    expect(looksFrom(looksFile(mine))).toEqual(mine);
    expect(looksFrom("not json")).toEqual([]);
    expect(looksFrom('{"looks": [{"name": "x", "look": {}}]}')).toEqual([]);
    expect(looksFrom(looksFile([{ name: "  ", look: firstLook }]))[0].name).toBe("Look");
  });
  it("tells looks and palettes apart", () => {
    expect(sameLook(firstLook, lookFrom(firstLook))).toBe(true);
    expect(sameLook(firstLook, { ...firstLook, dust: false })).toBe(false);
    expect(paletteOf(["#0b1238", "#bfe3ff", "#ff5d5d", "#ffe45c"])).toBe("Midnight");
    expect(paletteOf(["#0b1238", "#bfe3ff", "#ff5d5d", "#ffe45d"])).toBeUndefined();
  });
});

describe("colours", () => {
  it("mixes and reads them", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(hex(...rgb("#12ab9f"))).toBe("#12ab9f");
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
  it("finds letters that can be read on every ground", () => {
    for (const [ground, main] of Object.values(palettes) as Colours[]) {
      expect(contrast(ground, inkOn(ground))).toBeGreaterThan(7);
      expect(contrast(ground, main)).toBeGreaterThan(4.5);
    }
  });
  it("takes four from a picture that can be told apart", () => {
    // Mostly dark blue, some orange, a little white.
    const pixels = Uint8ClampedArray.from(Array.from({ length: 400 }, (_, i) => (i < 300 ? [12, 20, 70, 255] : i < 370 ? [240, 120, 30, 255] : [250, 250, 245, 255])).flat());
    const colours = coloursOf(pixels);
    expect(new Set(colours).size).toBe(4);
    for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    for (const colour of colours.slice(1)) expect(contrast(colour, colours[0])).toBeGreaterThan(4);
    expect(coloursOf(new Uint8ClampedArray(16))).toEqual(palettes.Midnight);
  });
});

describe("the town", () => {
  const count = 40;
  const sketch: Sketch = { seconds: 5, loud: Float32Array.from({ length: count }, (_, i) => (i % 16) / 15), lit: Uint8Array.from({ length: count * 24 }, (_, i) => (i * 7) % 3 === 0 ? 1 : 0) };
  it("packs small and unpacks the same", () => {
    const back = unpackSketch(packSketch(sketch));
    expect(back.seconds).toBe(5);
    expect([...back.lit]).toEqual([...sketch.lit]);
    for (const [i, loud] of back.loud.entries()) expect(loud).toBeCloseTo(sketch.loud[i], 5);
  });
  it("fills the street from end to end", () => {
    for (const [width, lot] of [[1440, 29], [366, 17], [90, 40]]) {
      const { houses } = planCity(sketch, width, 200, lot);
      expect(houses[0].x).toBe(0);
      const last = houses[houses.length - 1];
      expect(last.x + last.wide).toBeCloseTo(width, 3);
      for (const house of houses) {
        expect(house.tall).toBeGreaterThan(0);
        expect(house.tall).toBeLessThanOrEqual(200);
        expect(house.windows).toHaveLength(house.columns * house.floors);
      }
    }
  });
});
