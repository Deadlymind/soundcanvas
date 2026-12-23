import { expect, it } from "vitest";
import { fft, originalBeat, bands } from "./spectrum";
import { overview, waveFile } from "./clip";
import { timecode } from "./media";
it("shows precise trims despite fractional arithmetic and minute rollover", () => {
  expect(timecode(16 - 15.9)).toBe("0:00.10");
  expect(timecode(59.999)).toBe("1:00.00");
  expect(timecode(62.75)).toBe("1:02.75");
});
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
it("reacts to a right-only signal and does not cancel inverted stereo", () => {
  const tone = Float32Array.from({ length: 2048 }, (_, i) =>
    Math.sin((i * Math.PI) / 4),
  );
  const mono = bands(tone, 8192, 0.125, 1);
  expect(Math.max(...mono)).toBeGreaterThan(0.9);
  expect(bands(new Float32Array(2048), 8192, 0.125, 1, 90, tone)).toEqual(mono);
  expect(
    bands(
      tone,
      8192,
      0.125,
      1,
      90,
      tone.map((v) => -v),
    ),
  ).toEqual(mono);
});

const samples = [
  Float32Array.of(0, -1.2, 0.5, 0),
  Float32Array.of(0, 1.1, -0.5, 0.75),
];
const stereo = {
  sampleRate: 8000,
  numberOfChannels: 2,
  length: 4,
  getChannelData: (i: number) => samples[i],
};
it("keeps peaks from either channel within the waveform bounds", () => {
  expect(overview(stereo, 4)).toEqual([0, 1, 0.5, 0.75]);
});
it("writes the requested stereo frames as bounded, interleaved PCM16", async () => {
  const wav = waveFile(stereo, 1 / 8000, 2 / 8000);
  const data = new DataView(await wav.arrayBuffer());
  expect(wav.type).toEqual("audio/wav");
  expect(data.byteLength).toBe(52);
  expect(data.getUint32(4, true)).toBe(44);
  expect(data.getUint16(22, true)).toBe(2);
  expect(data.getUint32(24, true)).toBe(8000);
  expect(data.getUint32(28, true)).toBe(32000);
  expect(data.getUint32(40, true)).toBe(8);
  expect([44, 46, 48, 50].map((i) => data.getInt16(i, true))).toEqual([
    -32768, 32767, 16384, -16384,
  ]);
});
it("stops mono WAV at the last sample and rejects an empty selection", () => {
  expect(waveFile({ ...stereo, numberOfChannels: 1 }, 2 / 8000, 3).size).toBe(
    48,
  );
  expect(() => waveFile(stereo, 1, 3)).toThrow(/empty file/);
});
