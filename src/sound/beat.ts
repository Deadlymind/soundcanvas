// Finds the beat. First the onsets: moments at which many frequencies get
// louder at once. Then the tempo: the distance at which the onsets repeat.
// Then the beats: the chain of onsets that keeps that distance best
// (dynamic programming after Ellis, "Beat Tracking by Dynamic Programming", 2007).

export type Beats = {
  /** Beats per minute, or 0 when the sound has no steady beat. */
  tempo: number;
  /** When each beat falls, in seconds. */
  times: Float32Array;
  /** How hard it hits, 0 to 1. */
  force: Float32Array;
};

/** Removes the slow swell from the onsets and brings them to a common scale. */
export function levelled(flux: Float32Array, pace: number): Float32Array {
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

/** The tempo the onsets repeat at, between 60 and 200 beats a minute. 0 when nothing repeats. */
export function tempoOf(onsets: Float32Array, pace: number): number {
  const longest = Math.min(onsets.length - 1, Math.round(pace * 2.05));
  if (longest < pace) return 0;
  const alike = new Float32Array(longest + 1);
  let own = 0;
  for (let i = 0; i < onsets.length; i += 1) own += onsets[i] ** 2;
  if (own < 1e-6) return 0;
  for (let lag = 1; lag <= longest; lag += 1) {
    let sum = 0;
    for (let i = lag; i < onsets.length; i += 1) sum += onsets[i] * onsets[i - lag];
    alike[lag] = (sum / (onsets.length - lag)) * (onsets.length / own);
  }
  const at = (lag: number) => {
    const below = Math.floor(lag);
    return below + 1 > longest ? 0 : alike[below] * (1 - lag + below) + alike[below + 1] * (lag - below);
  };
  let best = 0;
  let found = 0;
  for (let tempo = 60; tempo <= 200; tempo += 0.25) {
    const lag = (60 / tempo) * pace;
    // People tap somewhere around 120. A tempo whose double also repeats is the safer guess.
    const taste = Math.exp(-0.5 * (Math.log2(tempo / 120) / 0.9) ** 2);
    const score = (at(lag) + 0.5 * at(lag * 2) + 0.25 * at(lag / 2)) * taste;
    if (score > best) {
      best = score;
      found = tempo;
    }
  }
  return best > 0.09 ? found : 0;
}

/** How dearly a beat pays for being off the tempo. High enough that a run of off-beat hats does not pull it over. */
const tightness = 320;

/** The places in `onsets` that follow the tempo best, as positions in the list. */
export function follow(onsets: Float32Array, pace: number, tempo: number): number[] {
  const gap = (60 / tempo) * pace;
  const count = onsets.length;
  const score = new Float32Array(count);
  const from = new Int32Array(count).fill(-1);
  const near = Math.round(gap / 2);
  const far = Math.round(gap * 2);
  const cost = Float32Array.from({ length: far - near + 1 }, (_, i) => -tightness * Math.log((near + i) / gap) ** 2);
  // An onset that is a little early or late still counts for the beat beside it.
  const width = gap / 32;
  const reach = Math.ceil(width * 3);
  const soft = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let d = -reach; d <= reach; d += 1) sum += (onsets[i + d] ?? 0) * Math.exp(-0.5 * (d / width) ** 2);
    soft[i] = sum;
  }
  for (let i = 0; i < count; i += 1) {
    // A beat that gains nothing from the ones before it is the first of its row.
    let best = 0;
    let place = -1;
    for (let back = near; back <= far && i - back >= 0; back += 1) {
      const value = score[i - back] + cost[back - near];
      if (value > best) {
        best = value;
        place = i - back;
      }
    }
    score[i] = soft[i] + best;
    from[i] = place;
  }
  // Start at the last good place and walk back.
  let end = -1;
  let peak = Number.NEGATIVE_INFINITY;
  for (let i = Math.max(0, count - Math.ceil(gap * 1.5)); i < count; i += 1) {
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
  const tempo = tempoOf(onsets, pace);
  if (!tempo) return none;
  const places = follow(onsets, pace, tempo);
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
  return {
    tempo: steadyTempo(hits.map(({ place }) => place), pace) || tempo,
    times: Float32Array.from(steadied(hits.map(({ place }) => place / pace)), (time) => Math.max(0, time + early)),
    force: Float32Array.from(force),
  };
}

/** The middle distance between beats gives the tempo more exactly than the search did. */
function steadyTempo(places: number[], pace: number): number {
  if (places.length < 8) return 0;
  // Over eight beats the rounding to single readings hardly matters.
  const spans = places.slice(8).map((place, i) => (place - places[i]) / 8);
  spans.sort((a, b) => a - b);
  const middle = spans[Math.floor(spans.length / 2)];
  return middle ? Math.round(((60 * pace) / middle) * 10) / 10 : 0;
}

/** The same beats at half or double the pace, for songs where the guess is off by that much. */
export function paced(beats: Beats, pace: 0.5 | 1 | 2): Beats {
  const { tempo, times, force } = beats;
  if (pace === 1 || times.length < 2) return beats;
  if (pace === 2) {
    const count = times.length * 2 - 1;
    return {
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
  return { tempo: tempo / 2, times: keep(times), force: keep(force) };
}

/** The last beat before `time`: how long ago it was and how hard it hit. Only every `every`th beat counts. */
export function beatBefore(beats: Beats, time: number, every = 1): { since: number; force: number; index: number } {
  const { times, force } = beats;
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] <= time) low = middle + 1;
    else high = middle;
  }
  const index = low - 1 - ((low - 1) % every);
  return low ? { since: time - times[index], force: force[index], index } : { since: Number.POSITIVE_INFINITY, force: 0, index: -1 };
}
