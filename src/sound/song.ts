// "After midnight", the song this app brings along. It is a score and a small
// synthesizer: nothing is recorded and nothing is downloaded.
import type { Sound } from "./ear";
import { bar, bars, beat, score, songSeconds, type Syllable, type Vowel } from "./score";

export const rate = 48_000;

const tau = 2 * Math.PI;
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** A repeatable stream of numbers between 0 and 1. */
function dice(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4_294_967_296;
  };
}

const wide = 2048;
/** One turn of a sawtooth, made of only as many overtones as fit below 15 kHz. */
const saws = Array.from({ length: 9 }, (_, octave) => {
  const overtones = Math.max(1, Math.min(320, Math.floor(15_000 / (27.5 * 2 ** (octave + 1)))));
  const table = new Float32Array(wide + 1);
  for (let k = 1; k <= overtones; k += 1) {
    // Rounding the last overtones off avoids ringing at the edge.
    const soft = Math.cos((Math.PI / 2) * (k / (overtones + 1))) ** 2;
    for (let i = 0; i < wide; i += 1) table[i] += (Math.sin((tau * k * i) / wide) / k) * soft * 0.6;
  }
  table[wide] = table[0];
  return table;
});
const sine = Float32Array.from({ length: wide + 1 }, (_, i) => Math.sin((tau * i) / wide));
const sawFor = (frequency: number) => saws[Math.max(0, Math.min(8, Math.floor(Math.log2(frequency / 27.5))))];
function read(table: Float32Array, phase: number): number {
  const at = (phase - Math.floor(phase)) * wide;
  const i = at | 0;
  return table[i] + (table[i + 1] - table[i]) * (at - i);
}

/** A filter whose corner can move without clicks (state variable, trapezoidal). */
class Filter {
  private a = 0;
  private b = 0;
  private g = 0;
  private k = 1;
  private d = 1;
  band = 0;
  high = 0;
  set(frequency: number, focus = 0.8): void {
    this.g = Math.tan((Math.PI * Math.min(frequency, rate * 0.45)) / rate);
    this.k = 1 / focus;
    this.d = 1 / (1 + this.g * (this.g + this.k));
  }
  /** Returns the part below the corner; `band` and `high` hold the rest. */
  run(input: number): number {
    const over = input - this.b;
    const middle = this.d * (this.a + this.g * over);
    const low = this.b + this.g * middle;
    this.a = 2 * middle - this.a;
    this.b = 2 * low - this.b;
    this.band = middle * this.k;
    this.high = input - this.band - low;
    return low;
  }
}

/** The four chords of the song: A minor, F, C and G. The bass takes the root. */
const chords = [
  { root: 33, tones: [57, 60, 64, 67] },
  { root: 29, tones: [53, 57, 60, 64] },
  { root: 36, tones: [55, 60, 64, 67] },
  { root: 31, tones: [55, 59, 62, 67] },
] as const;
const chordAt = (index: number) => chords[index % 4];

/** Hears how far one player is, from 0 to 1. */
type Tick = (part: number) => void;
type Mix = { left: Float32Array; right: Float32Array };
const mixOf = (length: number): Mix => ({ left: new Float32Array(length), right: new Float32Array(length) });

// What plays in which bar, counted from 0.
const has = {
  kick: (index: number) => index < 8 || (index >= 12 && index < 22),
  bass: (index: number) => index < 8 || (index >= 12 && index < 20),
  rolling: (index: number) => index >= 12 && index < 20,
  clap: (index: number) => (index >= 2 && index < 8) || (index >= 12 && index < 22),
  hat: (index: number) => (index >= 2 && index < 8) || (index >= 12 && index < 22),
};

/** Everything else steps back for a moment when the kick drum hits. */
const duck = (time: number) => (has.kick(Math.floor(time / bar)) ? 1 - 0.72 * Math.exp(-(time % beat) / 0.1) : 1);

