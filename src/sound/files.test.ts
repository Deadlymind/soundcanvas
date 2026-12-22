import { describe, expect, it } from "vitest";
import { namesFrom } from "./song-file";
import { wavOf } from "./wav";

describe("names from a file", () => {
  it("reads title and artist", () => {
    expect(namesFrom("01 - The Kettles - Tea at Three.mp3")).toEqual({ artist: "The Kettles", title: "Tea at Three" });
    expect(namesFrom("Rain_on_tin.wav")).toEqual({ artist: "", title: "Rain on tin" });
    expect(namesFrom("Trio – Night – Live.flac")).toEqual({ artist: "Trio", title: "Night - Live" });
    expect(namesFrom("99 red things.m4a")).toEqual({ artist: "", title: "99 red things" });
    expect(namesFrom("")).toEqual({ artist: "", title: "" });
  });
});

describe("a WAV file", () => {
  const rate = 1000;
  const left = Float32Array.from({ length: rate }, (_, i) => (i < 500 ? 0.5 : -2));
  it("holds the wanted part, with a true header", async () => {
    const blob = wavOf({ rate, length: rate, left, right: new Float32Array(rate).fill(0.25) }, 0.4, 0.6);
    const view = new DataView(await blob.arrayBuffer());
    const word = (at: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
    expect([word(0), word(8), word(36)]).toEqual(["RIFF", "WAVE", "data"]);
    expect(view.getUint32(4, true)).toBe(blob.size - 8);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(rate);
    expect(view.getUint32(28, true)).toBe(rate * 4);
    expect(view.getUint32(40, true)).toBe(200 * 4);
    expect(view.getInt16(44, true)).toBe(16_384);
    expect(view.getInt16(46, true)).toBe(8192);
    // Too loud is cut off, not turned over.
    expect(view.getInt16(44 + 150 * 4, true)).toBe(-32_768);
  });
  it("fades, and is empty where there is nothing", async () => {
    const mono = { rate, length: rate, left };
    const view = new DataView(await wavOf(mono, 0, 0.5, (time) => time * 2).arrayBuffer());
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(44 + 250 * 2, true)).toBe(8192);
    expect(wavOf(mono, 5, 9).size).toBe(44);
  });
});
