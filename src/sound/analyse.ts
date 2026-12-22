// Listens through a whole track once and writes down what the page needs to
// know before it plays: how loud it is where, which tones sound, and the beat.
import { beatsOf, type Beats } from "./beat";
import { range, type Sound } from "./ear";
import { strengths } from "./fft";

export type Analysis = {
  seconds: number;
  /** Loudness, 0 to 1, `pace` times a second. */
  loud: Float32Array;
  /** How far the wave swings in each of these readings, 0 to 1. */
  swing: Float32Array;
  beats: Beats;
  /** Decibels to add so that this recording fills the picture. */
  lift: number;
  /** A coarse picture of all tones: `tones` levels from bass to treble, `cellPace` times a second. */
  cells: Float32Array;
  /** For each tone, the level above which it stands out in this track. */
  typical: Float32Array;
};

export const pace = 100;
export const cellPace = 8;
export const tones = 24;
const slice = 1024;

/** Every `factor` samples become one. Good enough to listen for beats, and much faster. */
export function thin(channel: Float32Array, factor: number, from = 0, to = channel.length): Float32Array {
  if (factor === 1) return channel.slice(from, to);
  const out = new Float32Array(Math.floor((to - from) / factor));
  for (let i = 0; i < out.length; i += 1) {
    let sum = 0;
    for (let j = 0; j < factor; j += 1) sum += channel[from + i * factor + j];
    out[i] = sum / factor;
  }
  return out;
}

export const factorFor = (rate: number): number => Math.max(1, Math.round(rate / 24_000));

/** `thinned` is the sound at about 24 kHz. `report` hears how far it is, from 0 to 1. */
export function analyse(thinned: Sound, report?: (part: number) => void): Analysis {
  const { rate, length, left, right } = thinned;
  const seconds = length / rate;
  const count = Math.max(1, Math.floor(seconds * pace) + 1);
  const top = Math.min(10_500, rate / 2);
  const edges = Array.from({ length: tones + 1 }, (_, i) => (45 * (top / 45) ** (i / tones) * slice) / rate);
  const lows = edges.slice(0, -1).map((edge) => Math.max(1, Math.round(edge)));
  const highs = lows.map((low, i) => Math.max(low, Math.min(slice / 2 - 1, Math.round(edges[i + 1]) - 1)));
  // The same evening-out towards the treble as in the ear.
  const lifts = lows.map((low, i) => 2.4 * Math.log2((((low + highs[i]) / 2) * rate) / slice / 1000));

  const loud = new Float32Array(count);
  const levels = new Float32Array(count * tones);
  const flux = new Float32Array(count);
  const spectrum = new Float32Array(slice / 2);
  let before = new Float32Array(tones);
  let now = new Float32Array(tones);
  for (let i = 0; i < count; i += 1) {
    strengths(left, right, (i / pace) * rate, slice, spectrum);
    let change = 0;
    let power = 0;
    for (let tone = 0; tone < tones; tone += 1) {
      let peak = 0;
      for (let bin = lows[tone]; bin <= highs[tone]; bin += 1) {
        const value = spectrum[bin];
        if (value > peak) peak = value;
        power += value * value;
      }
      levels[i * tones + tone] = 20 * Math.log10(Math.max(peak, 1e-6)) + lifts[tone];
      now[tone] = Math.log1p(peak * 400);
      // The low end carries the beat in most music, so it counts more.
      if (i && now[tone] > before[tone]) change += (now[tone] - before[tone]) * (tone < tones / 4 ? 2.5 : 1);
    }
    flux[i] = change;
    loud[i] = 10 * Math.log10(power + 1e-10);
    [before, now] = [now, before];
    if (report && i % 1500 === 1499) report(i / count);
  }

  // The loudest tenth of the track decides how much a quiet recording is lifted.
  const peaks = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let peak = -200;
    for (let tone = 0; tone < tones; tone += 1) if (levels[i * tones + tone] > peak) peak = levels[i * tones + tone];
    peaks[i] = peak;
  }
  const lift = Math.max(-8, Math.min(34, -7 - share(peaks, 0.9)));
  for (let i = 0; i < levels.length; i += 1) levels[i] = Math.max(0, Math.min(1, 1 + (levels[i] + lift) / range));

  // Loudness between the quiet and the loud parts of this track, over 36 decibels at least.
  const high = share(loud, 0.97);
  const low = Math.min(high - 36, Math.max(share(loud, 0.02), high - 48));
  for (let i = 0; i < count; i += 1) loud[i] = Math.max(0, Math.min(1, (loud[i] - low) / (high - low)));

  // The outline of the wave, against the furthest swing of the track.
  const swing = new Float32Array(count);
  let most = 1e-4;
  for (let i = 0; i < count; i += 1) {
    const to = Math.min(length, Math.floor(((i + 1) / pace) * rate));
    for (let at = Math.floor((i / pace) * rate); at < to; at += 1) swing[i] = Math.max(swing[i], Math.abs(left[at]), right ? Math.abs(right[at]) : 0);
    most = Math.max(most, swing[i]);
  }
  for (let i = 0; i < count; i += 1) swing[i] /= most;

  // The lowest third of the tones is the bass, which decides how hard a beat hits.
  const third = tones / 3;
  const bass = new Float32Array(count);
  for (let i = 0; i < count; i += 1) for (let tone = 0; tone < third; tone += 1) bass[i] += levels[i * tones + tone] / third;

  const cellCount = Math.max(1, Math.ceil(seconds * cellPace));
  const cells = new Float32Array(cellCount * tones);
  for (let i = 0; i < count; i += 1) {
    const cell = Math.min(cellCount - 1, Math.floor((i / pace) * cellPace));
    for (let tone = 0; tone < tones; tone += 1) {
      const value = levels[i * tones + tone];
      if (value > cells[cell * tones + tone]) cells[cell * tones + tone] = value;
    }
  }
  const typical = new Float32Array(tones);
  for (let tone = 0; tone < tones; tone += 1) typical[tone] = Math.max(0.12, share(Float32Array.from({ length: cellCount }, (_, i) => cells[i * tones + tone]), 0.52));

  return { seconds, loud, swing, beats: beatsOf(flux, bass, pace), lift, cells, typical };
}

/** The value that this share of the list stays below. */
function share(list: Float32Array, part: number): number {
  const sorted = Float32Array.from(list).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0;
}

/** A reading between two others: `list` holds `width` values for every step of `perSecond`. */
export function between(list: Float32Array, perSecond: number, time: number, width = 1, offset = 0): number {
  const at = Math.max(0, time * perSecond);
  const i = Math.floor(at);
  const last = list.length / width - 1;
  if (i >= last) return list[last * width + offset] ?? 0;
  const part = at - i;
  return list[i * width + offset] * (1 - part) + list[(i + 1) * width + offset] * part;
}