function drums(dry: Mix, wet: Mix, random: () => number, tick: Tick): void {
  const add = (from: number, seconds: number, make: (t: number, i: number) => number, pan = 0, send = 0) => {
    const start = Math.round(from * rate);
    const end = Math.min(dry.left.length, start + Math.round(seconds * rate));
    for (let at = start; at < end; at += 1) {
      const value = make((at - start) / rate, at - start);
      dry.left[at] += value * (1 - Math.max(0, pan));
      dry.right[at] += value * (1 + Math.min(0, pan));
      if (send) {
        wet.left[at] += value * send;
        wet.right[at] += value * send;
      }
    }
  };
  const kick = (from: number, level = 1) =>
    add(from, 0.42, (t) => {
      const body = Math.sin(tau * (47 * t + (120 / 30) * (1 - Math.exp(-30 * t)))) * Math.exp(-t * 7.5) * Math.min(1, (0.42 - t) * 30);
      return level * (0.78 * body + 0.3 * (random() - 0.5) * Math.exp(-t * 420));
    });
  const hat = (from: number, level: number, fall: number, pan: number) => {
    const cut = new Filter();
    cut.set(8200, 0.9);
    add(
      from,
      Math.min(0.32, 5 / fall),
      (t) => {
        cut.run(random() - 0.5);
        return level * cut.high * Math.exp(-t * fall) * Math.min(1, t * 4000);
      },
      pan,
      0.05,
    );
  };
  const clap = (from: number, level: number) => {
    const body = new Filter();
    body.set(1500, 1.1);
    add(
      from,
      0.3,
      (t) => {
        body.run(random() - 0.5);
        const hands = Math.exp(-(t % 0.011) * 190) * (t < 0.033 ? 1 : 0) + (t >= 0.033 ? Math.exp(-(t - 0.033) * 17) : 0);
        return level * body.band * hands;
      },
      0,
      0.3,
    );
  };
  for (let index = 0; index < bars; index += 1) {
    const from = index * bar;
    const loud = index >= 12;
    for (let step = 0; step < 4; step += 1) {
      const at = from + step * beat;
      if (has.kick(index)) kick(at);
      if (has.clap(index) && step % 2 === 1) clap(at, loud ? 0.95 : 0.55);
      if (has.hat(index)) {
        hat(at + beat / 2, loud ? 0.42 : 0.26, loud ? 11 : 24, 0.25);
        if (loud) for (const part of [0.25, 0.75]) hat(at + part * beat, 0.16, 46, -0.35);
      }
    }
    tick((index + 1) / bars);
  }
  // The bar before the drop: a roll that gets denser and louder, then a breath of silence.
  for (let step = 0; step < 14; step += 1) {
    const at = 11 * bar + (step < 6 ? step * 0.25 : 1.5 + (step - 6) * 0.0625);
    if (at < 11 * bar + 1.72) clap(at, 0.12 + step * 0.035);
  }
  // A sweep of noise that rises towards the drop, and the splash after it.
  const sweep = new Filter();
  add(
    10 * bar,
    2 * bar - 0.25,
    (t, i) => {
      const part = t / (2 * bar - 0.25);
      if (i % 32 === 0) sweep.set(400 * 20 ** part, 2.2);
      sweep.run(random() - 0.5);
      return sweep.band * 0.3 * part ** 2;
    },
    0,
    0.25,
  );
  for (const at of [12 * bar, 16 * bar]) {
    const splash = new Filter();
    splash.set(5200, 0.7);
    add(
      at,
      2.4,
      (t) => {
        splash.run(random() - 0.5);
        return splash.high * 0.24 * Math.exp(-t * 2.2) * Math.min(1, (2.4 - t) * 5);
      },
      0,
      0.2,
    );
  }
}

function bassLine(dry: Mix): void {
  for (let index = 0; index < bars; index += 1) {
    if (!has.bass(index)) continue;
    const { root } = chordAt(index);
    // Between the kicks: once per beat at first, rolling after the drop.
    const steps = has.rolling(index) ? [0.25, 0.5, 0.75] : [0.5];
    for (let step = 0; step < 4; step += 1) {
      for (const part of steps) {
        const high = part === 0.75 && step % 2 === 1;
        const note = root + 12 + (high ? 12 : 0);
        const frequency = hertz(note);
        const table = sawFor(frequency);
        const from = Math.round((index * bar + (step + part) * beat) * rate);
        const seconds = has.rolling(index) ? 0.118 : 0.21;
        const count = Math.round(seconds * rate);
        const filter = new Filter();
        const turn = frequency / rate;
        for (let i = 0; i < count; i += 1) {
          const t = i / rate;
          if (i % 32 === 0) filter.set(220 + 1500 * Math.exp(-t * 17), 1.3);
          const shape = Math.min(1, t * 260) * Math.min(1, (seconds - t) * 160);
          const value = (filter.run(read(table, turn * i)) * 0.5 + read(sine, (turn * i) / 2) * 0.34) * shape * 0.62;
          dry.left[from + i] += value;
          dry.right[from + i] += value;
        }
      }
    }
  }
}

