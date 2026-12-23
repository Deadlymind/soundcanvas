import { describe, expect, it } from "vitest";
import type { Canvas } from "./frame";
import { directionOf, fitRows, isJoined, rowsOf, rowsWithin, signsOf } from "./type";

/** Every letter is as wide as half the size of the type. */
const ruler = () => {
  const c = { font: "", measureText: (text: string) => ({ width: text.length * Number.parseFloat(/([\d.]+)px/.exec(c.font)?.[1] ?? "20") * 0.5 }) };
  return c as unknown as Canvas & { font: string };
};
const words = (text: string) => text.split(" ");
const read = (rows: ReturnType<typeof rowsOf>) => rows.map((row) => row.words.map((word) => word.text).join(" "));

describe("setting type", () => {
  it("leaves no word alone in the last row", () => {
    const c = ruler();
    c.font = "700 20px x";
    expect(read(rowsOf(c, words("Someone upstairs is learning drums"), 290, true))).toEqual(["Someone upstairs", "is learning drums"]);
    expect(read(rowsOf(c, words("Someone upstairs is learning drums"), 900, true))).toEqual(["Someone upstairs is learning drums"]);
  });

  it("needs no more rows than there have to be, and none is too wide", () => {
    const c = ruler();
    c.font = "700 20px x";
    const text = words("a very quiet kettle hums the whole night long over there");
    const fewest = (limit: number) => {
      let count = 1;
      let used = 0;
      for (const word of text) {
        const wide = word.length * 10;
        if (used && used + 10 + wide > limit) {
          count += 1;
          used = wide;
        } else used += (used ? 10 : 0) + wide;
      }
      return count;
    };
    for (const width of [80, 120, 200, 333]) {
      const rows = rowsOf(c, text, width, true);
      expect(rows.flatMap((row) => row.words.map((word) => word.index))).toEqual(text.map((_, i) => i));
      expect(Math.max(...rows.map((row) => row.width))).toBeLessThanOrEqual(width);
      expect(rows).toHaveLength(fewest(width));
    }
  });

  it("gives a word that is too long a row of its own", () => {
    const c = ruler();
    c.font = "700 20px x";
    expect(read(rowsOf(c, words("oh Donaudampfschifffahrtsgesellschaft my dear"), 120, true))).toEqual(["oh", "Donaudampfschifffahrtsgesellschaft", "my dear"]);
  });

  it("sets a line smaller until its longest word is inside", () => {
    const type = { weight: 700, size: 20, family: "x" };
    // 34 letters of 10 pixels each into 170: half the size.
    const small = rowsWithin(ruler(), words("oh Donaudampfschifffahrtsgesellschaft my dear"), true, 170, type);
    expect(small.size).toBeGreaterThan(9.8);
    expect(small.size).toBeLessThanOrEqual(10);
    expect(Math.max(...small.rows.map((row) => row.width))).toBeLessThanOrEqual(170);
    expect(rowsWithin(ruler(), words("oh my dear"), true, 170, type)).toMatchObject({ size: 20 });
  });

  it("keeps together what a reader sees as one sign", () => {
    expect(signsOf("né👨‍👩‍👧🇩🇪!")).toEqual(["n", "é", "👨‍👩‍👧", "🇩🇪", "!"]);
    expect(signsOf("e\u0301a")).toEqual(["e\u0301", "a"]);
    expect(signsOf("")).toEqual([]);
  });

  it("finds the biggest size that fits, and breaks at the same words at every scale", () => {
    const at = (scale: number) => {
      const fit = fitRows(ruler(), words("every window is a stage"), true, { width: 200 * scale, height: 90 * scale }, { weight: 800, family: "x", most: 60 * scale, leading: 1.2 });
      return { size: fit.size / scale, rows: read(fit.rows) };
    };
    const small = at(1);
    expect(small.rows.length).toBeGreaterThan(1);
    for (const scale of [2, 5.4]) {
      expect(at(scale).rows).toEqual(small.rows);
      expect(at(scale).size).toBeCloseTo(small.size, 0);
    }
  });

  it("knows which scripts hang together and where they begin", () => {
    expect([isJoined("بعد منتصف الليل"), isJoined("आधी रात"), isJoined("মাঝরাত"), isJoined("Mitternacht"), isJoined("真夜中")]).toEqual([true, true, true, false, false]);
    expect([directionOf("بعد"), directionOf("12 שלום"), directionOf("After بعد"), directionOf("")]).toEqual(["rtl", "rtl", "ltr", "ltr"]);
  });
});
