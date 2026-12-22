import { mix } from "../colour";
import { along, disc, type Frame, soft, tau } from "../frame";
import { halo } from "./ground";

/** A sun whose rays are the tones, bass at the foot and treble at the top. The rings are what it just played. */
export function orbit(frame: Frame): void {
  const { c, base, cx, cy, t, look, levels, bass, main, second, light, ground } = frame;
  halo(frame, cx, cy);
  const heart = base * (0.118 + 0.026 * bass);
  const foot = base * 0.176;

  // Rings on their way out, each a little older than the one before.
  const steps = 48;
  const points = new Float32Array(steps * 4);
  c.lineJoin = "round";
  for (let ring = 7; ring >= 1; ring -= 1) {
    const old = levels(48, t - ring * 0.06);
    for (let i = 0; i < steps * 2; i += 1) {
      const angle = (i / (steps * 2)) * tau + tau / 4;
      const part = 1 - Math.abs(i / steps - 1);
      const r = foot + base * (0.035 + 0.037 * ring + 0.17 * along(old, part * 0.94) ** 1.4);
      points[i * 2] = cx + Math.cos(angle) * r;
      points[i * 2 + 1] = cy + Math.sin(angle) * r;
    }
    c.strokeStyle = mix(ground, mix(second, main, ring / 7), 0.82 - ring * 0.095);
    c.lineWidth = base * 0.0024;
    c.beginPath();
    soft(c, points, true);
    c.stroke();
  }

  const count = look.detail;
  const now = levels(count);
  const step = tau / 2 / count;
  const turn = Math.sin(t * 0.21) * 0.12;
  c.lineCap = "round";
  c.lineWidth = Math.max(1, foot * step * 0.6);
  // Rays of one colour go down in one stroke.
  const shades = 12;
  for (let shade = 0; shade < shades; shade += 1) {
    c.strokeStyle = mix(second, main, Math.min(1, (shade / (shades - 1)) * 1.5));
    c.beginPath();
    for (let i = Math.floor((shade * count) / shades); i < Math.floor(((shade + 1) * count) / shades); i += 1) {
      const far = foot + base * (0.004 + 0.232 * now[i] ** 1.5);
      for (const side of [1, -1]) {
        const angle = tau / 4 + turn + side * (i + 0.5) * step;
        c.moveTo(cx + Math.cos(angle) * foot, cy + Math.sin(angle) * foot);
        c.lineTo(cx + Math.cos(angle) * far, cy + Math.sin(angle) * far);
      }
    }
    c.stroke();
  }
  c.fillStyle = light;
  disc(c, cx, cy, heart);
}
