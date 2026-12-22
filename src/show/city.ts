// The song as a town at night. Every house is a stretch of time, as tall as
// the song is loud there. Every window is a tone, lit when it stands out:
// bass on the ground floor, treble under the roof. So the street is a real
// spectrogram, only one you can live in.
import { type Analysis, between, cellPace, pace, tones } from "../sound/analyse";
import { mix } from "./colour";
import { type Canvas, clamp, hash } from "./frame";

/** The little that is needed to draw the town: cheap to keep and to send along with the page. */
export type Sketch = {
  seconds: number;
  /** Loudness from 0 to 1 for each cell. There are `cellPace` cells in a second. */
  loud: Float32Array;
  /** 1 where a tone stands out, `tones` values for each cell. */
  lit: Uint8Array;
};

export function sketchOf({ seconds, loud, cells, typical }: Analysis): Sketch {
  const count = cells.length / tones;
  const lit = new Uint8Array(cells.length);
  for (let cell = 0; cell < count; cell += 1) {
    for (let tone = 0; tone < tones; tone += 1) lit[cell * tones + tone] = cells[cell * tones + tone] > typical[tone] ? 1 : 0;
  }
  return {
    seconds,
    lit,
    loud: Float32Array.from({ length: count }, (_, cell) => {
      let sum = 0;
      for (let k = 0; k < 6; k += 1) sum += between(loud, pace, (cell + k / 6) / cellPace);
      return sum / 6;
    }),
  };
}

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Six bits to a letter: 4 for the loudness of a cell, then one for every tone. */
export function packSketch({ seconds, loud, lit }: Sketch): string {
  let bits = "";
  for (let cell = 0; cell < loud.length; cell += 1) {
    bits += Math.round(clamp(loud[cell]) * 15).toString(2).padStart(4, "0");
    for (let tone = 0; tone < tones; tone += 1) bits += lit[cell * tones + tone];
  }
  let out = `${seconds}:`;
  for (let i = 0; i < bits.length; i += 6) out += letters[Number.parseInt(bits.slice(i, i + 6).padEnd(6, "0"), 2)];
  return out;
}

export function unpackSketch(text: string): Sketch {
  const [seconds, code] = text.split(":");
  const width = tones + 4;
  const count = Math.floor((code.length * 6) / width);
  const bit = (at: number) => (letters.indexOf(code[Math.floor(at / 6)]) >> (5 - (at % 6))) & 1;
  const loud = new Float32Array(count);
  const lit = new Uint8Array(count * tones);
  for (let cell = 0; cell < count; cell += 1) {
    let level = 0;
    for (let k = 0; k < 4; k += 1) level = level * 2 + bit(cell * width + k);
    loud[cell] = level / 15;
    for (let tone = 0; tone < tones; tone += 1) lit[cell * tones + tone] = bit(cell * width + 4 + tone);
  }
  return { seconds: Number(seconds), loud, lit };
}

/** A line of readings from 0 to 1, with one letter for each. */
export const packLine = (values: Iterable<number>): string => Array.from(values, (value) => letters[Math.round(clamp(value) * 63)]).join("");
export const unpackLine = (text: string): Float32Array => Float32Array.from(text, (letter) => letters.indexOf(letter) / 63);

type House = { x: number; wide: number; tall: number; columns: number; floors: number; windows: Uint8Array; roof: number };
export type City = { width: number; height: number; houses: House[]; pane: { wide: number; tall: number; gap: number; storey: number } };

