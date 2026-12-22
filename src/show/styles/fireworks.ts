import { between, pace } from "../../sound/analyse";
import type { Beats } from "../../sound/beat";
import { mix } from "../colour";
import { along, clamp, disc, type Frame, hash, tau } from "../frame";

type Burst = { at: number; force: number; key: number };
const climb = 0.85;
const life = 1.9;

/** The rockets around a moment. They leave the ground early, so that they burst exactly on the beat. */
function bursts({ times, force }: Beats, t: number, loudness: (time: number) => number): Burst[] {
  if (!times.length) {
    // Without a steady beat one goes up every second or so, as big as the sound is loud then.
    const gap = 1.1;
    return Array.from({ length: Math.ceil((life + climb) / gap) + 2 }, (_, i) => {
      const key = Math.floor((t - life) / gap) + i;
      const at = (key + 0.6 * hash(key, 9)) * gap;
      return { at, force: loudness(at), key };
    }).filter(({ at, force: hit }) => at > t - life && at < t + climb && hit > 0.12);
  }
  const list: Burst[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const at = times[i];
    if (at < t - life) continue;
    if (at > t + climb) break;
    if (force[i] > 0.08) list.push({ at, force: force[i], key: i });
  }
  return list;
}

export function fireworks({ c, w, h, base, cx, room, t, look, levels, beats, analysis, main, second, light, ground, over, quiet }: Frame): void {
  const loudness = (time: number) => (analysis ? between(analysis.loud, pace, time) : 0.6);
  const now = levels(48);
  const gain = look.gain / 100;
  const roofs = h - base * 0.05;
  // Where words stand above the middle, the rockets burst below them.
  const words = Math.max(0, ...quiet.filter(({ x, wide }) => x * w < cx && (x + wide) * w > cx).map(({ y, tall }) => (y + tall) * h));
  const high = words ? words + base * 0.2 : h * 0.16;
  const low = words ? Math.max(high, h * 0.54) : h * 0.46;
  c.lineCap = "round";
  for (const { at, force, key } of bursts(beats, t, loudness)) {
    const since = t - at;
    const side = key % 2 ? 1 : -1;
    const x = cx + side * (0.06 + 0.34 * hash(key, 1)) * Math.min(room * 0.94, base * 1.75);
    const y = high + (low - high) * hash(key, 2);
    const from = cx + (x - cx) * 0.55;
    const colour = [main, second, light][Math.floor(hash(key, 4) * 3)];
    if (since < 0) {
      // On the way up: fast at first, slow at the top.
      const up = 1 - (-since / climb) ** 1.9;
      const tail = 1 - (Math.min(climb, -since + 0.13) / climb) ** 1.9;
      const px = (p: number) => from + (x - from) * p;
      const py = (p: number) => roofs + (y - roofs) * p;
      c.strokeStyle = mix(ground, light, 0.85);
      c.lineWidth = base * 0.0036;
      c.beginPath();
      c.moveTo(px(tail), py(tail));
      c.lineTo(px(up), py(up));
      c.stroke();
      continue;
    }
    const size = base * (0.17 + 0.23 * force * Math.min(1.35, gain)) * (0.85 + 0.3 * hash(key, 5));
    const open = 1 - Math.exp(-since * 5.2);
    // The tail is long while the sparks are fast, and it never closes up entirely.
    const before = open * (1 - 0.72 * Math.exp(-since * 1.7) - 0.05);
    const fade = clamp(1 - (since - 0.45) / (life - 0.45));
    if (since < 0.07) {
      c.fillStyle = light;
      disc(c, x, y, size * 0.2 * (1 - since / 0.09));
    }
    const kind = Math.floor(hash(key, 6) * 4);
    const sparks = Math.round((kind === 2 ? 0.22 : 0.62) * look.detail) + 9;
    const drop = base * 0.11 * since * since;
    const dropBefore = base * 0.11 * Math.max(0, since - 0.09) ** 2;
    for (let shell = 0; shell < (kind === 1 ? 2 : 1); shell += 1) {
      const paint = shell ? light : colour;
      c.strokeStyle = mix(ground, paint, 0.15 + 0.85 * fade);
      c.lineWidth = base * (kind === 2 ? 0.0105 : 0.0052) * (0.3 + 0.7 * fade);
      c.beginPath();
      for (let i = 0; i < sparks; i += 1) {
        const angle = (i / sparks) * tau + hash(key, 7) * tau + (shell ? tau / sparks / 2 : 0);
        // Sparks towards the viewer look shorter: that makes a ball out of a ring.
        const push = kind === 0 || kind === 3 ? 0.3 + 0.7 * Math.sqrt(hash(i, key + 11)) : shell ? 0.55 : 1;
        const cos = Math.cos(angle) * size * push;
        const sin = Math.sin(angle) * size * push;
        c.moveTo(x + cos * before, y + sin * before + dropBefore);
        c.lineTo(x + cos * open, y + sin * open + drop);
      }
      c.stroke();
    }
    if (kind === 3 && since > 0.45) {
      // Crackle at the end, as much as there is treble right now.
      c.fillStyle = light;
      const busy = along(now, 0.85);
      for (let i = 0; i < 26; i += 1) {
        if (hash(i + Math.floor(t * 24) * 31, key) > busy * 0.8) continue;
        const angle = hash(i, key + 21) * tau;
        const r = size * open * Math.sqrt(hash(i, key + 22));
        disc(c, x + Math.cos(angle) * r, y + Math.sin(angle) * r + drop, base * 0.0036 * fade);
      }
    }
  }
  // The town that watches. Its roofs are the levels of this moment.
  const houses = 44;
  const wide = w / houses;
  c.fillStyle = over ? mix(ground, "#000000", 0.2) : mix(ground, main, 0.13);
  c.beginPath();
  for (let i = 0; i < houses; i += 1) {
    const level = now[Math.floor(hash(i, 31) * 40)] ?? 0;
    const tall = base * (0.035 + 0.05 * hash(i, 32) + 0.075 * level);
    c.rect(i * wide - 0.5, h - tall, wide + 1, tall + 1);
  }
  c.fill();
  c.fillStyle = light;
  c.beginPath();
  for (let i = 0; i < houses; i += 1) {
    for (let k = 0; k < 2; k += 1) {
      const level = now[Math.floor(hash(i, 40 + k) * 47)] ?? 0;
      if (level > 0.5 + 0.3 * hash(i, 50 + k)) c.rect((i + 0.24 + 0.32 * k) * wide, h - base * (0.022 + 0.014 * k), wide * 0.18, base * 0.009);
    }
  }
  c.fill();
}
