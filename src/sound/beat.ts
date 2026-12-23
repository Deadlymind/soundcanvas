// Finds the beat. First the onsets: moments at which many frequencies get
// louder at once. Then the tempo: the distance at which the onsets repeat, in
// the whole song and, where the song gets faster or slower, passage by passage.
// Then the beats: the chain of onsets that keeps that distance best
// (dynamic programming after Ellis, "Beat Tracking by Dynamic Programming", 2007).

export type Beats = {
  /** Beats per minute, or 0 when the sound has no beat. */
  tempo: number;
  /** Its slowest and its fastest passage, when the song does not keep one tempo. */
  range?: readonly [number, number];
  /** When each beat falls, in seconds. */
  times: Float32Array;
  /** How hard it hits, 0 to 1. */
  force: Float32Array;
};

/** Removes the slow swell from the onsets and brings them to a common scale. */
function levelled(flux: Float32Array, pace: number): Float32Array {
  const reach = Math.round(pace * 0.4);
  const sums = new Float64Array(flux.length + 1);
  for (let i = 0; i < flux.length; i += 1) sums[i + 1] = sums[i] + flux[i];
  const out = new Float32Array(flux.length);
  let square = 0;
  for (let i = 0; i < flux.length; i += 1) {
    const from = Math.max(0, i - reach);
    const to = Math.min(flux.length, i + reach + 1);
    out[i] = Math.max(0, flux[i] - (sums[to] - sums[from]) / (to - from));
    square += out[i] ** 2;
  }
  const spread = Math.sqrt(square / Math.max(1, flux.length));
  if (spread > 1e-9) for (let i = 0; i < out.length; i += 1) out[i] /= spread;
  return out;
}

const slowest = 60;
const fastest = 200;

/** How well a tempo explains a sound that is `alike(lag)` after that many readings. */
function fits(alike: (lag: number) => number, tempo: number, pace: number): number {
  const lag = (60 / tempo) * pace;
  // People tap somewhere around 120. A tempo whose double also repeats is the safer guess.
  const taste = Math.exp(-0.5 * (Math.log2(tempo / 120) / 0.9) ** 2);
  return (alike(lag) + 0.5 * alike(lag * 2) + 0.25 * alike(lag / 2)) * taste;
}
/** Reads a list between its places. */
const between = (list: Float32Array, place: number): number => {
  const below = Math.floor(place);
  return below + 1 >= list.length ? 0 : list[below] * (1 - place + below) + list[below + 1] * (place - below);
};

/** How far the search for a tempo looks back: a little more than one beat at the slowest tempo, twice. */
const longestLag = (pace: number): number => Math.round(pace * 2.05);

/**
 * The tempo the onsets repeat at, between 60 and 200 beats a minute, and how
 * clearly they do so: 1 is a perfect repeat, 0 is what chance would do. The tempo is 0 when nothing repeats.
 */
function tempoOf(onsets: Float32Array, pace: number): { tempo: number; clear: number } {
  const nothing = { tempo: 0, clear: 0 };
  const longest = Math.min(onsets.length - 1, longestLag(pace));
  if (longest < pace) return nothing;
  const alike = new Float32Array(longest + 1);
  let own = 0;
  let total = 0;
  for (let i = 0; i < onsets.length; i += 1) {
    own += onsets[i] ** 2;
    total += onsets[i];
  }
  if (own < 1e-6) return nothing;
  for (let lag = 1; lag <= longest; lag += 1) {
    let sum = 0;
    for (let i = lag; i < onsets.length; i += 1) sum += onsets[i] * onsets[i - lag];
    alike[lag] = (sum / (onsets.length - lag)) * (onsets.length / own);
  }
  let best = 0;
  let found = 0;
  for (let tempo = slowest; tempo <= fastest; tempo += 0.25) {
    const score = fits((lag) => between(alike, lag), tempo, pace);
    if (score > best) {
      best = score;
      found = tempo;
    }
  }
  if (best <= 0.09) return nothing;
  // Onsets that fall anywhere are alike as well, by as much as their mean says.
  const chance = total ** 2 / (onsets.length * own);
  let top = 0;
  const gap = Math.round((60 / found) * pace);
  for (const lag of [gap, gap * 2]) for (let i = lag - 2; i <= Math.min(longest, lag + 2); i += 1) top = Math.max(top, alike[i]);
  return { tempo: found, clear: (top - chance) / (1 - chance) };
}

/** The search passage by passage: how many tempos to an octave, and how many seconds it listens to both sides. */
const steps = 60;
const earshot = 4;

