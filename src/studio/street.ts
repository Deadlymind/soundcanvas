// Paints the whole song as a street at night: the times above it, the houses, and the beats on the pavement.
import { cellPace, tones } from "@/sound/analyse";
import { type City, cityPaint, drawCity, type Sketch } from "@/show/city";
import { mix, palettes } from "@/show/colour";
import { setFont } from "@/show/type";
import { canvasFonts } from "@/ui/fonts";
import { clock, fineClock } from "@/ui/time";

const [night, main, second, light] = palettes.Midnight;
const ground = "#070c27";
const paint = cityPaint(ground, main, second, light);
/** Heights in CSS pixels: the times above the street, and the pavement with the beats below it. */
export const above = 20;
export const below = 10;

/** The street of a song that has not been heard yet: no light, and no house that stands out. */
export const dark: Sketch = { seconds: 1, loud: new Float32Array(cellPace), lit: new Uint8Array(cellPace * tones) };

/** A round number of seconds between two marks that leaves room for the writing. */
function markEvery(pixelsPerSecond: number, room = 58): number {
  return [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((step) => step * pixelsPerSecond >= room) ?? 600;
}

type Street = { left: number; view: number; width: number; tall: number; seconds: number; clip: { start: number; end: number }; times: Float32Array };

/** The part of the street that can be seen, with the times above it and the beats below. */
export function drawStreet(c: CanvasRenderingContext2D, city: City, { left, view, width, tall, seconds, clip, times }: Street): void {
  const each = width / seconds;
  c.fillStyle = ground;
  c.fillRect(0, 0, view, tall);
  const from = clip.start * each - left;
  const to = clip.end * each - left;
  // The sky over the clip is a little lighter.
  c.fillStyle = "#101a4d";
  c.fillRect(Math.max(0, from), above, Math.min(view, to) - Math.max(0, from), tall - above);
  const [a, b] = [left / width - 0.02, (left + view) / width + 0.02].map((part) => part * city.houses.length);
  const near: City = { ...city, houses: city.houses.slice(Math.max(0, Math.floor(a)), Math.ceil(b)) };
  drawCity(c, near, paint, { x: -left, floor: tall - below, done: clip.end / seconds, from: clip.start / seconds, backs: false });
  c.fillStyle = night;
  c.fillRect(0, tall - below, view, below);

  // The times.
  const step = markEvery(each);
  setFont(c, 500, 12, canvasFonts().text);
  c.textAlign = "left";
  c.textBaseline = "middle";
  for (let i = Math.max(0, Math.floor(left / each / step)); i * step <= seconds; i += 1) {
    const x = i * step * each - left;
    if (x > view) break;
    c.fillStyle = "#5f6ca6";
    c.fillRect(x, 3, 1, above - 6);
    c.fillStyle = "#aab4de";
    const text = step < 1 ? fineClock(i * step) : clock(i * step);
    if (x + c.measureText(text).width + 6 < view) c.fillText(text, x + 5, above / 2 + 0.5);
  }

  // The beats, or every fourth or sixteenth where they would touch.
  const gap = times.length > 1 ? ((times[times.length - 1] - times[0]) / (times.length - 1)) * each : 0;
  const every = [1, 2, 4, 8, 16, 32].find((count) => count * gap >= 5) ?? 64;
  for (let i = 0; i < times.length; i += every) {
    const x = times[i] * each - left;
    if (x < -4 || x > view + 4) continue;
    const inside = times[i] >= clip.start - 0.01 && times[i] <= clip.end + 0.01;
    c.fillStyle = inside ? second : mix(night, second, 0.35);
    c.beginPath();
    c.arc(x, tall - below / 2, 1.8, 0, Math.PI * 2);
    c.fill();
  }
}

/** The lamp that walks down the street, `x` and `tall` in pixels of the canvas. */
export function drawLamp(c: CanvasRenderingContext2D, x: number, tall: number, scale: number): void {
  const top = above * 0.55 * scale;
  c.fillStyle = light;
  c.fillRect(x - scale, top, 2 * scale, tall - top);
  c.beginPath();
  c.arc(x, top, 5 * scale, 0, Math.PI * 2);
  c.fill();
}
