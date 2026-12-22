import { mix } from "../colour";
import { along, clamp, type Frame, soft } from "../frame";

/** Air above a hot road. The sound rises from the middle line and reaches the outer ones a moment later. */
export function mirage({ c, w, h, base, cx, cy, t, look, levels, main, second, light, ground }: Frame): void {
  const lines = 42;
  const steps = Math.round(look.detail * 0.75);
  const points = new Float32Array(steps * 2);
  // From one side of the picture to the other, wherever its middle is.
  const wide = Math.max(Math.max(cx, w - cx) * 1.92, base * 1.1);
  const tall = Math.min(h * 0.62, base * 0.86);
  c.lineWidth = base * 0.0029;
  c.lineCap = "round";
  for (let line = 0; line < lines; line += 1) {
    const place = line / (lines - 1) - 0.5;
    const now = levels(48, t - Math.abs(place) * 0.62);
    for (let i = 0; i < steps; i += 1) {
      const p = i / (steps - 1);
      const out = Math.abs(p * 2 - 1);
      const v = along(now, out * 0.96) ** 1.7;
      const calm = (1 - out ** 3) * (1 - Math.abs(place) * 0.55);
      const swing = Math.sin(p * 9 + line * 0.21 - t * 1.6) * 0.62 + Math.sin(p * 17 - line * 0.13 + t * 2.3) * 0.38;
      points[i * 2] = cx + (p - 0.5) * wide;
      points[i * 2 + 1] = cy + place * tall + base * (0.008 * swing + 0.25 * v * swing) * calm;
    }
    const shade = place < 0 ? mix(main, light, clamp(-place * 2)) : mix(main, second, clamp(place * 2.2));
    c.strokeStyle = mix(ground, shade, 0.95 - Math.abs(place) * 0.7);
    c.beginPath();
    soft(c, points);
    c.stroke();
  }
}