/** How the sound around `middle` fits every tempo on the scale. Nothing where it is quiet. */
function passage(onsets: Float32Array, middle: number, pace: number, tempos: readonly number[], out: Float32Array): void {
  const reach = earshot * pace;
  const from = Math.max(0, middle - reach);
  const to = Math.min(onsets.length, middle + reach + 1);
  const bell = (i: number) => Math.cos(((i - middle) / (reach + 1)) * (Math.PI / 2)) ** 2;
  const weights = Float32Array.from({ length: Math.max(0, to - from) }, (_, i) => bell(from + i));
  let own = 0;
  let all = 0;
  for (let i = from; i < to; i += 1) {
    own += onsets[i] ** 2 * weights[i - from];
    all += weights[i - from];
  }
  if (own < 0.05 * all) return;
  const longest = longestLag(pace);
  const alike = new Float32Array(longest + 1);
  for (let lag = 1; lag <= longest; lag += 1) {
    const half = lag >> 1;
    let sum = 0;
    let weight = 0;
    for (let i = from + lag; i < to; i += 1) {
      const share = weights[i - half - from];
      sum += onsets[i] * onsets[i - lag] * share;
      weight += share;
    }
    alike[lag] = weight ? (sum / weight) * (all / own) : 0;
  }
  for (let i = 0; i < tempos.length; i += 1) out[i] = fits((lag) => between(alike, lag), tempos[i], pace);
}

/**
 * The tempo second by second, for a song that gets faster or slower, or changes
 * its speed at once. Undefined when one tempo explains the whole song as well.
 */
function tempoPath(onsets: Float32Array, pace: number, tempo: number): Float32Array | undefined {
  const rows = Math.ceil(onsets.length / pace);
  if (rows < 3 * earshot) return undefined;
  const count = Math.floor(Math.log2(fastest / slowest) * steps) + 1;
  const tempos = Array.from({ length: count }, (_, i) => slowest * 2 ** (i / steps));
  const fit = Array.from({ length: rows }, (_, row) => {
    const out = new Float32Array(count);
    passage(onsets, Math.min(onsets.length - 1, Math.round((row + 0.5) * pace)), pace, tempos, out);
    return out;
  });
  // The best way through all passages (Viterbi). A small step from one second to the next is cheap, a jump has to pay off.
  const jump = 1.5;
  const nearby = 6;
  const from: Int16Array[] = [];
  let score = fit[0];
  const topOf = (list: Float32Array) => list.reduce((best, value, i) => (value > list[best] ? i : best), 0);
  for (const here of fit.slice(1)) {
    const last = score;
    const top = topOf(last);
    const back = new Int16Array(count);
    score = here.map((value, i) => {
      let best = last[top] - jump;
      back[i] = top;
      for (let k = Math.max(0, i - nearby); k <= Math.min(count - 1, i + nearby); k += 1) {
        const other = last[k] - 0.02 * (k - i) ** 2;
        if (other > best) {
          best = other;
          back[i] = k;
        }
      }
      return best + value;
    });
    from.push(back);
  }
  const places = new Array<number>(rows);
  places[rows - 1] = topOf(score);
  for (let row = rows - 1; row > 0; row -= 1) places[row - 1] = from[row - 1][places[row]];
  // It counts only where it explains clearly more than the one tempo does, also at half or double the pace.
  const one = Math.round(Math.log2(tempo / slowest) * steps);
  let gain = 0;
  let moved = 0;
  for (const [row, place] of places.entries()) {
    if (Math.abs(place - one) <= 4) continue;
    const kept = Math.max(...[-steps, 0, steps].flatMap((octave) => [-1, 0, 1].map((d) => fit[row][one + octave + d] ?? 0)));
    gain += fit[row][place] - kept;
    moved += 1;
  }
  return gain > 3 && gain > moved * 0.12 ? Float32Array.from(places, (place) => tempos[place]) : undefined;
}

/** The distance between beats that is expected at every reading. */
function gapsOf(path: Float32Array, count: number, pace: number): Float32Array {
  return Float32Array.from({ length: count }, (_, i) => {
    const row = Math.max(0, Math.min(path.length - 1, i / pace - 0.5));
    const before = path[Math.floor(row)];
    const after = path[Math.ceil(row)];
    const part = row - Math.floor(row);
    // A song that changes its speed at once has no tempo in between.
    const sudden = Math.abs(Math.log2(after / before)) > 0.08;
    return (60 * pace) / (sudden ? (part < 0.5 ? before : after) : before + (after - before) * part);
  });
}

