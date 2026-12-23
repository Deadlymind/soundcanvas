// Writes a WebM file (EBML and Matroska, RFC 8794 and RFC 9559).
import { type Bytes, type Film, join, opusSkip, type Parts, type Sample, textBytes } from "./samples";

/** An element: its number, its length in eight bytes, its content. */
function element(id: number, ...parts: Uint8Array[]): Bytes {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  return join([idBytes(id), sizeBytes(size), ...parts]);
}

function idBytes(id: number): Bytes {
  const out: number[] = [];
  for (let rest = id; rest > 0; rest = Math.floor(rest / 256)) out.unshift(rest % 256);
  return Uint8Array.from(out);
}

function sizeBytes(size: number): Bytes {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x01000000 | Math.floor(size / 2 ** 32));
  view.setUint32(4, size >>> 0);
  return out;
}

const number = (value: number): Bytes => {
  const out: number[] = [];
  let rest = value;
  do {
    out.unshift(rest % 256);
    rest = Math.floor(rest / 256);
  } while (rest > 0);
  return Uint8Array.from(out);
};
/** Always eight bytes, so that a number can change without moving what follows. */
const number8 = (value: number): Bytes => {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(0, Math.floor(value / 2 ** 32));
  view.setUint32(4, value >>> 0);
  return out;
};
const real = (value: number): Bytes => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value);
  return out;
};

const milliseconds = (time: number) => Math.round(time / 1000);

/** What stands in front of a picture or a piece of sound. */
function blockHead(track: number, { size, key }: Sample, offset: number): Bytes {
  const head = new Uint8Array(4);
  const view = new DataView(head.buffer);
  view.setUint8(0, 0x80 | track);
  view.setInt16(1, offset);
  view.setUint8(3, key ? 0x80 : 0);
  return join([idBytes(0xa3), sizeBytes(4 + size), head]);
}

type Cluster = { time: number; parts: Parts; size: number; key: boolean };

/** One group for every key picture, with the sound that belongs to it. */
function clusters(video: readonly Sample[], audio: readonly Sample[]): Cluster[] {
  const all = [...video.map((sample) => ({ sample, track: 1 })), ...audio.map((sample) => ({ sample: { ...sample, key: true }, track: 2 }))];
  // At the same moment the picture comes first, so that it opens its group.
  all.sort((a, b) => a.sample.time - b.sample.time || a.track - b.track);
  const groups: Cluster[] = [];
  for (const { sample, track } of all) {
    const time = milliseconds(sample.time);
    const last = groups.at(-1);
    let group = last;
    // Places inside a group are counted in 16 bits.
    if (!last || (track === 1 && sample.key && last.parts.length > 1) || time - last.time > 30_000) {
      const stamp = element(0xe7, number8(time));
      group = { time, parts: [stamp], size: stamp.length, key: track === 1 && sample.key };
      groups.push(group);
    }
    if (!group) continue;
    const head = blockHead(track, sample, time - group.time);
    group.parts.push(head, sample.data);
    group.size += head.length + sample.size;
  }
  return groups;
}

/** The parts of the file, in order. They can go straight into a Blob without being copied together. */
export function webm({ video, audio, seconds, title }: Film): Parts {
  const head = element(0x1a45dfa3, element(0x4286, number(1)), element(0x42f7, number(1)), element(0x42f2, number(4)), element(0x42f3, number(8)), element(0x4282, textBytes("webm")), element(0x4287, number(4)), element(0x4285, number(2)));
  const info = element(0x1549a966, element(0x2ad7b1, number(1_000_000)), element(0x4489, real(seconds * 1000)), element(0x4d80, textBytes("SoundCanvas")), element(0x5741, textBytes("SoundCanvas")), ...(title ? [element(0x7ba9, textBytes(title))] : []));
  const skip = opusSkip(audio.setup);
  const tracks = element(
    0x1654ae6b,
    element(
      0xae,
      element(0xd7, number(1)),
      element(0x73c5, number(1)),
      element(0x83, number(1)),
      element(0x9c, number(0)),
      element(0x86, textBytes(video.codec === "vp8" ? "V_VP8" : "V_VP9")),
      element(0x23e383, number(Math.round(1e9 / video.fps))),
      element(0xe0, element(0xb0, number(video.width)), element(0xba, number(video.height))),
    ),
    element(
      0xae,
      element(0xd7, number(2)),
      element(0x73c5, number(2)),
      element(0x83, number(2)),
      element(0x9c, number(0)),
      element(0x86, textBytes("A_OPUS")),
      element(0x56aa, number(Math.round((skip * 1e9) / 48_000))),
      element(0x56bb, number(80_000_000)),
      element(0x63a2, audio.setup),
      element(0xe1, element(0xb5, real(audio.rate)), element(0x9f, number(audio.channels))),
    ),
  );
  const groups = clusters(video.samples, audio.samples);
  // The list of places to jump to has the same size whatever is written in it.
  const cues = (start: number): Bytes => {
    let at = start;
    const points: Bytes[] = [];
    for (const { time, size, key } of groups) {
      if (key) points.push(element(0xbb, element(0xb3, number8(time)), element(0xb7, element(0xf7, number(1)), element(0xf1, number8(at)))));
      at += 12 + size;
    }
    return element(0x1c53bb6b, ...points);
  };
  const before = info.length + tracks.length;
  const index = cues(before + cues(0).length);
  const body = before + index.length + groups.reduce((sum, { size }) => sum + 12 + size, 0);
  return [head, idBytes(0x18538067), sizeBytes(body), info, tracks, index, ...groups.flatMap(({ parts, size }) => [idBytes(0x1f43b675), sizeBytes(size), ...parts])];
}

type Found = { start: number; body: number; end: number };

/** Looks for an element between two places of a file. Its number and its size are as long as the zeros in front of them say. */
function find(file: Uint8Array, from: number, to: number, wanted: number): Found | undefined {
  for (let start = from; start < to; ) {
    const wide = Math.clz32(file[start]) - 23;
    const long = Math.clz32(file[start + wide]) - 23;
    const body = start + wide + long;
    let id = 0;
    for (let i = start; i < start + wide; i += 1) id = id * 256 + file[i];
    let size = file[start + wide] & (0xff >> long);
    for (let i = start + wide + 1; i < body; i += 1) size = size * 256 + file[i];
    if (id === wanted) return { start, body, end: body + size };
    start = body + size;
  }
  return undefined;
}

/**
 * The recorders of browsers do not say how long their video is. Players then show no
 * length and cannot jump to a place, so this writes it into the first part of the file.
 */
export function withLength(file: Bytes, seconds: number): Bytes {
  const segment = find(file, 0, file.length, 0x18538067);
  const info = segment && find(file, segment.body, file.length, 0x1549a966);
  if (!info) return file;
  const scale = find(file, info.body, info.end, 0x2ad7b1);
  const unit = scale ? file.subarray(scale.body, scale.end).reduce((sum, byte) => sum * 256 + byte, 0) : 1_000_000;
  const old = find(file, info.body, info.end, 0x4489) ?? { start: info.end, end: info.end };
  const about = element(0x1549a966, file.subarray(info.body, old.start), file.subarray(old.end, info.end), element(0x4489, real((seconds * 1e9) / unit)));
  return join([file.subarray(0, info.start), about, file.subarray(info.end)]);
}
