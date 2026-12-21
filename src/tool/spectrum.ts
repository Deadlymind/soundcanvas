import { clamp } from "./media";
const tau = 2 * Math.PI;
const length = 2048;
const windowShape = Float32Array.from(
  { length },
  (_, i) => 0.5 - 0.5 * Math.cos((tau * i) / (length - 1)),
);
// Cooley–Tukey, in-place butterfly on the windowed PCM values.
export function fft(pcm: Float32Array, center: number) {
  const re = new Float32Array(length),
    im = new Float32Array(length);
  const offset = Math.round(center) - length / 2;
  for (let i = 0, j = 0; i < length; i++) {
    re[j] = (pcm[i + offset] || 0) * windowShape[i];
    let bit = length >> 1;
    while (bit && j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j |= bit;
  }
  for (let size = 2; size <= length; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const a = Math.cos((tau * k) / size),
        b = -Math.sin((tau * k) / size);
      for (let i = k; i < length; i += size) {
        const j = i + size / 2;
        const x = re[j] * a - im[j] * b;
        const y = re[j] * b + im[j] * a;
        re[j] = re[i] - x;
        im[j] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
  return Float32Array.from(
    { length: length / 2 },
    (_, i) => (Math.hypot(re[i], im[i]) * 4) / length,
  );
}

export function bands(
  pcm: Float32Array,
  rate: number,
  t: number,
  amount: number,
  count = 90,
  right?: Float32Array,
) {
  const freq = fft(pcm, t * rate);
  if (right) {
    const other = fft(right, t * rate);
    for (let i = 0; i < freq.length; i++) freq[i] = Math.max(freq[i], other[i]);
  }
  const end = Math.min(15500, rate / 2);
  const boundary = (i: number) =>
    Math.max(1, Math.floor((42 * (end / 42) ** (i / count) * length) / rate));
  return Array.from({ length: count }, (_, i) => {
    const lo = boundary(i),
      hi = Math.max(lo + 1, boundary(i + 1));
    let peak = 0;
    for (let j = lo; j < hi; j++) peak = Math.max(peak, freq[j] || 0);
    return clamp(
      (1 + (20 * Math.log10(Math.max(0.00001, peak))) / 64) * amount,
    );
  });
}

export function originalBeat(rate: number, seconds: number) {
  const notes = [220, 261.626, 329.628, 392, 440, 523.251, 493.88, 329.628];
  const bass = [55, 43.6535, 65.406, 48.999];
  let seed = 91267;
  return Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => {
    const t = i / rate;
    const sub = Math.floor(t * 4);
    const eighth = t % 0.25;
    const beat = t % 0.5;
    const f = notes[sub % notes.length];
    const tone =
      (Math.sin(tau * f * t) +
        Math.sin(tau * f * 2 * t) * 0.3 +
        Math.sin(tau * f * 3 * t) * 0.2) *
      0.187;
    const low = Math.sin(tau * bass[Math.floor(t / 2) % 4] * t) * 0.155;
    const kick =
      Math.sin(tau * (50 * beat + 2.8 * (1 - Math.exp(-beat * 44)))) *
      0.39 *
      Math.exp(-beat * 12);
    seed = (seed * 16807) % 2147483647;
    const noise =
      (seed / 2147483647 - 0.5) *
      Math.exp(-eighth * (sub % 4 === 2 ? 19 : 68)) *
      (sub % 4 === 2 ? 0.27 : 0.16);
    const decay = clamp(eighth * 120) * clamp((0.25 - eighth) * 100);
    return (
      ((Math.exp(-eighth * 8) * tone + low) * decay + kick + noise) *
      clamp((seconds - t) * 3)
    );
  });
}

export const palettes = {
  Ultraviolet: ["#110e29", "#a595ff", "#ff90e3", "#66e4ff"],
  Tangerine: ["#241214", "#ffe181", "#ff9253", "#ff5474"],
  Lagoon: ["#041c27", "#b9ff97", "#24efce", "#75a9fc"],
  Mono: ["#09090a", "#c1c1c4", "#fafafa", "#767678"],
};
export const modes = ["Orbit", "Mirage", "Columns", "Scope"] as const;
export type Look = {
  theme: keyof typeof palettes;
  colors?: string[];
  mode: (typeof modes)[number];
  detail: number;
  amount: number;
  title: string;
  artist: string;
  particles: boolean;
};

// An absent title follows the language. Even an empty edited title is explicit.
export type Settings = Omit<Look, "title"> & { title?: string };
export const demoStyle: Settings = {
  theme: "Ultraviolet",
  mode: "Orbit",
  artist: "SoundCanvas",
  particles: true,
  amount: 113,
  detail: 96,
};

function textDirection(text: string) {
  const firstLetter = text.match(/\p{L}/u)?.[0] ?? "";
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(firstLetter)
    ? "rtl"
    : "ltr";
}

export function drawSpectrum(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  buffer: Pick<AudioBuffer, "numberOfChannels" | "getChannelData" | "sampleRate">,
  t: number,
  s: Look,
) {
  const [bg, a, b, d] = s.colors ?? palettes[s.theme];
  const data = buffer.getChannelData(0);
  const right =
    buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : undefined;
  const vals = bands(
    data,
    buffer.sampleRate,
    t,
    s.amount / 100,
    s.detail,
    right,
  );
  const base = Math.min(w, h);
  const pulse = vals.slice(0, 10).reduce((a, v) => a + v, 0) / 10;
  const cx = w / 2,
    cy = h * (s.mode === "Orbit" ? 0.45 : 0.46);
  const grad = c.createRadialGradient(cx, cy, 0, cx, cy, base * 0.84);
  grad.addColorStop(0, a + (pulse > 0.4 ? "3d" : "31"));
  grad.addColorStop(0.42, b + "19");
  grad.addColorStop(1, bg);
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);
  if (s.particles) {
    for (let i = 0; i < 340; i++) {
      const y = (((2431.143 * i) % 1) + h - t * ((i % 7) + 1) * 0.004) % 1;
      const x = (0.92133 * i + 0.003 * Math.sin(i + t * 0.7)) % 1;
      const r = (0.5 + (i % 7) * 0.2) * base * 0.0009;
      c.fillStyle = i % 3 ? d + "64" : b + "b8";
      c.fillRect(x * w, y * h, r, r);
    }
  }
  const fill = c.createLinearGradient(0.12 * w, 0.15 * h, 0.88 * w, 0.6 * h);
  fill.addColorStop(0, d);
  fill.addColorStop(0.5, a);
  fill.addColorStop(1, b);
  c.strokeStyle = fill;
  c.fillStyle = fill;
  c.lineCap = "round";
  function sample(q: number) {
    const i = clamp(q) * (vals.length - 1),
      k = Math.floor(i);
    return vals[k] + ((vals[k + 1] ?? vals[k]) - vals[k]) * (i - k);
  }
  if (s.mode === "Orbit") {
    c.save();
    c.translate(cx, cy);
    const r = base * (0.197 + 0.027 * pulse);
    for (let layer = 0; layer < 14; layer++) {
      c.beginPath();
      c.lineWidth = base * (layer === 6 ? 0.0033 : 0.0013);
      c.globalAlpha = layer === 6 ? 1 : 0.33;
      for (let i = 0; i <= 480; i++) {
        const theta = (i / 480) * tau;
        const shift = layer * 0.165 + t * 0.93;
        const k = 1 - Math.abs(i / 240 - 1);
        const v = sample(k);
        const rr =
          r +
          base *
            (0.05 * Math.cos(3 * theta + shift) +
              0.018 * Math.sin(theta * 7 - shift) +
              0.0027 * layer +
              0.056 * v);
        c.lineTo(Math.cos(theta) * rr, Math.sin(theta) * rr);
      }
      c.closePath();
      c.stroke();
    }
    c.globalAlpha = 1;
    c.lineWidth = base * 0.00245;
    c.beginPath();
    for (let i = 0; i < vals.length * 2; i++) {
      const angle = (i / (vals.length * 2)) * tau - tau * 0.25;
      const magnitude = vals[i < vals.length ? i : vals.length * 2 - i - 1];
      const radial = r * 0.625;
      const outer = radial + base * (0.002 + 0.048 * magnitude);
      c.moveTo(Math.cos(angle) * radial, Math.sin(angle) * radial);
      c.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    }
    c.stroke();
    c.restore();
  } else if (s.mode === "Mirage") {
    for (let l = 0; l < 46; l++) {
      c.beginPath();
      for (let i = 0; i < 220; i++) {
        const p = i / 219;
        const wave = (0.068 + 0.139 * sample(p)) * Math.sin(p * Math.PI);
        c.lineTo(
          w * (0.05 + p * 0.9),
          cy +
            base *
              ((l - 23) * 0.006 +
                wave * Math.sin(8.5 * p + t * 2 + l * 0.085) +
                0.045 * Math.sin(16 * p - l * 0.105 - t)),
        );
      }
      c.globalAlpha = 0.22 + 0.64 * Math.sin((l / 46) * Math.PI);
      c.lineWidth = base * 0.0015;
      c.stroke();
    }
    c.globalAlpha = 1;
  } else if (s.mode === "Columns") {
    const step = (w * 0.82) / s.detail;
    for (let i = 0; i < s.detail; i++) {
      const size = base * (0.012 + 0.44 * vals[i]);
      c.beginPath();
      c.roundRect(
        w * 0.09 + step * i,
        cy - size / 2,
        step * 0.66,
        size,
        step * 0.33,
      );
      c.fill();
    }
  } else {
    const n = 16 * s.detail;
    c.lineWidth = 0.003 * base;
    c.shadowBlur = base * 0.024;
    c.shadowColor = a;
    for (const channel of right ? [data, right] : [data]) {
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const v = channel[Math.round(t * buffer.sampleRate) + i - n / 2] || 0;
        c.lineTo(
          w * (0.065 + (i / n) * 0.87),
          cy + clamp((v * s.amount) / 100, -1, 1) * base * 0.31,
        );
      }
      c.stroke();
    }
    c.shadowBlur = 0;
  }
  c.textAlign = "center";
  c.shadowColor = "#000a";
  c.shadowBlur = base * 0.008;
  c.fillStyle = "#fff";
  c.direction = textDirection(s.title);
  c.font = "bold " + base * 0.05 + 'px "Loadout Script", Arial, sans-serif';
  c.fillText(s.title, cx, h * 0.84, w * 0.85);
  c.fillStyle = a;
  c.direction = textDirection(s.artist);
  c.font = base * 0.02 + 'px "Loadout Script", monospace';
  // Tracking can break joining and combining marks in Arabic and Indic names.
  const joined = /[\p{Script=Arabic}\p{Script=Bengali}\p{Script=Devanagari}]/u;
  c.letterSpacing = joined.test(s.artist) ? "0px" : base * 0.009 + "px";
  c.fillText(s.artist.toUpperCase(), cx, h * 0.899, w * 0.74);
}
