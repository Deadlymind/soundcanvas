// Finds the part of a song that is worth showing when there is no time for all of it.
import { type Analysis, pace } from "./analyse";

/** The loudest stretch of this length. It starts on a hard beat, a moment before the full force comes in. */
export function strongest({ loud, beats, seconds }: Pick<Analysis, "loud" | "beats" | "seconds">, length: number): { start: number; end: number } {
  if (length >= seconds) return { start: 0, end: seconds };
  const width = Math.max(1, Math.round(length * pace));
  let sum = 0;
  for (let i = 0; i < width; i += 1) sum += loud[i] ?? 0;
  let best = sum;
  let from = 0;
  for (let i = width; i < loud.length; i += 1) {
    sum += loud[i] - loud[i - width];
    // The earlier one wins when two are as good as equal: a listener meets the chorus there first.
    if (sum > best * 1.002) {
      best = sum;
      from = i - width + 1;
    }
  }
  const wanted = Math.min(from / pace, seconds - length);
  let start = wanted;
  let score = Number.NEGATIVE_INFINITY;
  for (const [i, time] of beats.times.entries()) {
    if (time > wanted + 1.2 || time > seconds - length) break;
    if (time < wanted - 1.2) continue;
    const worth = beats.force[i] - Math.abs(time - wanted) * 0.35;
    if (worth > score) {
      score = worth;
      start = time;
    }
  }
  return { start, end: start + length };
}
