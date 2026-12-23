// When the picture may flash. More than two flashes a second can harm people
// with epilepsy. So the limit looks at the distances themselves and not at the
// tempo: it holds in songs that sway or change their speed, where a clip that
// repeats starts again, and under a hand that drags the song along.
import { type Beats, firstOf } from "../sound/beat";

/** The least time from one flash to the next, in seconds. */
export const apart = 0.5;
/** A flash may come this much after its beat to keep that distance. Later it would look wrong, so it stays away. */
const late = 0.04;

export type Flashes = {
  times: readonly number[];
  force: readonly number[];
  /** Which beat each of them belongs to. */
  beats: ReadonlySet<number>;
};
type Clip = { start: number; end: number };

function choose(beats: Beats, every: number, { start, end }: Clip): Flashes {
  const { times, force } = beats;
  const list: { at: number; force: number; beat: number }[] = [];
  const first = firstOf(beats, every);
  for (let beat = first; beat < times.length; beat += 1) {
    // Where the beats are too close, every second one flashes, or every fourth: evenly, and not just when the time is up.
    const from = Math.max(0, beat - 8);
    const to = Math.min(times.length - 1, beat + 8);
    const gap = to > from ? (times[to] - times[from]) / (to - from) : apart;
    let step = every;
    while (gap > 0.01 && gap * step < apart - 0.0015) step *= 2;
    if ((beat - first) % step) continue;
    let at = times[beat];
    // A clip that was cut on a beat is a few thousandths of a second off.
    if (at < start && at > start - late) at = start;
    const next = list.length ? list[list.length - 1].at + apart : at;
    if (next - at > late) continue;
    at = Math.max(at, next);
    // The clip begins in the dark: the end of a flash before it would be one more where it repeats.
    if (at < start && at > start - apart) continue;
    list.push({ at, force: force[beat], beat });
  }
  // From the last flash of the clip to its end, and on to the first one.
  const inside = list.filter(({ at }) => at >= start && at < end);
  const gone = new Set<number>();
  for (let last = inside.length - 1; last >= 0 && end - inside[last].at + inside[0].at - start < apart - 0.001; last -= 1) gone.add(inside[last].beat);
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
