// What a sound file says about itself: title, artist, words, and the picture of
// its cover. It reads the ID3 tags of MP3 and WAV, the boxes of M4A, and the
// comments of FLAC and Ogg. Whatever is broken in there is left out.
import { decodeText } from "../show/words-file";
import { short } from "./song-file";

export type Tags = { title?: string; artist?: string; words?: string; cover?: Blob };
type Bytes = Uint8Array<ArrayBuffer>;

/** More than this belongs to no title and no cover. */
const most = 32_000_000;

const read = async (file: Blob, from: number, to: number): Promise<Bytes> => new Uint8Array(await file.slice(Math.max(0, from), Math.min(to, file.size, from + most)).arrayBuffer());
const word = (data: Bytes, at: number, length = 4): string => String.fromCharCode(...data.subarray(at, at + length));
function number(data: Bytes, at: number, length = 4): number {
  let value = 0;
  for (let i = 0; i < length; i += 1) value = value * 256 + (data[at + i] ?? 0);
  return value;
}
const backwards = (data: Bytes, at: number): number => number(Uint8Array.from(data.subarray(at, at + 4)).reverse(), 0);
const line = (text = ""): string | undefined => short(text.replace(/\s+/g, " ").trim()) || undefined;
const rows = (text = ""): string | undefined => text.replace(/\r\n?/g, "\n").trim() || undefined;
/** What the first does not know, the second may. */
const both = (first: Tags, second: Tags): Tags => ({ title: first.title ?? second.title, artist: first.artist ?? second.artist, words: first.words ?? second.words, cover: first.cover ?? second.cover });

/** Pictures say in their first bytes what they are. The name beside them is often wrong. */
function picture(data: Bytes): Blob | undefined {
  const type = data[0] === 0xff && data[1] === 0xd8 ? "image/jpeg" : word(data, 1, 3) === "PNG" ? "image/png" : word(data, 0, 3) === "GIF" ? "image/gif" : word(data, 8) === "WEBP" ? "image/webp" : "";
  return type ? new Blob([data], { type }) : undefined;
}

// ID3: MP3 files, and a part of some WAV files.

/** Seven bits of every byte count, so that no size looks like the start of sound. */
const sevens = (data: Bytes, at: number): number => (data[at] & 127) * 2_097_152 + (data[at + 1] & 127) * 16_384 + (data[at + 2] & 127) * 128 + (data[at + 3] & 127);

/** Takes out the zeros that were put in for the same reason. */
function joined(data: Bytes): Bytes {
  const out = new Uint8Array(data.length);
  let size = 0;
  for (let i = 0; i < data.length; i += 1) {
    out[size] = data[i];
    size += 1;
    if (data[i] === 255 && data[i + 1] === 0) i += 1;
  }
  return out.slice(0, size);
}

/** Text in one of the four ways of ID3. What claims to be Latin is often something else. */
function textOf(kind: number, data: Bytes, language: string): string {
  if (kind === 1 && !(data[0] === 0xff && data[1] === 0xfe) && !(data[0] === 0xfe && data[1] === 0xff)) return new TextDecoder("utf-16le").decode(data);
  if (kind === 2) return new TextDecoder("utf-16be").decode(data);
  return decodeText(data.slice().buffer, language);
}

/** Where a text that ends with a zero is over, and the next thing begins. */
function after(data: Bytes, from: number, kind: number): number {
  const wide = kind === 1 || kind === 2;
  for (let i = from; i < data.length; i += wide ? 2 : 1) if (data[i] === 0 && (!wide || data[i + 1] === 0)) return i + (wide ? 2 : 1);
  return data.length;
}

const frames: Record<string, keyof Tags> = { TIT2: "title", TT2: "title", TPE1: "artist", TP1: "artist", USLT: "words", ULT: "words", APIC: "cover", PIC: "cover" };

