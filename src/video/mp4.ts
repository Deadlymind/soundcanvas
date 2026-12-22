// Writes an MP4 file (ISO/IEC 14496-12 and -14). The index goes in front of the
// pictures, so that a player on the web can start before the file is complete.
import { type AudioTrack, type Bytes, type Film, join, opusSkip, type Sample, textBytes, type VideoTrack } from "./samples";

const u8 = (...values: number[]): Bytes => Uint8Array.from(values);
const u16 = (...values: number[]): Bytes => {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  for (const [i, value] of values.entries()) view.setUint16(i * 2, value);
  return out;
};
const u32 = (...values: number[]): Bytes => list32(values);
function list32(values: ArrayLike<number>): Bytes {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i += 1) view.setUint32(i * 4, values[i] >>> 0);
  return out;
}

/** Names of boxes are four bytes in Latin-1, where © is a single one. */
const nameBytes = (name: string): Bytes => Uint8Array.from(name, (letter) => letter.charCodeAt(0));

function box(type: string, ...parts: Uint8Array[]): Bytes {
  const size = 8 + parts.reduce((sum, part) => sum + part.length, 0);
  return join([u32(size), nameBytes(type), ...parts]);
}
const full = (type: string, version: number, flags: number, ...parts: Uint8Array[]): Bytes => box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...parts);

const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
/** Everything in the header is counted in thousandths of a second. */
const movie = 1000;
const videoScale = 90_000;

type Placed = { track: 0 | 1; from: number; to: number };

/** Sound and pictures of the same half second lie next to each other. */
function interleave(video: readonly Sample[], audio: readonly Sample[]): Placed[] {
  const chunks: Placed[] = [];
  const at = [0, 0];
  const tracks = [video, audio];
  for (let until = 500_000; at[0] < video.length || at[1] < audio.length; until += 500_000) {
    for (const track of [0, 1] as const) {
      const from = at[track];
      while (at[track] < tracks[track].length && tracks[track][at[track]].time < until) at[track] += 1;
      if (at[track] > from) chunks.push({ track, from, to: at[track] });
    }
  }
  return chunks;
}

/** Counts runs of the same value: that is how the tables in the index are kept short. */
function runs(values: readonly number[]): number[] {
  const out: number[] = [];
  let count = 0;
  for (const [i, value] of values.entries()) {
    count += 1;
    if (values[i + 1] !== value) {
      out.push(count, value);
      count = 0;
    }
  }
  return out;
}

function tables(samples: readonly Sample[], scale: number, chunks: readonly Placed[], offsets: readonly number[], entry: Bytes, video: boolean): Bytes {
  const units = (time: number) => Math.round((time * scale) / 1e6);
  const shown = samples.map(({ time }) => units(time));
  const order = [...shown].sort((a, b) => a - b);
  const last = samples.at(-1);
  const lengths = order.map((time, i) => (i + 1 < order.length ? order[i + 1] - time : units(last?.duration ?? 0)));
  const late = shown.map((time, i) => time - order[i]);
  const perChunk: number[] = [];
  let before = -1;
  for (const [i, { from, to }] of chunks.entries()) {
    if (to - from !== before) perChunk.push(i + 1, to - from, 1);
    before = to - from;
  }
  const big = offsets.some((offset) => offset > 0xffffffff);
  const keys = samples.flatMap(({ key }, i) => (key ? [i + 1] : []));
  const timing = runs(lengths);
  const shift = runs(late);
  return box(
    "stbl",
    full("stsd", 0, 0, u32(1), entry),
    full("stts", 0, 0, u32(timing.length / 2), list32(timing)),
    // Pictures that are stored in another order than they are shown.
    ...(late.some(Boolean) ? [full("ctts", 1, 0, u32(shift.length / 2), list32(shift))] : []),
    ...(video && keys.length < samples.length ? [full("stss", 0, 0, u32(keys.length), list32(keys))] : []),
    full("stsc", 0, 0, u32(perChunk.length / 3), list32(perChunk)),
    full("stsz", 0, 0, u32(0, samples.length), list32(samples.map(({ data }) => data.length))),
    big ? full("co64", 0, 0, u32(offsets.length), list32(offsets.flatMap((offset) => [Math.floor(offset / 2 ** 32), offset % 2 ** 32]))) : full("stco", 0, 0, u32(offsets.length), list32(offsets)),
  );
}

