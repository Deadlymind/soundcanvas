import { between, pace } from "../../sound/analyse";
import { mix } from "../colour";
import { clamp, disc, type Frame, tau } from "../frame";
import { directionOf, setFont } from "../type";
import { halo } from "./ground";

/** A record under a lamp. Each groove is a tone, and its two reflections open as far as the tone is loud. */
export function record(frame: Frame): void {
  const { c, base, cx, cy, t, look, levels, bass, main, second, light, ground, ink, analysis, clip, title, fonts } = frame;
  const size = base * 0.4;
  halo(frame, cx, cy, 1.04);
  // The rim is the whole clip, bent once around the record.
  const length = Math.max(0.1, clip.end - clip.start);
  const played = clamp((t - clip.start) / length);
  const marks = 180;
  for (const done of [false, true]) {
    c.strokeStyle = done ? second : mix(ground, main, 0.42);
    c.lineWidth = (size * tau) / marks / 2.2;
    c.lineCap = "round";
    c.beginPath();
    for (let i = 0; i < marks; i += 1) {
      const part = (i + 0.5) / marks;
      if (part <= played !== done) continue;
      const angle = part * tau - tau / 4;
      const loud = analysis ? between(analysis.loud, pace, clip.start + part * length) : 0;
      const from = size * 1.045;
      const to = from + base * (0.004 + 0.046 * loud ** 1.6);
      c.moveTo(cx + Math.cos(angle) * from, cy + Math.sin(angle) * from);
      c.lineTo(cx + Math.cos(angle) * to, cy + Math.sin(angle) * to);
    }
    c.stroke();
  }
  c.fillStyle = mix(ground, "#000000", 0.35);
  disc(c, cx, cy, size);

  const grooves = Math.max(8, Math.round(look.detail / 4));
  const inner = size * 0.4;
  const step = (size * 0.965 - inner) / grooves;
  const now = levels(grooves);
  c.lineCap = "butt";
  // Every groove stays faintly visible in the dark.
  c.strokeStyle = mix(ground, main, 0.13);
  c.lineWidth = Math.max(0.8, step * 0.12);
  c.beginPath();
  for (let i = 0; i < grooves; i += 1) {
    const r = inner + (i + 0.5) * step;
    c.moveTo(cx + r, cy);
    c.arc(cx, cy, r, 0, tau);
  }
  c.stroke();
  const lamp = -0.72;
  c.lineWidth = step * 0.66;
  for (let i = 0; i < grooves; i += 1) {
    // Bass sits on the outer grooves, where a real record has the most room.
    const v = now[grooves - 1 - i];
    if (v < 0.03) continue;
    const open = v ** 1.5 * 1.22;
    const r = inner + (i + 0.5) * step;
    c.strokeStyle = mix(second, main, clamp((1 - i / grooves) * 1.4));
    c.beginPath();
    c.arc(cx, cy, r, lamp - open, lamp + open);
    c.moveTo(cx + Math.cos(lamp + Math.PI - open) * r, cy + Math.sin(lamp + Math.PI - open) * r);
    c.arc(cx, cy, r, lamp + Math.PI - open, lamp + Math.PI + open);
    c.stroke();
  }

  // The label turns at 33⅓ rounds a minute.
  const label = size * (0.345 + 0.016 * bass);
  c.fillStyle = light;
  disc(c, cx, cy, label);
  c.save();
  c.translate(cx, cy);
  c.rotate((t * tau * (100 / 3)) / 60);
  c.fillStyle = second;
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, label, 0.18 * tau, 0.32 * tau);
  c.closePath();
  c.fill();
  const name = title.trim();
  if (name) {
    c.fillStyle = inkFor(light, ink, ground);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.direction = directionOf(name);
    let type = label * 0.24;
    setFont(c, 800, type, fonts.display);
    const wide = c.measureText(name).width;
    if (wide > label * 1.5) type *= (label * 1.5) / wide;
    setFont(c, 800, type, fonts.display);
    c.fillText(name, 0, -label * 0.42);
  }
  c.restore();
  c.fillStyle = ground;
  disc(c, cx, cy, size * 0.03);

  // The arm moves in from the rim to the label while the clip plays.
  const pivot = { x: cx + size * 1.06, y: cy - size * 1.1 };
  const reach = size * (0.95 - 0.52 * played);
  const needle = { x: cx + Math.cos(-0.12) * reach, y: cy + Math.sin(-0.12) * reach };
  c.strokeStyle = ink;
  c.lineCap = "round";
  c.lineWidth = base * 0.0085;
  c.beginPath();
  c.moveTo(pivot.x, pivot.y);
  c.lineTo(pivot.x - size * 0.02, needle.y - size * 0.34);
  c.lineTo(needle.x, needle.y);
  c.stroke();
  c.lineWidth = base * 0.022;
  c.beginPath();
  c.moveTo(needle.x, needle.y);
  c.lineTo(needle.x + (pivot.x - size * 0.02 - needle.x) * 0.16, needle.y - size * 0.34 * 0.16);
  c.stroke();
  c.fillStyle = ink;
  disc(c, pivot.x, pivot.y, base * 0.026);
}

function inkFor(label: string, ink: string, ground: string): string {
  // On a light label the ground colour reads best, on a dark one the ink.
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(label.slice(at, at + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 > 140 ? (ink === "#ffffff" ? ground : ink) : "#ffffff";
}