/** How dearly a beat pays for being off the tempo. High enough that a run of off-beat hats does not pull it over. */
const tightness = 320;

/** The places in `onsets` that keep the expected distances best, as positions in the list. */
function follow(onsets: Float32Array, gaps: Float32Array): number[] {
  const count = onsets.length;
  const score = new Float32Array(count);
  const from = new Int32Array(count).fill(-1);
  const logs = Float32Array.from({ length: Math.round(gaps.reduce((a, b) => Math.max(a, b), 0) * 2) + 1 }, (_, i) => Math.log(i));
  for (let i = 0; i < count; i += 1) {
    const gap = gaps[i];
    // An onset that is a little early or late still counts for the beat beside it.
    const width = gap / 32;
    const reach = Math.ceil(width * 3);
    let soft = 0;
    for (let d = -reach; d <= reach; d += 1) soft += (onsets[i + d] ?? 0) * Math.exp(-0.5 * (d / width) ** 2);
    // A beat that gains nothing from the ones before it is the first of its row.
    let best = 0;
    let place = -1;
    const far = Math.min(i, Math.round(gap * 2));
    const expected = Math.log(gap);
    for (let back = Math.round(gap / 2); back <= far; back += 1) {
      const value = score[i - back] - tightness * (logs[back] - expected) ** 2;
      if (value > best) {
        best = value;
        place = i - back;
      }
    }
    score[i] = soft + best;
    from[i] = place;
  }
  // Start at the last good place and walk back.
  let end = -1;
  let peak = Number.NEGATIVE_INFINITY;
  for (let i = Math.max(0, count - Math.ceil(gaps[count - 1] * 1.5)); i < count; i += 1) {
    if (score[i] > peak) {
      peak = score[i];
      end = i;
    }
  }
  const beats: number[] = [];
  for (let i = end; i >= 0; i = from[i]) beats.push(i);
  return beats.reverse();
}

/** An edge is heard this many seconds before the middle of the piece of sound that is looked at. */
const early = 0.01;

const share = (list: number[], part: number): number => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * part)];

/**
 * A clap or a hat pulls single beats a few hundredths of a second off. Players
 * keep time better than that, so every beat goes where the eight around it
 * expect it. That still follows a band that gets faster.
 */
export function steadied(times: readonly number[]): number[] {
  const reach = 4;
  return times.map((time, i) => {
    const from = Math.max(0, Math.min(i - reach, times.length - 1 - 2 * reach));
    const around = times.slice(from, from + 2 * reach + 1);
    const gaps = around.flatMap((early, a) => around.slice(a + 3).map((late, b) => (late - early) / (b + 3)));
    if (!gaps.length) return time;
    const gap = share(gaps, 0.5);
    // Of several sounds on one beat the first one is the beat.
    const place = share(around.map((other, j) => other - gap * (from + j - i)), 0.3);
    return Math.abs(place - time) < 0.06 ? place : time;
  });
}

