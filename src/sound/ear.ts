// What can be heard at any moment of a sound. Everything is worked out from
// the samples and a time alone, so the preview, a thumbnail and the finished
// video all show exactly the same picture for the same moment.
import { strengths } from "./fft";

/** Decoded sound. The channels may be the live memory of an AudioBuffer. */
export type Sound = { rate: number; length: number; left: Float32Array; right?: Float32Array };

export const lengthOf = (sound: Sound): number => sound.length / sound.rate;

/** Readings per second. */
const pace = 60;
const slice = 2048;
const lowest = 40;
const highest = 15_500;
/** The range between silence and full height, in decibels. */
export const range = 62;
/** Most music gets quieter towards the treble. This evens it out, in decibels per octave around 1 kHz. */
const tilt = 2.4;
/** How far a level sinks from one reading to the next, once the sound is gone. */
const sink = 0.034;
const memory = 14;

type Bands = { low: Uint16Array; high: Uint16Array; centre: Float32Array; lift: Float32Array };

const clamp = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

export class Ear {
  private readonly spectra = new Map<number, Float32Array>();
  private readonly plans = new Map<number, Bands>();
  private readonly raw = new Map<string, Float32Array>();

  /** `lift` is added in decibels, so that quiet recordings fill the picture too. */
  constructor(
    readonly sound: Sound,
    readonly lift = 0,
  ) {}

  /** The strength of every frequency at one reading. */
  private spectrum(tick: number): Float32Array {
    const kept = this.spectra.get(tick);
    if (kept) return kept;
    // The oldest reading makes room, and its memory is used again.
    const oldest = this.spectra.size >= 240 ? this.spectra.keys().next().value : undefined;
    const room = oldest === undefined ? undefined : this.spectra.get(oldest);
    if (oldest !== undefined) this.spectra.delete(oldest);
    const fresh = strengths(this.sound.left, this.sound.right, (tick / pace) * this.sound.rate, slice, room);
    this.spectra.set(tick, fresh);
    return fresh;
  }

  /** Which part of the spectrum belongs to each of `count` bands, evenly spaced to the ear. */
  private plan(count: number): Bands {
    const known = this.plans.get(count);
    if (known) return known;
    const top = Math.min(highest, this.sound.rate / 2);
    const last = slice / 2 - 1;
    const edge = (index: number) => (lowest * (top / lowest) ** (index / count) * slice) / this.sound.rate;
    const plan: Bands = { low: new Uint16Array(count), high: new Uint16Array(count), centre: new Float32Array(count), lift: new Float32Array(count) };
    for (let band = 0; band < count; band += 1) {
      const from = edge(band);
      const to = edge(band + 1);
      plan.low[band] = Math.min(last, Math.ceil(from));
      plan.high[band] = Math.min(last, Math.floor(to));
      plan.centre[band] = Math.min(last - 0.001, Math.max(1, (from + to) / 2));
      plan.lift[band] = tilt * Math.log2((plan.centre[band] * this.sound.rate) / slice / 1000) + this.lift;
    }
    this.plans.set(count, plan);
    return plan;
  }

  /** The levels at one instant, without any memory of what was before. Don't change the list you get. */
  instant(time: number, count: number): Float32Array {
    return this.reading(Math.round(time * pace), count);
  }

  private reading(tick: number, count: number): Float32Array {
    const key = `${count}:${tick}`;
    const kept = this.raw.get(key);
    if (kept) return kept;
    const spectrum = this.spectrum(tick);
    const plan = this.plan(count);
    const levels = new Float32Array(count);
    for (let band = 0; band < count; band += 1) {
      let peak = 0;
      for (let bin = plan.low[band]; bin <= plan.high[band]; bin += 1) if (spectrum[bin] > peak) peak = spectrum[bin];
      if (!peak) {
        // A band narrower than one step of the spectrum reads between two of them.
        const bin = Math.floor(plan.centre[band]);
        const part = plan.centre[band] - bin;
        peak = spectrum[bin] * (1 - part) + spectrum[bin + 1] * part;
      }
      levels[band] = clamp(1 + (20 * Math.log10(Math.max(peak, 1e-7)) + plan.lift[band]) / range);
    }
    if (this.raw.size > 3000) for (const old of [...this.raw.keys()].slice(0, 1000)) this.raw.delete(old);
    this.raw.set(key, levels);
    return levels;
  }