function id3(data: Bytes, language: string): Tags {
  const version = data[3];
  if (word(data, 0, 3) !== "ID3" || version < 2 || version > 4) return {};
  const flags = data[5];
  let body = data.subarray(10, 10 + sevens(data, 6));
  if (flags & 128 && version < 4) body = joined(body);
  const letters = version === 2 ? 3 : 4;
  const head = version === 2 ? 6 : 10;
  const fits = (at: number) => at >= body.length || body[at] === 0 || /^[A-Z][A-Z0-9]+$/.test(word(body, at, letters));
  const tags: Tags = {};
  let front = false;
  let at = flags & 64 && version > 2 ? (version === 3 ? 4 + number(body, 0) : sevens(body, 0)) : 0;
  while (at + head < body.length && body[at] && fits(at)) {
    const kind = frames[word(body, at, letters)];
    let size = number(body, at + letters, version === 2 ? 3 : 4);
    // Some programs write version 4 with the sizes of version 3. A byte above 127 gives them away.
    if (version === 4 && body.subarray(at + 4, at + 8).every((byte) => byte < 128) && fits(at + head + sevens(body, at + 4))) size = sevens(body, at + 4);
    let content = body.subarray(at + head, at + head + size);
    const how = version === 2 ? 0 : body[at + 9];
    at += head + size;
    if (!kind || !content.length || how & (version === 4 ? 12 : 192)) continue;
    if (version === 4) {
      content = content.subarray((how & 64 ? 1 : 0) + (how & 1 ? 4 : 0));
      if (how & 2) content = joined(content);
    } else if (how & 32) content = content.subarray(1);
    const [coding] = content;
    if (kind === "title") tags.title ??= line(textOf(coding, content.subarray(1), language).split("\0")[0]);
    else if (kind === "artist") tags.artist ??= line(textOf(coding, content.subarray(1), language).split("\0").filter(Boolean).join(", "));
    else if (kind === "words") tags.words ??= rows(textOf(coding, content.subarray(after(content, 4, coding)), language).replace(/\0/g, ""));
    else {
      const about = version === 2 ? 4 : after(content, 1, 0);
      const cover = picture(content.subarray(after(content, about + 1, coding)));
      // Number 3 is the front of the cover. It goes before the photo of the band.
      if (cover && !front && (!tags.cover || content[about] === 3)) tags.cover = cover;
      front ||= Boolean(cover) && content[about] === 3;
    }
  }
  return tags;
}

/** The very old kind, at the end of the file. It cuts every text after thirty letters. */
async function oldId3(file: Blob, language: string): Promise<Tags> {
  const data = await read(file, file.size - 128, file.size);
  if (word(data, 0, 3) !== "TAG") return {};
  const text = (from: number) => line(textOf(0, data.subarray(from, from + 30), language).split("\0")[0]);
  return { title: text(3), artist: text(33) };
}

async function riff(file: Blob, language: string): Promise<Tags> {
  let tags: Tags = {};
  for (let at = 12, i = 0; at + 8 < file.size && i < 64; i += 1) {
    const head = await read(file, at, at + 8);
    const size = backwards(head, 4);
    const name = word(head, 0);
    if (/^id3 $/i.test(name)) tags = both(id3(await read(file, at + 8, at + 8 + size), language), tags);
    if (name === "LIST") {
      const list = await read(file, at + 8, at + 8 + Math.min(size, 100_000));
      if (word(list, 0) === "INFO") {
        for (let k = 4; k + 8 < list.length; k += 8 + backwards(list, k + 4) + (backwards(list, k + 4) & 1)) {
          const text = line(textOf(0, list.subarray(k + 8, k + 8 + backwards(list, k + 4)), language).split("\0")[0]);
          if (word(list, k) === "INAM") tags.title ??= text;
          if (word(list, k) === "IART") tags.artist ??= text;
        }
      }
    }
    at += 8 + size + (size & 1);
  }
  return tags;
}

// FLAC and Ogg write their comments in the same way.

function comments(data: Bytes, from: number): Tags {
  const tags: Tags = {};
  const artists: string[] = [];
  let at = from + 4 + backwards(data, from);
  const count = backwards(data, at);
  at += 4;
  for (let i = 0; i < count && at + 4 <= data.length; i += 1) {
    const size = backwards(data, at);
    if (at + 4 + size > data.length) break;
    const entry = new TextDecoder().decode(data.subarray(at + 4, at + 4 + size));
    at += 4 + size;
    const cut = entry.indexOf("=");
    const name = entry.slice(0, cut).toUpperCase();
    const value = entry.slice(cut + 1);
    if (name === "TITLE") tags.title ??= line(value);
    else if (name === "ARTIST") artists.push(value);
    else if (name === "SYNCEDLYRICS") tags.words = rows(value);
    else if (name === "LYRICS" || name === "UNSYNCEDLYRICS") tags.words ??= rows(value);
    else if (name === "METADATA_BLOCK_PICTURE") tags.cover ??= flacPicture(Uint8Array.from(atob(value), (letter) => letter.charCodeAt(0)));
  }
  tags.artist = line(artists.join(", "));
  return tags;
}

