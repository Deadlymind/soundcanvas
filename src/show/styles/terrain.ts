import { mix } from "../colour";
import { along, disc, type Frame, hash } from "../frame";
import { halo } from "./ground";

/** A road through the song. What is far away has not sounded yet; it reaches you when it does. */
export function terrain(frame: Frame): void {
  const { c, w, h, base, cx, cy, t, look, levels, bass, main, second, light, ground, over } = frame;
  const horizon = Math.min(cy + base * 0.03, h * 0.62);
  const sun = base * (0.165 + 0.02 * bass);
  halo(frame, cx, horizon - sun * 0.55, 0.9);
  c.fillStyle = light;
  disc(c, cx, horizon - sun * 0.62, sun);

  const ahead = 3.2;
  const rows = 34;
  const gap = ahead / rows;
  const half = Math.round(look.detail / 4);
  const floor = h - horizon;
  const near = 0.085;
  const points: number[] = [];
  // From far to near, so that each ridge hides what is behind it.
  for (let row = rows; row >= -1; row -= 1) {
    const at = (Math.floor(t / gap) + row) * gap;
    const depth = (at - t) / ahead;
    if (depth > 1 || depth < -0.045) continue;
    const scale = near / (near + Math.max(-0.05, depth) * 0.92);
    const ground0 = horizon + floor * 1.16 * scale - floor * 0.092;
    const now = levels(half, at);
    const wide = Math.max(w, base * 1.3) * 1.75 * scale + base * 0.32 * (1 - scale);
    const tall = base * 1.05 * scale ** 0.84;
    points.length = 0;
    for (let i = -half; i <= half; i += 1) {
      const part = Math.abs(i) / half;
      // Treble grows beside the road, bass makes the mountains at the edge.
      const v = along(now, 1 - part) ** 1.9;
      // No two peaks are the same, but each keeps its shape on the way to you.
      const rough = 0.32 + 0.68 * hash(Math.round(at / gap) * 97 + i, 5);
      const rise = part < 0.09 ? 0 : (0.2 + 0.8 * part) * v * rough;
      points.push(cx + (i / half) * wide, ground0 - tall * rise);
    }
    const close = Math.max(0, 1 - depth);
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.lineTo(points[points.length - 2], h + base);
    c.lineTo(points[0], h + base);
    c.closePath();
    c.fillStyle = over ? mix(ground, main, 0.05) : mix(ground, main, 0.12 * (1 - close));
    c.fill();
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.strokeStyle = mix(ground, mix(second, main, Math.min(1, close * 1.15)), 0.3 + 0.7 * close);
    c.lineWidth = base * (0.0014 + 0.0044 * scale);
    c.lineJoin = "round";
    c.stroke();
  }
}
