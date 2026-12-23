import { mix } from "../colour";
import { clamp, type Frame } from "../frame";
import { sung, unitsOf } from "../words";
import { directionOf, fitRows, isJoined, setFont, signsOf } from "../type";

const heaviest = 880;

/**
 * The words are the show. Each letter listens to one tone: it gets heavier and taller with it.
 * Shows the line being sung, or the title when nobody sings.
 */
export function letters({ c, h, base, cx, cy, room, t, levels, bass, main, second, light, ground, title, line, fonts }: Frame): void {
  const singing = line && t >= line.at - 0.05 && t < line.end + 0.25 ? line : undefined;
  const text = singing?.text ?? title;
  const units = singing?.units ?? unitsOf(text);
  if (!units.length) return;
  const spaced = singing?.spaced ?? true;
  const box = { width: Math.min(room * 0.88, base * 1.85), height: h * 0.56 };
  // The room is measured at the heaviest weight, so nothing moves aside when a letter grows.
  const { size, rows } = fitRows(c, units, spaced, box, { weight: heaviest, family: fonts.display, most: base * 0.4, leading: 1.34 });
  const joined = isJoined(text);
  const rtl = directionOf(text) === "rtl";
  const pitch = size * 1.34;
  const top = cy - ((rows.length - 1) * pitch) / 2 + size * 0.36;
  const total = joined ? units.length : units.reduce((sum, unit) => sum + signsOf(unit).length, 0);
  const now = levels(Math.max(12, Math.min(48, total)));
  let place = 0;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.direction = rtl ? "rtl" : "ltr";
  for (const [r, row] of rows.entries()) {
    const y = top + r * pitch;
    for (const word of row.words) {
      const start = rtl ? cx + row.width / 2 - word.x - word.width : cx - row.width / 2 + word.x;
      const part = singing ? sung(singing, word.index, t) : 1;
      const waiting = singing !== undefined && part === 0;
      const shapes = joined ? [word.text] : signsOf(word.text);
      setFont(c, heaviest, size, fonts.display);
      const widths = shapes.map((shape) => c.measureText(shape).width);
      const scale = word.width / Math.max(1, widths.reduce((sum, wide) => sum + wide, 0));
      let x = start;
      for (const [k, shape] of shapes.entries()) {
        const level = now[Math.floor((place / Math.max(1, total)) * now.length)] ?? 0;
        place += 1;
        const slot = widths[k] * scale;
        const loud = clamp(level * 0.85 + bass * 0.25) ** 1.4;
        c.save();
        c.translate(x + slot / 2, y);
        c.scale(1, 0.74 + 0.62 * loud);
        setFont(c, waiting ? 220 : 200 + (heaviest - 200) * loud, size, fonts.display);
        c.fillStyle = waiting ? mix(ground, main, 0.34) : singing && part < 1 ? light : loud > 0.72 ? second : main;
        c.fillText(shape, 0, 0);
        c.restore();
        x += slot;
      }
    }
  }
}