/** Plans the street for a given width. `lot` is about how wide a house should be. */
export function planCity(sketch: Sketch, width: number, height: number, lot: number): City {
  const count = Math.max(4, Math.min(sketch.loud.length, Math.round(width / lot)));
  const wide = width / count;
  // A low street gets smaller windows, so that it still has floors enough for all tones.
  const small = wide < 13 || height < 100;
  const columns = Math.max(1, Math.min(6, Math.floor(small ? (wide - 2.6) / 3.8 : (wide - 3) / 6.2)));
  const pane = small ? { wide: 2, tall: 2.6, gap: (wide - 4 - columns * 2) / Math.max(1, columns), storey: 5.2 } : { wide: 3.4, tall: 4.6, gap: (wide - 5 - columns * 3.4) / Math.max(1, columns), storey: 8.6 };
  const houses: House[] = [];
  const cells = sketch.loud.length;
  for (let i = 0; i < count; i += 1) {
    const from = (i / count) * cells;
    const to = ((i + 1) / count) * cells;
    let sum = 0;
    let top = 0;
    for (let cell = Math.floor(from); cell < Math.max(Math.floor(from) + 1, Math.floor(to)); cell += 1) {
      sum += sketch.loud[cell] ?? 0;
      top = Math.max(top, sketch.loud[cell] ?? 0);
    }
    const mean = sum / Math.max(1, Math.floor(to) - Math.floor(from));
    // Neighbours that are equally loud still differ a little, like houses do.
    const level = clamp((mean * 0.7 + top * 0.3) ** 1.7 * (0.74 + 0.3 * hash(i, 61)));
    const tall = height * (0.1 + 0.9 * level);
    const floors = Math.max(1, Math.floor((tall - pane.storey * 0.9) / pane.storey));
    const windows = new Uint8Array(columns * floors);
    for (let column = 0; column < columns; column += 1) {
      const cell = Math.min(cells - 1, Math.floor(from + ((column + 0.5) / columns) * (to - from)));
      for (let floor = 0; floor < floors; floor += 1) {
        const tone = Math.min(tones - 1, Math.floor(((floor + 0.5) / floors) * tones));
        windows[floor * columns + column] = sketch.lit[cell * tones + tone];
      }
    }
    houses.push({ x: i * wide, wide, tall, columns, floors, windows, roof: hash(i, 62) });
  }
  return { width, height, houses, pane };
}

export type Paint = { wall: string; far: string; dark: string; lamps: readonly [string, string, string] };

export const cityPaint = (ground: string, main: string, second: string, light: string): Paint => ({
  wall: mix(ground, main, 0.105),
  far: mix(ground, main, 0.05),
  dark: mix(ground, main, 0.2),
  // Bass, middle and treble: warm on the ground floor, cool under the roof.
  lamps: [second, light, main],
});

/**
 * Draws the street with its foot at `floor`. Houses up to `done` (0 to 1) have their
 * lights on, the others are dark. The one at `done` is where the song is now.
 */
export function drawCity(c: Canvas, city: City, paint: Paint, { x = 0, floor, done, from = 0, to = 1, backs = true }: { x?: number; floor: number; done: number; from?: number; to?: number; backs?: boolean }): void {
  const { houses, pane, width, height } = city;
  if (backs) {
    c.fillStyle = paint.far;
    c.beginPath();
    for (const [i, house] of houses.entries()) {
      const tall = height * (0.34 + 0.5 * hash(i, 71)) * (0.55 + (0.45 * house.tall) / height);
      c.rect(x + house.x - house.wide * 0.5, floor - tall, house.wide + 1, tall);
    }
    c.fill();
  }
  // The gaps between the houses are dark, so nothing behind shines through them.
  c.fillStyle = paint.far;
  c.beginPath();
  for (const house of houses) c.rect(x + house.x - 0.5, floor - house.tall * 0.94, house.wide + 1, house.tall * 0.94);
  c.fill();
  c.fillStyle = paint.wall;
  c.beginPath();
  for (const house of houses) {
    const inset = Math.min(1.5, house.wide * 0.06);
    c.rect(x + house.x + inset, floor - house.tall, house.wide - inset * 2, house.tall);
    if (house.wide > 13) {
      // Roofs: a water tank, a chimney, a step, or nothing.
      if (house.roof < 0.2) c.rect(x + house.x + house.wide * 0.24, floor - house.tall - 7, house.wide * 0.3, 8);
      else if (house.roof < 0.34) c.rect(x + house.x + house.wide * 0.62, floor - house.tall - 13, 2, 14);
      else if (house.roof < 0.55) c.rect(x + house.x + house.wide * 0.2, floor - house.tall - 5, house.wide * 0.6, 6);
    }
  }
  c.fill();
  // Dark windows first, then the lights, one colour at a time.
  for (let lamp = -1; lamp < 3; lamp += 1) {
    c.fillStyle = lamp < 0 ? paint.dark : paint.lamps[lamp];
    c.beginPath();
    for (const house of houses) {
      const left = x + house.x + (house.wide - house.columns * pane.wide - (house.columns - 1) * pane.gap) / 2;
      for (let column = 0; column < house.columns; column += 1) {
        const place = (house.x + ((column + 0.5) / house.columns) * house.wide) / width;
        const on = place <= done && place >= from && place <= to;
        for (let storey = 0; storey < house.floors; storey += 1) {
          if (!house.windows[storey * house.columns + column]) continue;
          const colour = Math.min(2, Math.floor((storey / Math.max(1, house.floors)) * 3));
          if (on ? lamp !== colour : lamp !== -1) continue;
          c.rect(left + column * (pane.wide + pane.gap), floor - (storey + 1) * pane.storey, pane.wide, pane.tall);
        }
      }
    }
    c.fill();
  }
}
