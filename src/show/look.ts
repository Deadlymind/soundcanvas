// Everything that decides how a show looks. A look can be saved, shared as a
// file and used with any song, so it holds no words, no song and no picture.
import { type Colours, paletteNames, palettes } from "./colour";

export const styleNames = ["orbit", "fireworks", "terrain", "letters", "columns", "record", "mirage", "scope"] as const;
export type StyleName = (typeof styleNames)[number];

export const wordStyles = ["follow", "single", "roll"] as const;
export const places = ["top", "middle", "bottom"] as const;
export const effects = ["none", "flash", "zoom", "both"] as const;
export const creditPlaces = ["corner", "centre", "hidden"] as const;
/** Which beats do something: every one, every second, third or fourth. */
export const everies = [1, 2, 3, 4] as const;

export type Look = {
  style: StyleName;
  colours: Colours;
  /** Sensitivity in per cent, 20 to 200. */
  gain: number;
  /** How many parts the sound is split into, 24 to 168. */
  detail: number;
  dust: boolean;
  credits: (typeof creditPlaces)[number];
  words: { style: (typeof wordStyles)[number]; size: number; place: (typeof places)[number] };
  beat: { effect: (typeof effects)[number]; strength: number; every: (typeof everies)[number] };
  /** What happens to an own picture behind the show: all in per cent. */
  backdrop: { dim: number; blur: number; x: number; y: number };
};

export const firstLook: Look = {
  style: "orbit",
  colours: palettes.Midnight,
  gain: 100,
  detail: 96,
  dust: true,
  credits: "corner",
  words: { style: "follow", size: 100, place: "bottom" },
  beat: { effect: "zoom", strength: 50, every: 1 },
  backdrop: { dim: 55, blur: 0, x: 50, y: 50 },
};

export const limits = {
  gain: [20, 200],
  detail: [24, 168],
  size: [60, 160],
  strength: [10, 100],
  dim: [0, 95],
  blur: [0, 100],
  spot: [0, 100],
} as const;

const within = (value: unknown, [low, high]: readonly [number, number], other: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(low, Math.min(high, Math.round(value))) : other;
const oneOf = <T extends string | number>(value: unknown, list: readonly T[], other: T): T => (list.includes(value as T) ? (value as T) : other);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const isColour = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** Takes anything, for example a file from someone else, and returns a look that can be drawn. */
export function lookFrom(value: unknown): Look {
  const from = record(value);
  const words = record(from.words);
  const beat = record(from.beat);
  const backdrop = record(from.backdrop);
  const colours = Array.isArray(from.colours) && from.colours.length === 4 && from.colours.every(isColour) ? (from.colours.map((colour: string) => colour.toLowerCase()) as unknown as Colours) : firstLook.colours;
  return {
    style: oneOf(from.style, styleNames, firstLook.style),
    colours,
    gain: within(from.gain, limits.gain, firstLook.gain),
    detail: within(from.detail, limits.detail, firstLook.detail),
    dust: typeof from.dust === "boolean" ? from.dust : firstLook.dust,
    credits: oneOf(from.credits, creditPlaces, firstLook.credits),
    words: {
      style: oneOf(words.style, wordStyles, firstLook.words.style),
      size: within(words.size, limits.size, firstLook.words.size),
      place: oneOf(words.place, places, firstLook.words.place),
    },
    beat: {
      effect: oneOf(beat.effect, effects, firstLook.beat.effect),
      strength: within(beat.strength, limits.strength, firstLook.beat.strength),
      every: oneOf(beat.every, everies, firstLook.beat.every),
    },
    backdrop: {
      dim: within(backdrop.dim, limits.dim, firstLook.backdrop.dim),
      blur: within(backdrop.blur, limits.blur, firstLook.backdrop.blur),
      x: within(backdrop.x, limits.spot, firstLook.backdrop.x),
      y: within(backdrop.y, limits.spot, firstLook.backdrop.y),
    },
  };
}

/** The name of the palette these colours come from, or undefined for own colours. */
export const paletteOf = (colours: Colours) => paletteNames.find((name) => palettes[name].every((colour, i) => colour === colours[i]));

export const sameLook = (one: Look, other: Look): boolean => JSON.stringify(one) === JSON.stringify(other);

export type NamedLook = { name: string; look: Look };

/** The looks that come with the app. The names are translated where they are shown. */
export const readyLooks: readonly NamedLook[] = [
  { name: "Night show", look: firstLook },
  { name: "New Year on the roof", look: { ...firstLook, style: "fireworks", detail: 120, beat: { effect: "flash", strength: 40, every: 2 }, words: { style: "single", size: 90, place: "middle" } } },
  { name: "Night drive", look: { ...firstLook, style: "terrain", colours: palettes.Ultraviolet, detail: 72, beat: { effect: "none", strength: 50, every: 1 } } },
  { name: "Neon sign", look: { ...firstLook, style: "letters", colours: palettes.Lagoon, credits: "hidden", beat: { effect: "zoom", strength: 70, every: 1 } } },
  { name: "Slow record", look: { ...firstLook, style: "record", colours: palettes.Tangerine, dust: false, beat: { effect: "none", strength: 50, every: 1 }, words: { style: "roll", size: 100, place: "middle" } } },
  { name: "Matinee", look: { ...firstLook, style: "columns", colours: palettes.Matinee, detail: 48, dust: false, beat: { effect: "zoom", strength: 30, every: 1 } } },
  { name: "Heat haze", look: { ...firstLook, style: "mirage", colours: palettes.Tangerine, detail: 60, beat: { effect: "none", strength: 50, every: 1 } } },
  { name: "Test lab", look: { ...firstLook, style: "scope", colours: palettes.Mono, detail: 60, dust: false, beat: { effect: "none", strength: 50, every: 1 } } },
];

const mark = "soundcanvas-looks";

/** Looks as the text of a file. */
export const looksFile = (looks: readonly NamedLook[]): string => `${JSON.stringify({ type: mark, version: 1, looks }, null, 2)}\n`;

/** Reads a file of looks. Returns an empty list when the file holds none. */
export function looksFrom(text: string): NamedLook[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const { type, looks } = record(data);
  if (type !== mark || !Array.isArray(looks)) return [];
  return looks.slice(0, 200).flatMap((entry) => {
    const { name, look } = record(entry);
    return look && typeof look === "object" ? [{ name: typeof name === "string" && name.trim() ? name.trim().slice(0, 60) : "Look", look: lookFrom(look) }] : [];
  });
}
