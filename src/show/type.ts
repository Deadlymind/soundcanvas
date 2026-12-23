// Setting type on a canvas, for every script the app speaks.
import type { Canvas } from "./frame";

const joinedScripts = /[\p{Script=Arabic}\p{Script=Bengali}\p{Script=Devanagari}]/u;
/** Letters of these scripts hang together, so a word must never be drawn letter by letter. */
export const isJoined = (text: string): boolean => joinedScripts.test(text);

export function directionOf(text: string): "ltr" | "rtl" {
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text.match(/\p{L}/u)?.[0] ?? "") ? "rtl" : "ltr";
}

export function setFont(c: Canvas, weight: number, size: number, family: string): void {
  // Otherwise letters are moved to whole pixels, and a small preview would break its lines elsewhere than the video.
  c.textRendering = "geometricPrecision";
  c.font = `${Math.round(weight)} ${Math.max(1, size).toFixed(2)}px ${family}`;
}

let segmenter: Intl.Segmenter | undefined;
/** The signs of a text as a reader counts them: an accent, a flag or a family stays in one piece. */
export function signsOf(text: string): string[] {
  if (typeof Intl.Segmenter === "undefined") return [...text];
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(text), ({ segment }) => segment);
}

export type Placed = { text: string; index: number; x: number; width: number };
export type Row = { words: Placed[]; width: number };

/**
 * Puts words into as few rows as possible, no wider than `width` and about equally long,
 * so that no word is left alone. `x` counts from the reading start of the row.
 */
export function rowsOf(c: Canvas, words: readonly string[], width: number, spaced: boolean): Row[] {
  const gap = spaced ? c.measureText(" ").width : 0;
  const sizes = words.map((text) => c.measureText(text).width);
  const pack = (limit: number): Row[] => {
    const rows: Row[] = [];
    let row: Row = { words: [], width: 0 };
    for (const [index, text] of words.entries()) {
      const wide = sizes[index];
      const x = row.words.length ? row.width + gap : 0;
      if (row.words.length && x + wide > limit) {
        rows.push(row);
        row = { words: [{ text, index, x: 0, width: wide }], width: wide };
      } else {
        row.words.push({ text, index, x, width: wide });
        row.width = x + wide;
      }
    }
    if (row.words.length) rows.push(row);
    return rows;
  };
  let rows = pack(width);
  if (rows.length < 2) return rows;
  // The narrowest limit that needs no more rows makes them equal.
  let low = 0;
  let high = width;
  for (let step = 0; step < 8; step += 1) {
    const limit = (low + high) / 2;
    const next = pack(limit);
    if (next.length > rows.length) low = limit;
    else {
      rows = next;
      high = limit;
    }
  }
  return rows;
}

/** The rows of a line at the wanted size, or as much smaller as its longest word needs to stay inside. */
export function rowsWithin(c: Canvas, words: readonly string[], spaced: boolean, width: number, type: { weight: number; size: number; family: string }): { size: number; rows: Row[] } {
  setFont(c, type.weight, type.size, type.family);
  const widest = words.reduce((most, word) => Math.max(most, c.measureText(word).width), 0);
  if (widest <= width) return { size: type.size, rows: rowsOf(c, words, width, spaced) };
  // A hair less, because letters do not shrink by exactly the same share.
  const size = type.size * (width / widest) * 0.99;
  setFont(c, type.weight, size, type.family);
  return { size, rows: rowsOf(c, words, width, spaced) };
}

/** The biggest size at which the words fit into the box, and the rows they make there. */
export function fitRows(c: Canvas, words: readonly string[], spaced: boolean, box: { width: number; height: number }, type: { weight: number; family: string; most: number; leading: number }): { size: number; rows: Row[] } {
  let low = 4;
  let high = type.most;
  let best: { size: number; rows: Row[] } | undefined;
  for (let step = 0; step < 9; step += 1) {
    const size = step === 0 ? high : (low + high) / 2;
    setFont(c, type.weight, size, type.family);
    const rows = rowsOf(c, words, box.width, spaced);
    const fits = rows.length * size * type.leading <= box.height && rows.every((row) => row.width <= box.width);
    if (fits) {
      best = { size, rows };
      low = size;
      if (step === 0) break;
    } else high = size;
  }
  if (best) return best;
  setFont(c, type.weight, low, type.family);
  return { size: low, rows: rowsOf(c, words, box.width, spaced) };
}