/** Adds a steady tone to `out`, starting at `phase`. */
function addTone(out: Float32Array, count: number, table: Float32Array, frequency: number, phase: number): void {
  const step = (frequency / rate) * wide;
  let at = phase * wide;
  for (let i = 0; i < count; i += 1) {
    const low = at | 0;
    out[i] += table[low] + (table[low + 1] - table[low]) * (at - low);
    at += step;
    if (at >= wide) at -= wide;
  }
}

function pads(dry: Mix, wet: Mix, random: () => number, tick: Tick): void {
  const opening = (time: number) => {
    const index = time / bar;
    if (index < 8) return 700 + 60 * index;
    if (index < 12) return 800 * 4 ** ((index - 8) / 4);
    if (index < 20) return 2500;
    return 2500 * 0.2 ** ((index - 20) / 4);
  };
  const room = Math.round((bar + 0.5) * rate);
  const left = new Float32Array(room);
  const right = new Float32Array(room);
  for (let index = 0; index < bars; index += 1) {
    const last = index === bars - 1;
    const { tones } = chordAt(last ? 0 : index);
    const from = index * bar;
    const seconds = Math.min(songSeconds - from, last ? bar : bar + 0.5);
    const start = Math.round(from * rate);
    const count = Math.round(seconds * rate);
    left.fill(0);
    right.fill(0);
    // Every note stands twice, a little apart in pitch, once on each side.
    for (const note of tones) {
      const table = sawFor(hertz(note));
      addTone(left, count, table, hertz(note - 0.08), random());
      addTone(right, count, table, hertz(note + 0.08), random());
    }
    const a = new Filter();
    const b = new Filter();
    // Break and drop carry the chords, the verses only hint at them.
    const level = index < 8 ? 0.05 : index < 12 ? 0.092 : index < 20 ? 0.104 : 0.082;
    let shape = 0;
    for (let i = 0; i < count; i += 1) {
      if (i % 32 === 0) {
        const t = i / rate;
        a.set(opening(from + t), 0.75);
        b.set(opening(from + t), 0.75);
        shape = Math.min(1, t * 7) * Math.min(1, (seconds - t) * (last ? 0.9 : 2.2)) * duck(from + t) * level;
      }
      const x = a.run(left[i]) * shape;
      const y = b.run(right[i]) * shape;
      dry.left[start + i] += x;
      dry.right[start + i] += y;
      wet.left[start + i] += x * 0.5;
      wet.right[start + i] += y * 0.5;
    }
    tick((index + 1) / bars);
  }
}

