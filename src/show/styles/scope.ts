import { clear, mix } from "../colour";
import type { Canvas, Frame } from "../frame";

/** An oscilloscope: the wave of both channels as it is, standing still on every steady tone. */
export function scope({ c, h, base, cx, cy, room, look, wave, stereo, main, second, light, ground, over }: Frame): void {
  const wide = Math.min(room * 0.9, base * 1.9);
  const tall = Math.min(h * 0.66, base * 0.72, wide * 0.8);
  const left = cx - wide / 2;
  const top = cy - tall / 2;
  // The measuring grid of the screen.
  const across = Math.round((wide / tall) * 8);
  c.strokeStyle = over ? clear(main, 0.22) : mix(ground, main, 0.16);
  c.lineWidth = Math.max(1, base * 0.0012);
  c.beginPath();
  for (let i = 0; i <= across; i += 1) {
    c.moveTo(left + (i * wide) / across, top);
    c.lineTo(left + (i * wide) / across, top + tall);
  }
  for (let i = 0; i <= 8; i += 1) {
    c.moveTo(left, top + (i * tall) / 8);
    c.lineTo(left + wide, top + (i * tall) / 8);
  }
  c.stroke();
  const seconds = 0.008 + (look.detail / 168) * 0.052;
  const count = Math.max(240, Math.round(Math.min(1400, wide / 1.6)));
  const gain = (look.gain / 100) * 1.25;
  c.lineJoin = "round";
  c.lineCap = "round";
  const sides = stereo ? (["left", "right"] as const) : (["left"] as const);
  for (const [k, side] of sides.entries()) {
    const middle = cy + (sides.length > 1 ? (k ? 1 : -1) * tall * 0.21 : 0);
    const reach = tall * (sides.length > 1 ? 0.27 : 0.46);
    const samples = wave(seconds, count, side);
    const colour = k ? second : main;
    const path = () => {
      c.beginPath();
      for (let i = 0; i < count; i += 1) {
        const x = left + (i / (count - 1)) * wide;
        const y = middle - Math.max(-1, Math.min(1, samples[i] * gain)) * reach;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
    };
    stroke(c, path, clear(colour, 0.2), base * 0.022);
    stroke(c, path, colour, base * 0.0062);
    stroke(c, path, mix(colour, light, 0.75), base * 0.0018);
  }
}

function stroke(c: Canvas, path: () => void, colour: string, width: number): void {
  c.strokeStyle = colour;
  c.lineWidth = width;
  path();
  c.stroke();
}
