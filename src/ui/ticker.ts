// One clock for every canvas on the page. It runs while the song plays, and
// for a single frame when something else has changed.
import { player } from "@/sound/player";
import { Pace } from "./pace";

type Paint = () => void;
const paints = new Set<Paint>();
let frame = 0;
let awakeUntil = 0;
let last = 0;
const pace = new Pace();

/** Counts the pictures. Small canvases take turns with it. */
export let tick = 0;

/** How finely the canvases draw, 1 to 0.5. It drops when a device cannot keep up. */
export let quality = 1;

function run(now: number): void {
  frame = 0;
  // Longer gaps come from a page that was hidden.
  if (player.playing && last && now - last < 400) {
    pace.hear(now - last);
    quality = pace.quality;
  }
  last = now;
  tick += 1;
  for (const paint of paints) paint();
  if (player.playing || now < awakeUntil) wake();
  else last = 0;
}

function wake(): void {
  if (!frame) frame = requestAnimationFrame(run);
}

/** Paint once more. */
export const repaint = (): void => {
  if (typeof window !== "undefined") wake();
};

/** Keep painting for a while, for a movement that has nothing to do with the song. */
export function keepPainting(milliseconds: number): void {
  awakeUntil = Math.max(awakeUntil, performance.now() + milliseconds);
  wake();
}

export function onFrame(paint: Paint): () => void {
  paints.add(paint);
  wake();
  return () => {
    paints.delete(paint);
  };
}

if (typeof window !== "undefined") {
  player.subscribe(wake);
  // A canvas keeps the wrong letters when a font arrives after it was painted.
  document.fonts?.addEventListener("loadingdone", wake);
}
