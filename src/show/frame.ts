// What a style gets to draw one moment with. Every style is a function of this
// alone. Nothing is remembered from the frame before, so a jump in the song,
// a thumbnail and the finished video show the same picture for the same moment.
import type { Analysis } from "../sound/analyse";
import type { Beats } from "../sound/beat";
import type { Look } from "./look";
import type { SungLine } from "./words";

export type Canvas = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** A part of the picture, in shares of its width and height. */
export type Area = { x: number; y: number; wide: number; tall: number };

export type Frame = {
  c: Canvas;
  w: number;
  h: number;
  /** The shorter side. All sizes are a share of it, so every resolution looks the same. */
  base: number;
  /** Where the show has its middle. */
  cx: number;
  cy: number;
  /** How much width there is around the middle. All of the picture, unless the middle was moved aside. */
  room: number;
  /** The moment, in seconds of the song. */
  t: number;
  look: Look;
  ground: string;
  main: string;
  second: string;
  light: string;
  /** White or midnight, whichever can be read on the ground. */
  ink: string;
  /** True when a picture lies behind the show, so the ground must stay clear. */
  over: boolean;
  /** Where words stand. A speck of dust there would look like a full stop. */
  quiet: readonly Area[];
  /** Levels of `count` bands from bass to treble, 0 to 1. */
  levels: (count: number, time?: number) => Float32Array;
  bass: number;
  wave: (seconds: number, count: number, side?: "left" | "right") => Float32Array;
  stereo: boolean;
  beats: Beats;
  analysis?: Analysis;
  clip: { start: number; end: number };
  title: string;
  /** The line being sung, for the style that sings it itself. */
  line?: SungLine;
  fonts: { display: string; text: string };
};

export const tau = Math.PI * 2;
export const clamp = (value: number, low = 0, high = 1): number => (value < low ? low : value > high ? high : value);
/** 0 before `from`, 1 after `to`, and a soft way between. */
export const ease = (value: number, from = 0, to = 1): number => {
  const x = clamp((value - from) / (to - from));
  return x * x * (3 - 2 * x);
};

/** 0 inside the quiet areas, 1 well outside of them. */
export function awayFrom(quiet: readonly Area[], x: number, y: number, { w, h, base }: Pick<Frame, "w" | "h" | "base">): number {
  let free = 1;
  for (const area of quiet) {
    const across = Math.max(area.x * w - x, 0, x - (area.x + area.wide) * w);
    const down = Math.max(area.y * h - y, 0, y - (area.y + area.tall) * h);
    free = Math.min(free, ease(Math.hypot(across, down), base * 0.006, base * 0.035));
  }
  return free;
}

/** A number between 0 and 1 that is always the same for the same `n`. */
export function hash(n: number, salt = 0): number {
  let x = Math.imul((n | 0) ^ Math.imul(salt + 1, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4_294_967_296;
}

/** The value at `part` (0 to 1) of a list, read between two entries. */
export function along(list: Float32Array, part: number): number {
  const at = clamp(part) * (list.length - 1);
  const i = Math.floor(at);
  return i + 1 < list.length ? list[i] + (list[i + 1] - list[i]) * (at - i) : list[i];
}

/** A soft line through points given as x, y, x, y. */
export function soft(c: Canvas, points: ArrayLike<number>, closed = false): void {
  const count = points.length / 2;
  const x = (i: number) => points[(i % count) * 2];
  const y = (i: number) => points[(i % count) * 2 + 1];
  if (closed) {
    c.moveTo((x(0) + x(1)) / 2, (y(0) + y(1)) / 2);
    for (let i = 1; i <= count; i += 1) c.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2);
    c.closePath();
    return;
  }
  c.moveTo(x(0), y(0));
  for (let i = 1; i < count - 1; i += 1) c.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2);
  c.lineTo(x(count - 1), y(count - 1));
}

export function disc(c: Canvas, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, tau);
  c.fill();
}