function videoEntry({ codec, width, height, setup }: VideoTrack): Bytes {
  if (codec !== "avc" || !setup) throw new Error("An MP4 file takes H.264 pictures with their setup.");
  return box("avc1", new Uint8Array(6), u16(1), new Uint8Array(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box("avcC", setup));
}

/** A length in the style of MPEG-4 descriptors, always in four bytes. */
const descriptor = (tag: number, body: Uint8Array): Bytes => join([u8(tag, 0x80 | ((body.length >> 21) & 127), 0x80 | ((body.length >> 14) & 127), 0x80 | ((body.length >> 7) & 127), body.length & 127), body]);

function audioEntry({ codec, channels, rate, setup }: AudioTrack): Bytes {
  const head = join([new Uint8Array(6), u16(1), new Uint8Array(8), u16(channels, 16, 0, 0), u32(rate * 65_536)]);
  if (codec === "opus") {
    const view = new DataView(setup.buffer, setup.byteOffset, setup.byteLength);
    const tell = join([u8(0, setup[9]), u16(view.getUint16(10, true)), u32(view.getUint32(12, true)), u16(view.getUint16(16, true)), u8(0)]);
    return box("Opus", head, box("dOps", tell));
  }
  const decoder = descriptor(4, join([u8(0x40, 0x15, 0, 0, 0), u32(0, 0), descriptor(5, setup)]));
  return box("mp4a", head, full("esds", 0, 0, descriptor(3, join([u16(1), u8(0), decoder, descriptor(6, u8(2))]))));
}

type Track = { id: number; scale: number; length: number; skip: number; entry: Bytes; samples: readonly Sample[]; video?: { width: number; height: number } };

function trak({ id, scale, length, skip, entry, samples, video }: Track, chunks: readonly Placed[], offsets: readonly number[]): Bytes {
  const media = samples.length ? Math.max(...lastEnds(samples)) : 0;
  return box(
    "trak",
    full("tkhd", 0, 3, u32(0, 0, id, 0, Math.round(length * movie), 0, 0), u16(0, 0, video ? 0 : 0x100, 0), matrix, u32((video?.width ?? 0) * 65_536, (video?.height ?? 0) * 65_536)),
    // The edit list cuts off what the encoder put in front of the sound.
    box("edts", full("elst", 0, 0, u32(1, Math.round(length * movie), skip), u16(1, 0))),
    box(
      "mdia",
      full("mdhd", 0, 0, u32(0, 0, scale, Math.round((media * scale) / 1e6)), u16(0x55c4, 0)),
      full("hdlr", 0, 0, u32(0), textBytes(video ? "vide" : "soun"), u32(0, 0, 0), textBytes(video ? "Pictures\0" : "Sound\0")),
      box("minf", video ? full("vmhd", 0, 1, u16(0, 0, 0, 0)) : full("smhd", 0, 0, u16(0, 0)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))), tables(samples, scale, chunks, offsets, entry, Boolean(video))),
    ),
  );
}

/** Only the last few samples can be the ones that end last. */
const lastEnds = (samples: readonly Sample[]): number[] => samples.slice(-20).map(({ time, duration }) => time + duration);

/** The parts of the file, in order. They can go straight into a Blob without being copied together. */
export function mp4({ video, audio, seconds, title }: Film): Bytes[] {
  const placed = interleave(video.samples, audio.samples);
  const lists = [video.samples, audio.samples] as const;
  const tracks: Track[] = [
    { id: 1, scale: videoScale, length: seconds, skip: 0, entry: videoEntry(video), samples: video.samples, video },
    { id: 2, scale: audio.rate, length: seconds, skip: audio.codec === "opus" ? opusSkip(audio.setup) : 0, entry: audioEntry(audio), samples: audio.samples },
  ];
  const ftyp = box("ftyp", textBytes("isom"), u32(0x200), textBytes("isomiso2avc1mp41"));
  const sizes = placed.map(({ track, from, to }) => lists[track].slice(from, to).reduce((sum, { data }) => sum + data.length, 0));
  const body = sizes.reduce((sum, size) => sum + size, 0);
  const wide = body + 16 > 0xffffffff;

  const index = (start: number): Bytes => {
    const offsets: [number[], number[]] = [[], []];
    let at = start;
    for (const [i, { track }] of placed.entries()) {
      offsets[track].push(at);
      at += sizes[i];
    }
    return box(
      "moov",
      full("mvhd", 0, 0, u32(0, 0, movie, Math.round(seconds * movie), 0x10000), u16(0x100, 0), u32(0, 0), matrix, u32(0, 0, 0, 0, 0, 0), u32(3)),
      ...tracks.map((track, i) => trak(track, placed.filter((chunk) => chunk.track === i), offsets[i])),
      ...(title ? [named(title)] : []),
    );
  };
  // The index names places in the file, and its own size moves them. A second pass settles it.
  const head = ftyp.length + (wide ? 16 : 8);
  let moov = index(head);
  moov = index(head + moov.length);
  const mdat = wide ? join([u32(1), textBytes("mdat"), u32(Math.floor((body + 16) / 2 ** 32), (body + 16) % 2 ** 32)]) : join([u32(body + 8), textBytes("mdat")]);
  return [ftyp, moov, mdat, ...placed.flatMap(({ track, from, to }) => lists[track].slice(from, to).map(({ data }) => data))];
}

/** The title as phones and music apps read it. */
function named(title: string): Bytes {
  const data = box("data", u32(1, 0), textBytes(title));
  const hdlr = full("hdlr", 0, 0, u32(0), textBytes("mdir"), textBytes("appl"), u32(0, 0), u8(0));
  return box("udta", full("meta", 0, 0, hdlr, box("ilst", box("\u00a9nam", data))));
}
