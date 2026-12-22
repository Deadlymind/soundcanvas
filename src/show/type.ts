// Setting type on a canvas, for every script the app speaks.
import type { Canvas } from "./frame";

const joinedScripts = /[\p{Script=Arabic}\p{Script=Bengali}\p{Script=Devanagari}]/u;
/** Letters of these scripts hang together, so a word must never be drawn letter by letter. */
export const isJoined = (text: string): boolean => joinedScripts.test(text);

export function directionOf(text: string): "ltr" | "rtl" {
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text.match(/\p{L}/u)?.[0] ?? "") ? "rtl" : "ltr";
}

export function setFont(c: Canvas, weight: number, size: number, family: string): void {
  c.font = `${Math.round(weight)} ${Math.max(1, size).toFixed(2)}px ${family}`;
}

export type Placed = { text: string; index: number; x: number; width: number };
export type Row = { words: Placed[]; width: number };

/** Puts words into rows no wider than `width`. `x` counts from the reading start of the row. */
export function rowsOf(c: Canvas, words: readonly string[], width: number, spaced: boolean): Row[] {
  const gap = spaced ? c.measureText(" ").width : 0;
  const rows: Row[] = [];
  let row: Row = { words: [], width: 0 };
  for (const [index, text] of words.entries()) {
    const wide = c.measureText(text).width;
    const x = row.words.length ? row.width + gap : 0;
    if (row.words.length && x + wide > width) {
      rows.push(row);
      row = { words: [{ text, index, x: 0, width: wide }], width: wide };
    } else {
      row.words.push({ text, index, x, width: wide });
      row.width = x + wide;
    }
  }
  if (row.words.length) rows.push(row);
  return rows;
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
