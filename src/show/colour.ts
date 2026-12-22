// Colours as "#rrggbb", because that is what a canvas, a colour field and a saved file all take.

/** Ground, main colour, second colour, light. */
export type Colours = readonly [string, string, string, string];

export const palettes = {
  Midnight: ["#0b1238", "#bfe3ff", "#ff5d5d", "#ffe45c"],
  Ultraviolet: ["#110e29", "#a595ff", "#ff90e3", "#66e4ff"],
  Tangerine: ["#241214", "#ff9253", "#ff5474", "#ffe181"],
  Lagoon: ["#041c27", "#24efce", "#75a9fc", "#b9ff97"],
  Mono: ["#09090a", "#c1c1c4", "#767678", "#fafafa"],
  Matinee: ["#bfe3ff", "#0b1238", "#e0373f", "#fffbe0"],
} as const satisfies Record<string, Colours>;
export type PaletteName = keyof typeof palettes;
export const paletteNames = Object.keys(palettes) as PaletteName[];

type Rgb = readonly [number, number, number];
const parsed = new Map<string, Rgb>();

export function rgb(hex: string): Rgb {
  let value = parsed.get(hex);
  if (!value) {
    const number = Number.parseInt(hex.slice(1, 7), 16);
    value = [(number >> 16) & 255, (number >> 8) & 255, number & 255];
    if (parsed.size > 400) parsed.clear();
    parsed.set(hex, value);
  }
  return value;
}

const two = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
export const hex = (r: number, g: number, b: number): string => `#${two(r)}${two(g)}${two(b)}`;

/** A colour between two others. `part` is 0 for the first and 1 for the second. */
export function mix(from: string, to: string, part: number): string {
  const a = rgb(from);
  const b = rgb(to);
  return hex(a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part);
}

/** The colour with an opacity from 0 to 1. */
export const clear = (colour: string, opacity: number): string => colour + two(opacity * 255);

export function luminance(colour: string): number {
  const [r, g, b] = rgb(colour).map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(one: string, other: string): number {
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** White or midnight, whichever is easier to read on this ground. */
export const inkOn = (ground: string): string => (contrast(ground, "#ffffff") >= contrast(ground, "#0b1238") ? "#ffffff" : "#0b1238");

/**
 * Four colours out of a picture (RGBA values): its darkest wide area as the ground, then the
 * most colourful ones that can be told apart from it and from each other.
 */
export function coloursOf(pixels: Uint8ClampedArray): Colours {
  const boxes = new Map<number, { count: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const key = ((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4);
    const box = boxes.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    box.count += 1;
    box.r += pixels[i];
    box.g += pixels[i + 1];
    box.b += pixels[i + 2];
    boxes.set(key, box);
    total += 1;
  }
  if (!total) return palettes.Midnight;
  const colours = [...boxes.values()].map(({ count, r, g, b }) => {
    const mean = [r / count, g / count, b / count] as const;
    const high = Math.max(...mean);
    const low = Math.min(...mean);
    const colour = hex(...mean);
    return { colour, share: count / total, light: luminance(colour), vivid: high ? (high - low) / 255 : 0 };
  });
  const dark = [...colours].sort((a, b) => b.share * (1 - b.light) ** 6 - a.share * (1 - a.light) ** 6)[0];
  // Everything has to stay readable on the ground, so it is taken down to a night tone.
  const ground = dark.light > 0.03 ? mix("#05060f", dark.colour, Math.sqrt(0.03 / dark.light) * 0.6) : dark.colour;
  const picked: string[] = [];
  const far = (one: string, other: string) => {
    const a = rgb(one);
    const b = rgb(other);
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  const ranked = [...colours].sort((a, b) => score(b) - score(a));
  for (const { colour } of ranked) {
    const readable = lifted(colour, ground);
    if (picked.every((other) => far(other, readable) > 70)) picked.push(readable);
    if (picked.length === 3) break;
  }
  while (picked.length < 3) picked.push(mix(picked.at(-1) ?? "#ffffff", "#ffffff", 0.55));
  // The brightest of the three is the light.
  picked.sort((a, b) => luminance(a) - luminance(b));
  return [ground, picked[1], picked[0], picked[2]];
}

const score = ({ share, vivid, light }: { share: number; vivid: number; light: number }) => share ** 0.35 * (0.15 + vivid) * (0.3 + Math.sqrt(light));

/** Brightens a colour until it stands out from the ground. */
function lifted(colour: string, ground: string): string {
  let out = colour;
  for (let step = 0; step < 12 && contrast(out, ground) < 4.5; step += 1) out = mix(out, "#ffffff", 0.14);
  return out;
}
