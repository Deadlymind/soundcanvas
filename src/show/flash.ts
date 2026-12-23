// When the picture may flash. More than two flashes a second can harm people
// with epilepsy. So the limit looks at the distances themselves and not at the
// tempo: it holds in songs that sway or change their speed, where a clip that
// repeats starts again, and under a hand that drags the song along.
import { type Beats, firstOf } from "../sound/beat";

/** The least time from one flash to the next, in seconds. */
export const apart = 0.5;
/** A flash may come this much after its beat to keep that distance. Later it would look wrong, so it stays away. */
const late = 0.04;
/**
 * A picture already shows a beat that comes this much after it. In a song of 120 beats a minute every beat falls on
 * a picture of the video, and a beat that was heard a thousandth of a second late would only be seen in the next one.
 */
export const early = 0.003;

export type Flashes = {
  times: readonly number[];
  force: readonly number[];
  /** Which beat each of them belongs to. */
  beats: ReadonlySet<number>;
};
type Clip = { start: number; end: number };

/**
 * Puts flashes at their beats, but none closer than `apart` to the one before. Where several in a row
 * are as close as they may be, they stand in the middle: if each only waited for the last one, a single
 * late beat would make every flash after it late. `from` is the first of them that lies in the clip.
 */
function spread(wanted: readonly number[], from: number, start: number): number[] {
  // Counted in steps of `apart`, what is left of a time may stay the same or grow from one flash to the next.
  const groups: { sum: number; count: number }[] = [];
  for (const [i, time] of wanted.entries()) {
    let group = { sum: time - i * apart, count: 1 };
    for (let last = groups.at(-1); last && last.sum / last.count >= group.sum / group.count; last = groups.at(-1)) {
      group = { sum: last.sum + group.sum, count: last.count + group.count };
      groups.pop();
    }
    groups.push(group);
  }
  // The first flash of the clip may not slip out of it.
  const least = start - from * apart;
  return groups.flatMap(({ sum, count }) => Array.from<number>({ length: count }).fill(sum / count)).map((rest, i) => (i >= from ? Math.max(rest, least) : rest) + i * apart);
}

function choose(beats: Beats, every: number, { start, end }: Clip): Flashes {
  const { times, force } = beats;
  const chosen: { beat: number; time: number }[] = [];
  const first = firstOf(beats, every);
  let last = Number.NEGATIVE_INFINITY;
  let before = 0;
  for (let beat = first; beat < times.length; beat += 1) {
    // Where the beats are too close, every second one flashes, or every fourth: evenly, and not just when the time is up.
    const from = Math.max(0, beat - 8);
    const to = Math.min(times.length - 1, beat + 8);
    const gap = to > from ? (times[to] - times[from]) / (to - from) : apart;
    let step = every;
    while (gap > 0.01 && gap * step < apart - 0.0015) step *= 2;
    if ((beat - first) % step) continue;
    // A clip that was cut on a beat is a few thousandths of a second off.
    const time = times[beat] < start && times[beat] > start - late ? start : times[beat];
    if (last + apart - time > late) continue;
    const at = Math.max(time, last + apart);
    // The clip begins in the dark: the end of a flash before it would be one more where it repeats.
    if (at < start && at > start - apart) continue;
    if (at < start) before += 1;
    chosen.push({ beat, time });
    last = at;
  }
  const places = spread(chosen.map(({ time }) => time), before, start);
  const list = chosen.map(({ beat }, i) => ({ at: places[i], force: force[beat], beat }));
  // From the last flash of the clip to its end, and on to the first one.
  const inside = list.filter(({ at }) => at >= start && at < end);
  const gone = new Set<number>();
  for (let i = inside.length - 1; i >= 0 && end - inside[i].at + inside[0].at - start < apart - 0.001; i -= 1) gone.add(inside[i].beat);
  const left = list.filter(({ beat }) => !gone.has(beat));
  return { times: left.map(({ at }) => at), force: left.map((one) => one.force), beats: new Set(left.map(({ beat }) => beat)) };
}

const known = new WeakMap<Beats, { key: string; flashes: Flashes }>();
/** The flashes of a song for this clip, at every `every`th beat as far as that is safe. */
export function flashesOf(beats: Beats, every: number, clip: Clip): Flashes {
  const key = `${every} ${clip.start} ${clip.end}`;
  const before = known.get(beats);
  if (before?.key === key) return before.flashes;
  const flashes = choose(beats, every, clip);
  known.set(beats, { key, flashes });
  return flashes;
}

/** True when some of the wanted beats in the clip stay dark, because the flash before them is too close. */
export function heldBack(beats: Beats, every: number, clip: Clip): boolean {
  const first = firstOf(beats, every);
  const lit = flashesOf(beats, every, clip).beats;
  return beats.times.some((at, beat) => at >= clip.start && at < clip.end && beat >= first && (beat - first) % every === 0 && !lit.has(beat));
}

/** The light that may be shown for a flash of `bright` at the moment `t` of the song. */
export type Glow = (bright: number, t: number) => number;

/**
 * For a picture that a hand can move: a lamp dragged along the street passes
 * many beats in a second. Once the light has gone down, it only comes up again
 * half a second after the last time.
 */
export function calmGlow(clock: () => number = () => performance.now() / 1000): Glow {
  /** A smaller change is not seen as a flash. */
  const change = 0.08;
  let shown = 0;
  let peak = 0;
  let low = 0;
  let dark = true;
  /** When the last flash began, by the clock and in the song. */
  let risen = Number.NEGATIVE_INFINITY;
  let from = 0;
  /** Since then the song has not simply gone on. */
  let moved = true;
  return (bright, t) => {
    const now = clock();
    if (Math.abs(t - from - (now - risen)) > 0.05) moved = true;
    if (dark && bright > low + change) {
      // While it just plays, the flashes are far enough apart by themselves, give or take a picture.
      if (now - risen < apart * (moved ? 1.1 : 0.9)) return shown;
      risen = now;
      from = t;
      moved = false;
      dark = false;
      peak = bright;
    }
    peak = Math.max(peak, bright);
    if (!dark && bright < peak - change) {
      dark = true;
      low = bright;
    }
    low = Math.min(low, bright);
    shown = bright;
    return bright;
  };
}
