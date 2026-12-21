import { expect, it } from "vitest";
import { fft, originalBeat, bands } from "./spectrum";
it("identifies a known spectral peak with coherent gain", () => {
  const frame = Float32Array.from(
    { length: 2048 },
    (_, i) => Math.sin((2 * Math.PI * i * 110) / 2048) * 0.7,
  );
  const mag = fft(frame, 1024);
  expect(mag.indexOf(Math.max(...mag))).toBe(110);
  expect(mag[110]).toBeCloseTo(0.7, 2);
});
it("handles short silence, including clip edges", () => {
  expect(bands(new Float32Array(6), 44100, 0, 1, 6)).toEqual([
    0, 0, 0, 0, 0, 0,
  ]);
});
it("synthesizes normalized PCM deterministically", () => {
  const a = originalBeat(8000, 0.5);
  expect(a.length).toBe(4000);
  expect(Math.max(...a)).toBeLessThan(1);
  expect(a[123]).toBe(originalBeat(8000, 0.5)[123]);
});
