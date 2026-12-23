// What stands in front of a show: the title with the artist, and the words in time.
import { mix } from "./colour";
import { type Canvas, disc, ease } from "./frame";
import type { Look } from "./look";
import { directionOf, fitRows, type Row, rowsWithin, setFont } from "./type";
import { lineAt, type SungLine, sung } from "./words";

export type Overlay = { c: Canvas; w: number; h: number; base: number; look: Look; ground: string; main: string; light: string; ink: string; fonts: { display: string; text: string } };

/** Letters with a rim in the ground colour can be read over anything. */
function put(c: Canvas, text: string, x: number, y: number, fill: string, rim: string, width: number): void {
  if (width > 0) {
    c.lineJoin = "round";
    c.lineWidth = width;
    c.strokeStyle = rim;
    c.strokeText(text, x, y);
  }
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

/** Draws title and artist. Returns how much room they take at the bottom. */
export function credits({ c, w, h, base, look, ground, ink, fonts }: Overlay, title: string, artist: string): number {
  if (look.credits === "hidden" || (!title.trim() && !artist.trim())) return 0;
  const centre = look.credits === "centre";
  // An Arabic title stands in the other corner, where its lines begin.
  const right = directionOf(title.trim() || artist) === "rtl";
  const edge = base * 0.062;
  const width = centre ? w * 0.86 : Math.min(w - edge * 2, base * 1.3);
  const x = centre ? w / 2 : right ? w - edge : edge;
  c.textAlign = centre ? "center" : right ? "right" : "left";
  c.textBaseline = "alphabetic";
  let y = h - edge;
  /** One line, as big as wanted or as the room allows. */
  const write = (text: string, weight: number, wanted: number, family: string, fill: string, rim: number): number => {
    c.direction = directionOf(text);
    setFont(c, weight, wanted, family);
    const size = wanted * Math.min(1, width / Math.max(1, c.measureText(text).width));
    setFont(c, weight, size, family);
    put(c, text, x, y, fill, ground, size * rim);
    return size;
  };
  if (artist.trim()) {
    write(artist, 500, base * 0.03, fonts.text, mix(ground, ink, 0.86), 0.27);
    y -= base * 0.046;
  }
  if (title.trim()) y -= write(title, 700, base * 0.05, fonts.display, ink, 0.2);
  return h - y;
}

type Setting = { rows: Row[]; size: number; pitch: number; rtl: boolean };

/** Draws the rows of one line, centred on `x`, each word painted by `paint`. */
function lay(c: Canvas, x: number, top: number, { rows, pitch, rtl }: Setting, paint: (word: Row["words"][number], x: number, y: number) => void): void {
  c.textAlign = rtl ? "right" : "left";
  c.textBaseline = "alphabetic";
  c.direction = rtl ? "rtl" : "ltr";
  for (const [i, row] of rows.entries()) {
    const start = rtl ? x + row.width / 2 : x - row.width / 2;
    for (const word of row.words) paint(word, rtl ? start - word.x : start + word.x, top + i * pitch);
  }
}

/** The line now and the one after it. Each word fills with light while it is sung. */
function follow({ c, w, h, base, look, ground, light, ink, fonts }: Overlay, lines: readonly SungLine[], t: number, floor: number): void {
  const at = lineAt(lines, t);
  // A line stays a moment after its end, unless the next one waits already.
  const now = at >= 0 && t < Math.max(lines[at].end + 0.9, 0) ? at : -1;
  const next = now >= 0 ? now + 1 : at + 1;
  const first = lines[now >= 0 ? now : next];
  if (!first || (now < 0 && first.at - t > 3.4)) return;
  const size = (base * 0.064 * look.words.size) / 100;
  const width = Math.min(w * 0.88, base * 1.75);
  const setting = (line: SungLine, scale: number): Setting => {
    const set = rowsWithin(c, line.units, line.spaced, width, { weight: 700, size: size * scale, family: fonts.display });
    return { ...set, pitch: set.size * 1.3, rtl: directionOf(line.text) === "rtl" };
  };
  const big = setting(first, 1);
  const after = now >= 0 ? lines[next] : undefined;
  const small = after && after.at - t < 6 ? setting(after, 0.62) : undefined;
  const tall = big.rows.length * big.pitch + (small ? small.rows.length * small.pitch + size * 0.18 : 0);
  const { place } = look.words;
  const top = place === "top" ? base * 0.075 : place === "middle" ? (h - tall) / 2 : h - floor - base * 0.05 - tall;
  if (now < 0) {
    // Three lamps count the singer in.
    const wait = first.at - t;
    for (let i = 0; i < 3; i += 1) {
      c.fillStyle = wait > 0.6 * (3 - i) - 0.05 ? light : mix(ground, ink, 0.28);
      disc(c, w / 2 + (i - 1) * size * 0.62, top - size * 0.32, size * 0.13);
    }
  }
  setFont(c, 700, big.size, fonts.display);
  lay(c, w / 2, top + big.size * 0.95, big, ({ text, index, width: wide }, x, y) => {
    const part = now < 0 ? 0 : sung(first, index, t);
    put(c, text, x, y, part >= 1 ? light : mix(ground, ink, 0.92), ground, big.size * 0.2);
    if (part > 0 && part < 1) {
      c.save();
      c.beginPath();
      const from = big.rtl ? x - wide * part : x;
      c.rect(from, y - big.size, wide * part, big.size * 1.4);
      c.clip();
      c.fillStyle = light;
      c.fillText(text, x, y);
      c.restore();
    }
  });
  if (after && small) {
    setFont(c, 700, small.size, fonts.display);
    lay(c, w / 2, top + big.rows.length * big.pitch + size * 0.18 + small.size * 0.95, small, ({ text }, x, y) => put(c, text, x, y, mix(ground, ink, 0.66), ground, small.size * 0.2));
  }
}

/** One line fills the picture. Every word lands when it is sung. */
function single({ c, w, h, base, look, ground, light, ink, fonts }: Overlay, lines: readonly SungLine[], t: number, floor: number): void {
  const at = lineAt(lines, t);
  if (at < 0) return;
  const line = lines[at];
  const gone = ease(t, line.end + 0.25, line.end + 0.5);
  if (gone >= 1) return;
  const { place, size: scale } = look.words;
  const box = { width: (Math.min(w * 0.9, base * 1.9) * Math.min(100, scale)) / 100, height: (h * 0.5 * scale) / 100 };
  const { size, rows } = fitRows(c, line.units, line.spaced, box, { weight: 850, family: fonts.display, most: (base * 0.17 * scale) / 100, leading: 1.12 });
  const pitch = size * 1.12;
  const tall = rows.length * pitch;
  const top = place === "top" ? base * 0.08 : place === "middle" ? (h - tall) / 2 : h - Math.max(floor, base * 0.03) - base * 0.05 - tall;
  const rtl = directionOf(line.text) === "rtl";
  c.save();
  c.globalAlpha = 1 - gone;
  setFont(c, 850, size, fonts.display);
  lay(c, w / 2, top + size * 0.86, { rows, size, pitch, rtl }, ({ text, index, width: wide }, x, y) => {
    const since = t - line.words[index];
    if (since < 0) return;
    const land = 1 + 0.16 * (1 - ease(since, 0, 0.14));
    const middle = rtl ? x - wide / 2 : x + wide / 2;
    const newest = since < (line.words[index + 1] ?? line.end) - line.words[index];
    c.save();
    c.translate(middle, y - size * 0.36);
    c.scale(land, land);
    c.translate(-middle, -(y - size * 0.36));
    put(c, text, x, y, newest && t < line.end ? light : ink, ground, size * 0.16);
    c.restore();
  });
  c.restore();
}

/** All lines pass by like the end credits of a film. The one being sung is in the middle. */
function roll({ c, w, h, base, look, ground, light, ink, fonts }: Overlay, lines: readonly SungLine[], t: number, floor: number): void {
  const size = (base * 0.056 * look.words.size) / 100;
  const width = Math.min(w * 0.86, base * 1.6);
  const at = lineAt(lines, t);
  const { place } = look.words;
  const middle = place === "top" ? h * 0.27 : place === "middle" ? h * 0.5 : h - floor - base * 0.21;
  const gap = size * 0.62;
  const settings = new Map<number, Setting>();
  const setting = (i: number): Setting => {
    let known = settings.get(i);
    if (!known) {
      const set = rowsWithin(c, lines[i].units, lines[i].spaced, width, { weight: 700, size, family: fonts.display });
      known = { ...set, pitch: set.size * 1.24, rtl: directionOf(lines[i].text) === "rtl" };
      settings.set(i, known);
    }
    return known;
  };
  const tall = (i: number) => setting(i).rows.length * setting(i).pitch + gap;
  // Between two lines the roll moves on, and it is there when the next one starts.
  const now = Math.max(0, at);
  const coming = lines[now + 1];
  const start = coming ? Math.max(lines[now].at, coming.at - 0.7) : 0;
  const part = at >= 0 && coming ? ease(t, start, coming.at) : 0;
  const lead = at < 0 ? Math.min(h, (lines[0].at - t) * size * 1.1) : 0;
  const centre = middle + lead - (coming && part ? ((tall(now) + tall(now + 1)) / 2) * part : 0);
  const reach = base * 0.27;
  const paint = (i: number, y: number) => {
    const far = Math.abs(y - middle);
    const seen = 1 - ease(far, reach * 0.55, reach);
    if (seen <= 0) return;
    const block = setting(i);
    c.globalAlpha = seen;
    setFont(c, 700, block.size, fonts.display);
    lay(c, w / 2, y - ((block.rows.length - 1) * block.pitch) / 2 + block.size * 0.36, block, ({ text, index }, x, line) => {
      const lit = i < at || (i === at && sung(lines[i], index, t) > 0.02);
      // A fading line has no rim: two half clear layers would show through each other.
      put(c, text, x, line, i === at && lit ? light : mix(ground, ink, i === at ? 0.9 : 0.62), ground, seen < 1 ? 0 : block.size * 0.2);
    });
  };
  c.save();
  let y = centre;
  for (let i = now; i < lines.length && y < middle + reach * 1.4; i += 1) {
    paint(i, y);
    if (i + 1 < lines.length) y += (tall(i) + tall(i + 1)) / 2;
  }
  y = centre;
  for (let i = now - 1; i >= 0 && y > middle - reach * 1.4; i -= 1) {
    y -= (tall(i) + tall(i + 1)) / 2;
    paint(i, y);
  }
  c.restore();
}

export function singAlong(overlay: Overlay, lines: readonly SungLine[], t: number, floor: number): void {
  if (!lines.length) return;
  if (overlay.look.words.style === "follow") follow(overlay, lines, t, floor);
  else if (overlay.look.words.style === "single") single(overlay, lines, t, floor);
  else roll(overlay, lines, t, floor);
}