function plucks(dry: Mix, wet: Mix, echo: Mix, tick: Tick): void {
  const order = [0, 2, 1, 3, 2, 0, 3, 1];
  for (let index = 0; index < bars - 1; index += 1) {
    const { tones } = chordAt(index);
    const fast = index >= 8 && index < 20;
    const quiet = index >= 4 && index < 8 ? 0.55 : index >= 20 ? 1 - (index - 20) * 0.25 : 1;
    const steps = fast ? 16 : 8;
    for (let step = 0; step < steps; step += 1) {
      const frequency = hertz(tones[order[step % 8]] + 12 + (index >= 8 && step % 8 > 5 ? 12 : 0));
      const table = sawFor(frequency);
      const from = Math.round((index * bar + (step * bar) / steps) * rate);
      const count = Math.min(Math.round(0.42 * rate), dry.left.length - from);
      const filter = new Filter();
      const pan = step % 2 ? 0.3 : -0.3;
      const level = 0.17 * quiet * (step % 4 === 0 ? 1.15 : 0.9);
      const step1 = frequency / rate;
      let shape = 0;
      for (let i = 0; i < count; i += 1) {
        if (i % 16 === 0) {
          const t = i / rate;
          filter.set(700 + (index >= 12 ? 4200 : 2600) * Math.exp(-t * 16), 1.6);
          shape = Math.exp(-t * 9) * Math.min(1, (t + 0.0003) * 500) * Math.min(1, (count / rate - t) * 40) * level * (0.45 + 0.55 * duck(from / rate + t));
        }
        const value = filter.run(read(table, step1 * i) * 0.7 + read(sine, step1 * i) * 0.5) * shape;
        const a = value * (1 - Math.max(0, pan));
        const b = value * (1 + Math.min(0, pan));
        dry.left[from + i] += a;
        dry.right[from + i] += b;
        wet.left[from + i] += a * 0.35;
        wet.right[from + i] += b * 0.35;
        echo.left[from + i] += a * 0.4;
        echo.right[from + i] += b * 0.4;
      }
    }
    tick((index + 1) / bars);
  }
}

/** The first three resonances of the mouth for each vowel, in hertz. */
const vowels: Record<Vowel, readonly [number, number, number]> = {
  a: [850, 1300, 2800],
  e: [600, 2050, 2850],
  i: [320, 2500, 3250],
  ih: [440, 2100, 2950],
  o: [560, 900, 2650],
  u: [370, 950, 2650],
  uh: [740, 1300, 2750],
  er: [500, 1450, 2300],
};

function voice(dry: Mix, wet: Mix, echo: Mix, random: () => number, tick: Tick): void {
  for (const [line, { bar: first, words, bend = 0 }] of score.entries()) {
    const syllables = words.flatMap(([, ...parts]) => parts as Syllable[]);
    const loud = first >= 12;
    const mouth = [new Filter(), new Filter(), new Filter()];
    const body = new Filter();
    body.set(900, 0.7);
    let phase = 0;
    let upper = 0;
    let pitch = syllables[0][2];
    for (const [number, [at, beats, note, vowel, to]] of syllables.entries()) {
      const start = first * bar + at * beat;
      const seconds = beats * beat;
      const last = number === syllables.length - 1;
      const count = Math.round((seconds + (last ? 0.12 : 0)) * rate);
      const from = Math.round(start * rate);
      let frequency = hertz(pitch);
      for (let i = 0; i < count; i += 1) {
        const t = i / rate;
        const part = Math.min(1, t / seconds);
        if (i % 16 === 0) {
          // The voice slides into each note and starts to swing on the long ones.
          pitch += (note - pitch) * 0.0143;
          const swing = Math.min(1, Math.max(0, t - 0.28) * 3) * 0.22 * Math.sin(tau * 5.4 * t);
          const sag = last && bend ? bend * Math.min(1, Math.max(0, part - 0.45) * 2.4) : 0;
          frequency = hertz(pitch + swing + sag);
        }
        phase += frequency / rate;
        upper += (frequency * 2) / rate;
        if (phase >= 1) phase -= 1;
        if (upper >= 1) upper -= 1;
        if (i % 32 === 0) {
          const a = vowels[vowel];
          const b = vowels[to ?? vowel];
          const move = to ? Math.min(1, Math.max(0, part - 0.35) * 2) : 0;
          for (let k = 0; k < 3; k += 1) mouth[k].set(a[k] + (b[k] - a[k]) * move, 5 + k * 1.5);
        }
        const source = read(sawFor(frequency), phase) + (random() - 0.5) * 0.05;
        let value = body.run(source) * 0.34;
        mouth[0].run(source);
        mouth[1].run(source);
        mouth[2].run(source);
        value += mouth[0].band * 0.62 + mouth[1].band * 0.4 + mouth[2].band * 0.24;
        if (loud) value += read(sawFor(frequency * 2), upper) * 0.1;
        // A short dip between syllables keeps them apart.
        const open = Math.min(1, 0.25 + t * 24);
        const close = last ? Math.min(1, Math.max(0, count / rate - t) * 8) : 0.3 + 0.7 * Math.min(1, (seconds - t) * 22);
        value *= open * close * (loud ? 0.33 : 0.36);
        const where = from + i;
        dry.left[where] += value;
        dry.right[where] += value;
        wet.left[where] += value * 0.34;
        wet.right[where] += value * 0.34;
        echo.left[where] += value * 0.26;
        echo.right[where] += value * 0.12;
      }
    }
    tick((line + 1) / score.length);
  }
}

