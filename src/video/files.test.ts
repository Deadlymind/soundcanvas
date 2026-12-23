import { describe, expect, it } from "vitest";
import { bitrateFor, levelFor, shapeNames, sizeOf } from "./formats";
import { mp4 } from "./mp4";
import { type Film, join, opusHead, type Parts, type Sample, textBytes } from "./samples";
import { webm, withLength } from "./webm";

const data = (size: number, value: number) => new Uint8Array(size).fill(value);
/** Two seconds of pictures at 30 a second, and sound in pieces of 20 milliseconds. */
const pictures = Array.from({ length: 60 }, (_, i) => ({ data: data(100 + i, 1), size: 100 + i, time: Math.round((i * 1e6) / 30), duration: 33_333, key: i % 30 === 0 })) satisfies Sample[];
const pieces = Array.from({ length: 100 }, (_, i) => ({ data: data(40, 2), size: 40, time: i * 20_000, duration: 20_000, key: true })) satisfies Sample[];
/** The whole file, when all of its parts lie in the memory. */
const whole = (parts: Parts) => join(parts as Uint8Array[]);
const film = (codec: "avc" | "vp9"): Film => ({
  seconds: 2,
  title: "Käse & Tee",
  video: { codec, width: 1920, height: 1080, fps: 30, setup: Uint8Array.of(1, 100, 0, 40, 255, 225, 0, 0), samples: pictures },
  audio: codec === "avc" ? { codec: "aac", channels: 2, rate: 48_000, setup: Uint8Array.of(0x11, 0x90), samples: pieces } : { codec: "opus", channels: 2, rate: 48_000, setup: opusHead(2, 48_000), samples: pieces },
});

type Box = { type: string; start: number; end: number; inside: Box[] };
const parents = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf", "udta"]);
function boxes(bytes: Uint8Array, from = 0, to = bytes.length): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const out: Box[] = [];
  let at = from;
  while (at < to) {
    const size = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    expect(size, type).toBeGreaterThanOrEqual(8);
    out.push({ type, start: at, end: at + size, inside: parents.has(type) ? boxes(bytes, at + 8, at + size) : [] });
    at += size;
  }
  expect(at).toBe(to);
  return out;
}
const find = (list: Box[], path: string): Box => {
  const [first, ...rest] = path.split("/");
  const [name, place = "0"] = first.split(":");
  const found = list.filter(({ type }) => type === name)[Number(place)];
  if (!found) throw new Error(`no ${path}`);
  return rest.length ? find(found.inside, rest.join("/")) : found;
};

