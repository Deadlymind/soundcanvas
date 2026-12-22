import { factorFor, thin } from "./analyse";
import type { Sound } from "./ear";

/** A copy at about half the rate: enough for listening, and small enough to hand over. */
export function thinned(sound: Sound): Sound {
  const factor = factorFor(sound.rate);
  const left = thin(sound.left, factor);
  return { rate: sound.rate / factor, length: left.length, left, ...(sound.right ? { right: thin(sound.right, factor) } : {}) };
}