/** `flux` is how much louder things got at each of `pace` readings a second, `bass` how loud the bass is there. */
export function beatsOf(flux: Float32Array, bass: Float32Array, pace: number): Beats {
  const none: Beats = { tempo: 0, times: new Float32Array(0), force: new Float32Array(0) };
  const onsets = levelled(flux, pace);
  const { tempo, clear } = tempoOf(onsets, pace);
  if (!tempo) return none;
  const path = tempoPath(onsets, pace, tempo);
  // Notes that fall anywhere repeat a little as well, the less the longer one listens.
  if (!path && clear < 0.6 / Math.sqrt(onsets.length / pace)) return none;
  const places = follow(onsets, gapsOf(path ?? Float32Array.of(tempo), onsets.length, pace));
  if (places.length < 4) return none;
  const reach = Math.round(pace * 0.04);
  const hits = places.map((place) => {
    let top = place;
    for (let i = Math.max(0, place - reach); i <= Math.min(onsets.length - 1, place + reach); i += 1) if (onsets[i] > onsets[top]) top = i;
    let low = 0;
    for (let i = top; i < Math.min(bass.length, top + reach * 2); i += 1) low = Math.max(low, bass[i]);
    // An onset beside the beat moves it only when it is a clear one.
    return { place: onsets[top] > 0.5 ? top : place, edge: onsets[top], low };
  });
  // Nobody taps before the first sound, or after the last one.
  const faint = share(hits.map(({ edge }) => edge), 0.5) * 0.05;
  while (hits.length && hits[0].edge <= faint) hits.shift();
  while (hits.length && hits[hits.length - 1].edge <= faint) hits.pop();
  if (hits.length < 4) return none;
  // Full bass is what this track calls full bass. An edge counts against the edges around it,
  // so a dense chorus hits as hard as a sparse verse.
  const full = [...hits].sort((x, y) => x.low - y.low)[Math.floor(hits.length * 0.9)].low || 1;
  const force = hits.map(({ edge, low }, i) => {
    const around = Math.max(hits.slice(Math.max(0, i - 6), i + 7).map((hit) => hit.edge).sort((a, b) => b - a)[3] ?? 0, 1e-6);
    return Math.min(1, Math.sqrt(edge / around) * (0.2 + 0.8 * Math.min(1, low / full)));
  });
  // The distances between beats give the tempo more exactly than the search did.
  // Over eight beats the rounding to single readings hardly matters.
  const spans = hits.slice(8).map(({ place }, i) => (60 * 8 * pace) / (place - hits[i].place));
  return {
    tempo: spans.length ? Math.round(share(spans, 0.5) * 10) / 10 : tempo,
    ...(path && spans.length ? { range: [Math.round(share(spans, 0.03)), Math.round(share(spans, 0.97))] as const } : {}),
    times: Float32Array.from(steadied(hits.map(({ place }) => place / pace)), (time) => Math.max(0, time + early)),
    force: Float32Array.from(force),
  };
}

/** The same beats at half or double the pace, for songs where the guess is off by that much. */
export function paced(beats: Beats, pace: 0.5 | 1 | 2): Beats {
  const { tempo, times, force } = beats;
  if (pace === 1 || times.length < 2) return beats;
  const range = beats.range && { range: beats.range.map((end) => Math.round(end * pace)) as unknown as readonly [number, number] };
  if (pace === 2) {
    const count = times.length * 2 - 1;
    return {
      ...range,
      tempo: tempo * 2,
      times: Float32Array.from({ length: count }, (_, i) => (i % 2 ? (times[(i - 1) / 2] + times[(i + 1) / 2]) / 2 : times[i / 2])),
      force: Float32Array.from({ length: count }, (_, i) => (i % 2 ? Math.min(force[(i - 1) / 2], force[(i + 1) / 2]) * 0.8 : force[i / 2])),
    };
  }
  // Of the two halves the one that hits harder is the beat.
  let even = 0;
  for (let i = 0; i + 1 < force.length; i += 2) even += force[i] - force[i + 1];
  const first = even >= 0 ? 0 : 1;
  const keep = (list: Float32Array) => list.filter((_, i) => i % 2 === first);
  return { ...range, tempo: tempo / 2, times: keep(times), force: keep(force) };
}

/** How fast the song is at one of its beats: its tempo, or that of the passage when it does not keep one. */
export function tempoAt({ tempo, range, times }: Beats, index: number): number {
  if (!range) return tempo;
  const from = Math.max(0, index - 4);
  const to = Math.min(times.length - 1, index + 4);
  return to > from ? (60 * (to - from)) / (times[to] - times[from]) : tempo;
}

const firsts = new WeakMap<Beats, number[]>();
/** Where every second, third or fourth beat starts to count, so that the hard ones are among them: the "one" of a waltz. */
export function firstOf(beats: Beats, every: number): number {
  const known = firsts.get(beats) ?? [];
  firsts.set(beats, known);
  if (known[every] === undefined) {
    const sums = new Array<number>(every).fill(0);
    // Only whole bars, or the ones at the end would count twice.
    for (let i = 0; i < beats.force.length - (beats.force.length % every); i += 1) sums[i % every] += beats.force[i];
    const top = sums.indexOf(Math.max(...sums));
    known[every] = sums[top] > sums[0] * 1.05 ? top : 0;
  }
  return known[every];
}

/** The last beat before `time`: how long ago it was and how hard it hit. Only every `every`th beat counts, from the beat `first` on. */
export function beatBefore(beats: { times: ArrayLike<number>; force: ArrayLike<number> }, time: number, every = 1, first = 0): { since: number; force: number; index: number } {
  const { times, force } = beats;
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] <= time) low = middle + 1;
    else high = middle;
  }
  const index = low - 1 - ((low - 1 - first) % every);
  return low > first ? { since: time - times[index], force: force[index], index } : { since: Number.POSITIVE_INFINITY, force: 0, index: -1 };
}