describe("an MP4 file", () => {
  const bytes = whole(mp4(film("avc")));
  const view = new DataView(bytes.buffer);
  const all = boxes(bytes);

  it("has its index in front", () => {
    expect(all.map(({ type }) => type)).toEqual(["ftyp", "moov", "mdat"]);
  });

  it("points to the pictures and the sound where they are", () => {
    for (const [track, value, samples] of [[0, 1, pictures], [1, 2, pieces]] as const) {
      const table = find(all, `moov/trak:${track}/mdia/minf/stbl`);
      const sizes = find(table.inside, "stsz").start + 12;
      expect(view.getUint32(sizes + 4)).toBe(samples.length);
      expect(view.getUint32(sizes + 8)).toBe(samples[0].data.length);
      const places = find(table.inside, "stco").start + 12;
      const count = view.getUint32(places);
      expect(count).toBe(4);
      for (let i = 0; i < count; i += 1) {
        const at = view.getUint32(places + 4 + i * 4);
        expect(bytes[at]).toBe(value);
        // What lies before it is the header of the box, or belongs to the other track.
        if (i || track) expect(bytes[at - 1]).not.toBe(value);
      }
    }
  });

  it("knows its length, its size and its key pictures", () => {
    const head = find(all, "moov/mvhd").start;
    expect(view.getUint32(head + 20)).toBe(1000);
    expect(view.getUint32(head + 24)).toBe(2000);
    const track = find(all, "moov/trak/tkhd");
    expect(view.getUint32(track.end - 8) / 65_536).toBe(1920);
    expect(view.getUint32(track.end - 4) / 65_536).toBe(1080);
    const keys = find(all, "moov/trak/mdia/minf/stbl/stss").start + 12;
    expect([view.getUint32(keys), view.getUint32(keys + 4), view.getUint32(keys + 8)]).toEqual([2, 1, 31]);
    // Every picture lasts as long as the others: 3000 of 90000 parts of a second, give or take the rounding.
    const times = find(all, "moov/trak/mdia/minf/stbl/stts").start + 12;
    let sum = 0;
    for (let i = 0; i < view.getUint32(times); i += 1) sum += view.getUint32(times + 4 + i * 8) * view.getUint32(times + 8 + i * 8);
    expect(Math.abs(sum - 180_000)).toBeLessThan(10);
  });

  it("carries the title, whatever letters it has", () => {
    expect(new TextDecoder().decode(bytes)).toContain("Käse & Tee");
  });

  it("puts pictures in order that were stored in another one", () => {
    const mixed = film("avc");
    const [a, b, c, ...rest] = pictures;
    // The encoder gives a later picture first, because the ones between need it.
    mixed.video = { ...mixed.video, samples: [a, c, b, ...rest] };
    const table = find(boxes(whole(mp4(mixed))), "moov/trak/mdia/minf/stbl");
    expect(table.inside.map(({ type }) => type)).toContain("ctts");
  });

  it("is the same when its pictures lie in Blobs", async () => {
    for (const [codec, write, wanted] of [["avc", mp4, bytes], ["vp9", webm, whole(webm(film("vp9")))]] as const) {
      const away = film(codec);
      away.video = { ...away.video, samples: pictures.map((one) => ({ ...one, data: new Blob([one.data]) })) };
      expect(new Uint8Array(await new Blob(write(away)).arrayBuffer()), codec).toEqual(wanted);
    }
  });

  it("refuses what an MP4 file cannot hold", () => {
    expect(() => mp4(film("vp9"))).toThrow();
  });
});

type Element = { id: number; start: number; body: number; end: number };
function elements(bytes: Uint8Array, from: number, to: number): Element[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const out: Element[] = [];
  let at = from;
  while (at < to) {
    const wide = Math.clz32(bytes[at]) - 23;
    let id = 0;
    for (let i = 0; i < wide; i += 1) id = id * 256 + bytes[at + i];
    expect(bytes[at + wide]).toBe(1);
    const size = view.getUint32(at + wide + 4);
    out.push({ id, start: at, body: at + wide + 8, end: at + wide + 8 + size });
    at += wide + 8 + size;
  }
  expect(at).toBe(to);
  return out;
}

describe("a WebM file", () => {
  const bytes = whole(webm(film("vp9")));
  const view = new DataView(bytes.buffer);
  const [head, segment] = elements(bytes, 0, bytes.length);
  const parts = elements(bytes, segment.body, segment.end);
  const groups = parts.filter(({ id }) => id === 0x1f43b675);

  it("adds up", () => {
    expect(head.id).toBe(0x1a45dfa3);
    expect(parts.slice(0, 3).map(({ id }) => id)).toEqual([0x1549a966, 0x1654ae6b, 0x1c53bb6b]);
  });

  it("opens every group with a key picture", () => {
    expect(groups).toHaveLength(2);
    let blocks = 0;
    for (const { body, end } of groups) {
      const [stamp, ...list] = elements(bytes, body, end);
      expect(stamp.id).toBe(0xe7);
      expect(bytes[list[0].body]).toBe(0x81);
      expect(bytes[list[0].body + 3]).toBe(0x80);
      blocks += list.length;
    }
    expect(blocks).toBe(160);
  });

  it("has a list of places to jump to that is right", () => {
    const points = elements(bytes, parts[2].body, parts[2].end);
    expect(points).toHaveLength(2);
    for (const [i, point] of points.entries()) {
      const [time, where] = elements(bytes, point.body, point.end);
      expect(view.getUint32(time.end - 4)).toBe(i * 1000);
      const [, place] = elements(bytes, where.body, where.end);
      expect(segment.body + view.getUint32(place.end - 4)).toBe(groups[i].start);
    }
  });
});