function flacPicture(data: Bytes): Blob | undefined {
  let at = 8 + number(data, 4);
  at += 4 + number(data, at) + 16;
  return picture(data.subarray(at + 4, at + 4 + number(data, at)));
}

async function flac(file: Blob, from: number): Promise<Tags> {
  let tags: Tags = {};
  let cover: Blob | undefined;
  for (let at = from + 4, last = false; !last && at + 4 < file.size; ) {
    const head = await read(file, at, at + 4);
    const size = number(head, 1, 3);
    last = head[0] > 127;
    const kind = head[0] & 127;
    if (kind === 4) tags = comments(await read(file, at + 4, at + 4 + size), 0);
    if (kind === 6) cover ??= flacPicture(await read(file, at + 4, at + 4 + size));
    at += 4 + size;
  }
  return both({ cover }, tags);
}

/** The comments are the second packet of the stream. It may run over many pages. */
async function ogg(file: Blob): Promise<Tags> {
  const data = await read(file, 0, 8_000_000);
  const parts: Bytes[] = [];
  for (let at = 0, packet = 0; packet < 2 && at + 27 < data.length && word(data, at) === "OggS"; ) {
    const count = data[at + 26];
    let from = at + 27 + count;
    for (let i = 0; i < count; i += 1) {
      const size = data[at + 27 + i];
      if (packet === 1) parts.push(data.subarray(from, from + size));
      from += size;
      if (size < 255) packet += 1;
    }
    at = from;
  }
  const whole = new Uint8Array(await new Blob(parts).arrayBuffer());
  return word(whole, 0, 8) === "OpusTags" ? comments(whole, 8) : word(whole, 1, 6) === "vorbis" ? comments(whole, 7) : {};
}

// M4A and MP4: boxes in boxes.

type Box = { name: string; from: number; to: number };
function boxes(data: Bytes, from: number, to: number): Box[] {
  const list: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    const size = number(data, at);
    if (size < 8) break;
    list.push({ name: word(data, at + 4), from: at + 8, to: Math.min(to, at + size) });
    at += size;
  }
  return list;
}

const items: Record<string, keyof Tags> = { "\u00a9nam": "title", "\u00a9ART": "artist", "\u00a9lyr": "words", covr: "cover" };

async function mp4(file: Blob): Promise<Tags> {
  const tags: Tags = {};
  // At the top the boxes are only counted. One of them is the whole sound.
  for (let at = 0, i = 0; at + 8 < file.size && i < 64; i += 1) {
    const head = await read(file, at, at + 16);
    const size = number(head, 0) === 1 ? number(head, 8, 8) : number(head, 0);
    if (size < 8) break;
    if (word(head, 4) === "moov" && size < most) {
      const data = await read(file, at, at + size);
      let place: Box | undefined = { name: "moov", from: 8, to: data.length };
      for (const name of ["udta", "meta", "ilst"]) {
        // "meta" has four more bytes at its start, except in files of QuickTime.
        const skip: number = place?.name === "meta" && word(data, place.from + 4) !== "hdlr" ? 4 : 0;
        place = place && boxes(data, place.from + skip, place.to).find((box) => box.name === name);
      }
      for (const item of place ? boxes(data, place.from, place.to) : []) {
        const box = boxes(data, item.from, item.to).find(({ name }) => name === "data");
        const kind = items[item.name];
        if (!box || !kind) continue;
        const content = data.subarray(box.from + 8, box.to);
        if (kind === "cover") tags.cover ??= picture(content);
        else tags[kind] ??= (kind === "words" ? rows : line)(new TextDecoder().decode(content));
      }
    }
    at += size;
  }
  return tags;
}

/** Never fails: a song without a word about itself is a song, too. */
export async function readTags(file: Blob, language = "en"): Promise<Tags> {
  try {
    const head = await read(file, 0, 16);
    const start = word(head, 0);
    if (start === "RIFF") return await riff(file, language);
    if (start === "OggS") return await ogg(file);
    if (word(head, 4) === "ftyp") return await mp4(file);
    const size = start.startsWith("ID3") ? 10 + sevens(head, 6) : 0;
    if (word(await read(file, size, size + 4), 0) === "fLaC") return await flac(file, size);
    const tags = size ? id3(await read(file, 0, size), language) : {};
    return tags.title ? tags : both(tags, await oldId3(file, language));
  } catch {
    return {};
  }
}
