// What lies behind the styles: flat steps of light and slow dust.
import { mix } from "../colour";
import { awayFrom, disc, type Frame, hash } from "../frame";

/** Light on the ground, in flat steps like a poster, not as a glow. */
export function halo({ c, base, ground, main, bass, over }: Frame, x: number, y: number, size = 1): void {
  if (over) return;
  for (let step = 0; step < 3; step += 1) {
    c.fillStyle = mix(ground, main, 0.028 + step * 0.03);
    disc(c, x, y, base * size * (0.86 - step * 0.2) * (1 + bass * 0.05 * (step + 1)));
  }
}

export function dust(frame: Frame): void {
  const { c, w, h, base, t, light, main, levels, ground, quiet } = frame;
  const treble = levels(24);
  const lively = (treble[17] + treble[19] + treble[21]) / 3;
  const count = 150;
  const colours = [light, main, main].map((colour, i) => mix(ground, colour, (i === 1 ? 0.75 : 0.5) * (0.65 + 0.35 * lively)));
  for (const [kind, colour] of colours.entries()) {
    c.fillStyle = colour;
    c.beginPath();
    for (let i = kind; i < count; i += 3) {
      const depth = 0.3 + 0.7 * hash(i, 3);
      const x = (((hash(i, 1) + t * 0.0045 * depth) % 1) + 1) % 1;
      const y = (((hash(i, 2) - t * 0.007 * depth) % 1) + 1) % 1;
      const size = base * (0.0011 + 0.0024 * depth * depth) * (1 + 0.6 * lively * hash(i, Math.floor(t * 6))) * awayFrom(quiet, x * w, y * h, frame);
      if (size > 0) c.rect(x * w - size / 2, y * h - size / 2, size, size);
    }
    c.fill();
  }
}