describe("the file of a browser's own recorder", () => {
  // Recorders write short sizes, and leave the end open.
  const short = (id: number[], ...content: number[]) => [...id, 0x80 | content.length, ...content];
  const open = [1, 255, 255, 255, 255, 255, 255, 255];
  const start = [...short([0x1a, 0x45, 0xdf, 0xa3], ...short([0x42, 0x82], ...textBytes("webm"))), 0x18, 0x53, 0x80, 0x67, ...open];
  const unit = short([0x2a, 0xd7, 0xb1], 0x0f, 0x42, 0x40);
  const maker = short([0x4d, 0x80], ...textBytes("Chrome"));
  const rest = [...short([0x16, 0x54, 0xae, 0x6b], ...short([0xae], 1, 2, 3)), 0x1f, 0x43, 0xb6, 0x75, ...open, ...short([0xe7], 0)];
  const recorded = (...about: number[]) => Uint8Array.from([...start, ...short([0x15, 0x49, 0xa9, 0x66], ...about), ...rest]);

  it("gets the length that was missing, and keeps everything else", () => {
    // 2500 milliseconds, as a number of eight bytes.
    const length = [0x44, 0x89, 1, 0, 0, 0, 0, 0, 0, 8, 0x40, 0xa3, 0x88, 0, 0, 0, 0, 0];
    const about = [...unit, ...maker, ...length];
    const wanted = [...start, 0x15, 0x49, 0xa9, 0x66, 1, 0, 0, 0, 0, 0, 0, about.length, ...about, ...rest];
    expect([...withLength(recorded(...unit, ...maker), 2.5)]).toEqual(wanted);
    // Some write a zero in its place.
    expect([...withLength(recorded(...unit, ...short([0x44, 0x89], 0, 0, 0, 0), ...maker), 2.5)]).toEqual(wanted);
  });

  it("is left alone when it is something else", () => {
    for (const other of [new Uint8Array(0), data(40, 0), data(40, 255), whole(mp4(film("avc")))]) expect(withLength(other, 2)).toBe(other);
  });
});

describe("sizes", () => {
  it("are even, and as sharp as asked for", () => {
    for (const shape of shapeNames) {
      for (const lines of [720, 1080, 1440, 2160]) {
        const { width, height } = sizeOf(shape, lines);
        expect([width % 2, height % 2]).toEqual([0, 0]);
        expect(Math.min(width, height)).toBe(lines);
      }
    }
    expect(sizeOf("wide", 1080)).toEqual({ width: 1920, height: 1080 });
    expect(sizeOf("tall", 1080)).toEqual({ width: 1080, height: 1920 });
    expect(sizeOf("portrait", 1080)).toEqual({ width: 1080, height: 1350 });
  });
  it("ask for the H.264 level that allows them", () => {
    const level = (width: number, height: number, fps: number) => levelFor({ width, height, fps });
    expect([level(1280, 720, 30), level(1920, 1080, 30), level(1920, 1080, 60), level(3840, 2160, 30), level(3840, 2160, 60)]).toEqual(["1f", "28", "2a", "33", "34"]);
  });
  it("get more bits when there is more to see", () => {
    const small = bitrateFor({ width: 1280, height: 720, fps: 30 });
    const large = bitrateFor({ width: 1920, height: 1080, fps: 30 });
    expect(large).toBeGreaterThan(small);
    expect(bitrateFor({ width: 7680, height: 4320, fps: 60 })).toBeLessThanOrEqual(60_000_000);
  });
});
