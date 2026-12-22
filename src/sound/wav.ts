import type { Sound } from "./ear";

/** A stretch of the sound as a WAV file with 16 bits. `level` fades it in and out. */
export function wavOf({ rate, length, left, right }: Sound, start: number, end: number, level: (time: number) => number = () => 1): Blob {
  const channels = right ? [left, right] : [left];
  const from = Math.max(0, Math.min(length, Math.round(start * rate)));
  const to = Math.max(from, Math.min(length, Math.round(end * rate)));
  const step = channels.length * 2;
  const size = (to - from) * step;
  const bytes = new ArrayBuffer(44 + size);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, 36 + size, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * step, true);
  view.setUint16(32, step, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, size, true);
  let offset = 44;
  for (let i = from; i < to; i += 1) {
    const gain = level(i / rate);
    for (const channel of channels) {
      view.setInt16(offset, Math.max(-32_768, Math.min(32_767, Math.round(channel[i] * gain * 32_768))), true);
      offset += 2;
    }
  }
  return new Blob([bytes], { type: "audio/wav" });
}
