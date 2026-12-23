import { clamp, MediaIssue } from "./media";

type Samples = Pick<
  AudioBuffer,
  "sampleRate" | "length" | "numberOfChannels" | "getChannelData"
>;

function channels(audio: Samples) {
  return Array.from({ length: audio.numberOfChannels }, (_, i) =>
    audio.getChannelData(i),
  );
}

// Bounded work even for a ten-minute source. Preserve narrow transients on short tracks.
export function overview(audio: Samples, bars = 256) {
  const data = channels(audio);
  const stride = Math.max(1, Math.floor(audio.length / 500000));
  return Array.from({ length: bars }, (_, i) => {
    const from = Math.floor((i * audio.length) / bars);
    const to = Math.floor(((i + 1) * audio.length) / bars);
    let peak = 0;
    for (const channel of data) {
      for (let j = from; j < to; j += stride)
        peak = Math.max(peak, Math.abs(channel[j]));
    }
    return clamp(peak);
  });
}

export function waveFile(audio: Samples, start: number, duration: number) {
  const pcm = channels(audio);
  const rate = audio.sampleRate;
  const from = clamp(Math.round(start * rate), 0, audio.length);
  const to = clamp(Math.round((start + duration) * rate), from, audio.length);
  const align = pcm.length * 2;
  const size = (to - from) * align;
  if (!size || !Number.isFinite(size))
    throw new MediaIssue(
      "The browser returned an empty file. Try another format.",
    );
  const bytes = new ArrayBuffer(44 + size);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, 36 + size, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, pcm.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * align, true);
  view.setUint16(32, align, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, size, true);
  for (let i = from, offset = 44; i < to; i++) {
    for (let ch = 0; ch < pcm.length; ch++, offset += 2) {
      view.setInt16(
        offset,
        clamp(Math.round(pcm[ch][i] * 32768), -32768, 32767),
        true,
      );
    }
  }
  return new Blob([bytes], { type: "audio/wav" });
}