/** Repeats that hop from side to side, a dotted eighth apart. */
function addEcho(send: Mix, dry: Mix, wet: Mix): void {
  const gap = Math.round(0.75 * beat * rate);
  const soft = [0, 0];
  const { left, right } = send;
  for (let i = gap; i < left.length; i += 1) {
    soft[0] += (right[i - gap] - soft[0]) * 0.32;
    soft[1] += (left[i - gap] - soft[1]) * 0.32;
    const a = soft[0] * 0.5;
    const b = soft[1] * 0.5;
    left[i] += a;
    right[i] += b;
    dry.left[i] += a;
    dry.right[i] += b;
    wet.left[i] += a * 0.3;
    wet.right[i] += b * 0.3;
  }
}

/** A room around it: eight rings of echoes and four smears per side (after Schroeder and Moorer). */
function addRoom(send: Mix, dry: Mix, level: number, tick: Tick): void {
  const rings = [1214, 1293, 1390, 1476, 1548, 1623, 1695, 1760];
  const smears = [605, 480, 371, 245];
  for (const [input, output, offset] of [[send.left, dry.left, 0], [send.right, dry.right, 25]] as const) {
    const sum = new Float32Array(input.length);
    for (const [ring, size] of rings.entries()) {
      tick((ring / rings.length + (offset ? 1 : 0)) / 2);
      const memory = new Float32Array(size + offset);
      let at = 0;
      let dull = 0;
      for (let i = 0; i < input.length; i += 1) {
        const back = memory[at];
        dull += (back - dull) * 0.68;
        memory[at] = input[i] * 0.03 + dull * 0.86;
        at = at + 1 === memory.length ? 0 : at + 1;
        sum[i] += back;
      }
    }
    for (const size of smears) {
      const memory = new Float32Array(size + offset);
      let at = 0;
      for (let i = 0; i < sum.length; i += 1) {
        const back = memory[at];
        const value = sum[i];
        memory[at] = value + back * 0.5;
        at = at + 1 === memory.length ? 0 : at + 1;
        sum[i] = back - value;
      }
    }
    for (let i = 0; i < output.length; i += 1) output[i] += sum[i] * level;
  }
}

/** Plays the whole score. Takes a second or two, so it runs in a worker. */
export function playSong(report: (part: number) => void = () => undefined): Sound {
  const length = songSeconds * rate;
  const dry = mixOf(length);
  const wet = mixOf(length);
  const echo = mixOf(length);
  const random = dice(4711);
  // Each with the share of the time it takes, so that the progress is even.
  const players: readonly [share: number, play: (tick: Tick) => void][] = [
    [0.13, (tick) => pads(dry, wet, random, tick)],
    [0.21, (tick) => plucks(dry, wet, echo, tick)],
    [0.3, (tick) => voice(dry, wet, echo, random, tick)],
    [0.15, (tick) => drums(dry, wet, random, tick)],
    [0.03, () => bassLine(dry)],
    [0.02, () => addEcho(echo, dry, wet)],
    [0.11, (tick) => addRoom(wet, dry, 3.2, tick)],
  ];
  let done = 0;
  for (const [share, play] of players) {
    play((part) => report(done + share * part));
    done += share;
    report(done);
  }
  // Loud moments bend instead of breaking, and the end fades away.
  let peak = 0;
  for (const side of [dry.left, dry.right]) {
    for (let i = 0; i < length; i += 1) {
      side[i] = Math.tanh(side[i] * 1.15);
      const height = Math.abs(side[i]);
      if (height > peak) peak = height;
    }
  }
  const scale = 0.89 / (peak || 1);
  const fade = rate * 1.4;
  for (const side of [dry.left, dry.right]) for (let i = 0; i < length; i += 1) side[i] *= scale * Math.min(1, (length - i) / fade);
  return { rate, length, left: dry.left, right: dry.right };
}