  /**
   * How high `count` bands stand at `time`, from bass to treble, 0 to 1.
   * They jump up with the sound and sink slowly after it.
   */
  levels(time: number, count: number, gain = 1): Float32Array {
    const tick = Math.round(time * pace);
    const levels = Float32Array.from(this.reading(tick, count));
    for (let back = 1; back <= memory; back += 1) {
      const before = this.reading(tick - back, count);
      const lost = back * sink;
      for (let band = 0; band < count; band += 1) {
        const left = before[band] - lost;
        if (left > levels[band]) levels[band] = left;
      }
    }
    if (gain !== 1) for (let band = 0; band < count; band += 1) levels[band] = clamp(levels[band] * gain);
    return levels;
  }

  /** The bass alone, 0 to 1: 40 to about 130 Hz. */
  bass(time: number): number {
    const levels = this.levels(time, 40);
    let sum = 0;
    for (let band = 0; band < 8; band += 1) sum += levels[band];
    return sum / 8;
  }

  /** The strongest tone at `time` in hertz, or 0 in silence. */
  tone(time: number): number {
    const spectrum = this.spectrum(Math.round(time * pace));
    let best = 1;
    for (let bin = 2; bin < spectrum.length - 1; bin += 1) if (spectrum[bin] > spectrum[best]) best = bin;
    if (spectrum[best] < 0.0008) return 0;
    // A parabola through the three highest points finds the peak between two steps.
    const [a, b, c] = [spectrum[best - 1], spectrum[best], spectrum[best + 1]].map((value) => Math.log(Math.max(value, 1e-9)));
    const shift = a - 2 * b + c === 0 ? 0 : (0.5 * (a - c)) / (a - 2 * b + c);
    return ((best + shift) * this.sound.rate) / slice;
  }

  /** Loudness around `time` in decibels below full scale. */
  loudness(time: number, seconds = 0.05): number {
    const { left, right, rate, length } = this.sound;
    const from = Math.max(0, Math.round((time - seconds / 2) * rate));
    const to = Math.min(length, Math.round((time + seconds / 2) * rate));
    let sum = 0;
    for (let at = from; at < to; at += 1) sum += right ? (left[at] ** 2 + right[at] ** 2) / 2 : left[at] ** 2;
    return to > from ? 10 * Math.log10(sum / (to - from) + 1e-10) : -100;
  }

  /**
   * The wave itself: `count` samples spread over `seconds` around `time`.
   * It starts where the wave crosses zero upwards, so a steady tone stands still.
   */
  wave(time: number, seconds: number, count: number, side: "left" | "right" = "left"): Float32Array {
    const channel = (side === "right" && this.sound.right) || this.sound.left;
    const { left, rate } = this.sound;
    const span = seconds * rate;
    const wanted = Math.round(time * rate - span / 2);
    let start = wanted;
    const search = Math.min(span / 2, rate / 45);
    for (let at = wanted; at < wanted + search; at += 1) {
      if ((left[at - 1] ?? 0) < 0 && (left[at] ?? 0) >= 0) {
        start = at;
        break;
      }
    }
    const out = new Float32Array(count);
    for (let i = 0; i < count; i += 1) out[i] = channel[Math.round(start + (i / (count - 1)) * span)] ?? 0;
    return out;
  }
}

const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

/** The name of the nearest note: 440 is "A4". */
export function noteName(hertz: number): string {
  if (hertz <= 0) return "";
  const key = Math.round(69 + 12 * Math.log2(hertz / 440));
  return `${notes[((key % 12) + 12) % 12]}${Math.floor(key / 12) - 1}`;
}
