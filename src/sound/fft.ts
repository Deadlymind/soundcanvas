// The fast Fourier transform, with its tables worked out once per size.

export type Fft = {
  size: number;
  /** Transforms in place. */
  run: (re: Float32Array, im: Float32Array) => void;
  /** Fades a slice in and out, so that cutting it from the sound adds no tones of its own. */
  shape: Float32Array;
};

const made = new Map<number, Fft>();

/** `size` has to be a power of two. */
export function fftOf(size: number): Fft {
  const known = made.get(size);
  if (known) return known;
  const half = size / 2;
  const bits = Math.log2(size);
  if (!Number.isInteger(bits)) throw new RangeError("The size of a transform is a power of two.");
  const cos = Float32Array.from({ length: half }, (_, k) => Math.cos((2 * Math.PI * k) / size));
  const sin = Float32Array.from({ length: half }, (_, k) => Math.sin((2 * Math.PI * k) / size));
  const shape = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  const order = new Uint32Array(size);
  for (let i = 1; i < size; i += 1) order[i] = (order[i >> 1] >> 1) | ((i & 1) << (bits - 1));

  const run = (re: Float32Array, im: Float32Array) => {
    for (let i = 0; i < size; i += 1) {
      const j = order[i];
      if (j <= i) continue;
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const b = im[i];
      im[i] = im[j];
      im[j] = b;
    }
    for (let step = 2; step <= size; step *= 2) {
      const reach = step / 2;
      const stride = size / step;
      for (let start = 0; start < size; start += step) {
        for (let k = 0, at = 0; k < reach; k += 1, at += stride) {
          const top = start + k;
          const low = top + reach;
          const x = re[low] * cos[at] + im[low] * sin[at];
          const y = im[low] * cos[at] - re[low] * sin[at];
          re[low] = re[top] - x;
          im[low] = im[top] - y;
          re[top] += x;
          im[top] += y;
        }
      }
    }
  };
  const fft = { size, run, shape };
  made.set(size, fft);
  return fft;
}

const scratch = new Map<number, [Float32Array, Float32Array]>();

/**
 * How strong every frequency is around one sample. A full-scale tone reads 1.
 * Both channels go through one transform, one in the real and one in the
 * imaginary part, and the stronger channel counts. So a sound that is only on
 * the right is seen, and channels in opposite phase do not cancel out.
 */
export function strengths(left: Float32Array, right: Float32Array | undefined, centre: number, size = 2048, out: Float32Array = new Float32Array(size / 2)): Float32Array {
  const { run, shape } = fftOf(size);
  let pair = scratch.get(size);
  if (!pair) {
    pair = [new Float32Array(size), new Float32Array(size)];
    scratch.set(size, pair);
  }
  const [re, im] = pair;
  const from = Math.round(centre) - size / 2;
  for (let i = 0; i < size; i += 1) {
    const at = from + i;
    const inside = at >= 0 && at < left.length;
    re[i] = inside ? left[at] * shape[i] : 0;
    im[i] = inside && right ? right[at] * shape[i] : 0;
  }
  run(re, im);
  // The window halves the level and half of it sits in the mirrored part.
  const scale = 4 / size;
  out[0] = (Math.max(Math.abs(re[0]), Math.abs(im[0])) * scale) / 2;
  for (let k = 1; k < size / 2; k += 1) {
    const m = size - k;
    const a = (re[k] + re[m]) ** 2 + (im[k] - im[m]) ** 2;
    const b = right ? (im[k] + im[m]) ** 2 + (re[m] - re[k]) ** 2 : 0;
    out[k] = (Math.sqrt(a > b ? a : b) * scale) / 2;
  }
  return out;
}
