import { mix } from "../colour";
import type { Frame } from "../frame";

/** A skyline on the water. Bass stands in the middle, treble at both ends, and the lamps on top come down slowly. */
export function columns({ c, base, cx, cy, h, room, t, look, levels, main, second, light, ground }: Frame): void {
  const half = Math.max(8, Math.round(look.detail / 2));
  const count = half * 2;
  const wide = Math.min(room * 0.9, base * 1.86);
  const step = wide / count;
  const bar = Math.max(1, step * 0.64);
  const shore = Math.min(h * 0.82, cy + base * 0.2);
  const tall = Math.min(shore - h * 0.08, base * 0.64);
  const now = levels(half);
  // The lamps hang in the air for a moment before they sink.
  const caps = Float32Array.from(now);
  for (let back = 1; back <= 10; back += 1) {
    const old = levels(half, t - back * 0.075);
    const fallen = Math.max(0, back * 0.075 - 0.18) * 0.75;
    for (let i = 0; i < half; i += 1) caps[i] = Math.max(caps[i], old[i] - fallen);
  }
  const round = Math.min(bar / 2, base * 0.01);
  const height = (v: number) => base * 0.008 + tall * v ** 1.35;
  const x = (i: number, side: number) => cx + (side > 0 ? i * step : -(i + 1) * step) + (step - bar) / 2;
  const shades = 8;
  for (let shade = 0; shade < shades; shade += 1) {
    const colour = mix(second, main, Math.min(1, (shade / (shades - 1)) * 1.6));
    const from = Math.floor((shade * half) / shades);
    const to = Math.floor(((shade + 1) * half) / shades);
    c.fillStyle = mix(ground, colour, 0.26);
    c.beginPath();
    for (let i = from; i < to; i += 1) for (const side of [1, -1]) c.roundRect(x(i, side), shore + base * 0.014, bar, height(now[i]) * 0.3, round);
    c.fill();
    c.fillStyle = colour;
    c.beginPath();
    for (let i = from; i < to; i += 1) for (const side of [1, -1]) c.roundRect(x(i, side), shore - height(now[i]), bar, height(now[i]), round);
    c.fill();
  }
  c.fillStyle = light;
  c.beginPath();
  const cap = Math.max(1.5, Math.min(bar, base * 0.012));
  for (let i = 0; i < half; i += 1) for (const side of [1, -1]) c.roundRect(x(i, side), shore - height(caps[i]) - cap * 2, bar, cap, cap / 2);
  c.fill();
}
