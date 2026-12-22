import { describe, expect, it } from "vitest";
import { type Tags, readTags } from "./tags";

type Part = string | number[] | Uint8Array;
/** Puts bytes and Latin letters one after the other. */
const pack = (...parts: Part[]): Uint8Array<ArrayBuffer> => Uint8Array.from(parts.flatMap((part) => (typeof part === "string" ? [...part].map((letter) => letter.charCodeAt(0)) : [...part])));
const big = (value: number, length = 4) => Array.from({ length }, (_, i) => Math.floor(value / 256 ** (length - 1 - i)) % 256);
const little = (value: number) => big(value).reverse();
const sevens = (value: number) => [21, 14, 7, 0].map((shift) => (value >> shift) & 127);
const utf8 = (text: string) => new TextEncoder().encode(text);
const wide = (text: string) => pack([0xff, 0xfe], [...text].flatMap((letter) => [letter.charCodeAt(0) & 255, letter.charCodeAt(0) >> 8]));

const jpeg = pack([0xff, 0xd8, 0xff, 0xe0, 0xff, 0x00], "a photo of the band");
const png = pack([0x89], "PNG", [13, 10, 26, 10], "the front of the cover");
const sound = new Uint8Array(400).fill(0x55);
const about = async (...parts: Part[]): Promise<Tags & { type?: string; size?: number }> => {
  const { cover, ...tags } = await readTags(new Blob([pack(...parts)]));
  return { ...tags, ...(cover ? { type: cover.type, size: cover.size } : {}) };
};

const tag = (version: number, flags: number, ...content: Part[]) => {
  const body = pack(...content, new Uint8Array(20));
  return pack("ID3", [version, 0, flags], sevens(body.length), body);
};

describe("what a sound file says about itself", () => {
  it("reads the tags of an MP3 of version 2.3, with the right one of two covers", async () => {
    const frame = (name: string, ...content: Part[]) => pack(name, big(pack(...content).length), [0, 0], ...content);
    const found = await about(
      tag(
        3,
        0,
        frame("TENC", [0], "nobody"),
        frame("TIT2", [1], wide("Чайник")),
        frame("TPE1", [0], "The Spouts\0"),
        frame("APIC", [0], "image/jpeg\0", [8], "band\0", jpeg),
        frame("APIC", [1], "image/jpeg\0", [3], wide("ü"), [0, 0], png),
        frame("USLT", [1], "eng", [0xff, 0xfe, 0, 0], wide("First\r\nSecond")),
      ),
      sound,
    );
    expect(found).toEqual({ title: "Чайник", artist: "The Spouts", words: "First\nSecond", type: "image/png", size: png.length });
  });

  it("reads version 2.4 and 2.2, and sizes that were written wrongly", async () => {
    const long = "A".repeat(200);
    const frame = (name: string, size: (value: number) => number[], how: number, content: Uint8Array) => pack(name, size(content.length), [0, how], content);
    const hidden = pack([3], utf8("Tee ☕"));
    expect(await about(tag(4, 0, frame("TPE1", sevens, 0, pack([3], "One\0Two")), frame("TXXX", sevens, 0, pack([3], long)), frame("TIT2", sevens, 1, pack(big(hidden.length), hidden))))).toEqual({ title: "Tee ☕", artist: "One, Two" });
    expect(await about(tag(4, 0, frame("TXXX", big, 0, pack([3], long)), frame("TIT2", big, 0, pack([3], "Late"))))).toEqual({ title: "Late" });
    // The zero after 255 was only put in for old players.
    const cover = pack([0], "image/jpeg\0", [3, 0], jpeg);
    const stuffed = Uint8Array.from([...cover].flatMap((byte, i) => (byte === 255 && (cover[i + 1] === 0 || cover[i + 1] >= 224) ? [byte, 0] : [byte])));
    expect(await about(tag(4, 0, frame("APIC", sevens, 2, stuffed)))).toEqual({ type: "image/jpeg", size: jpeg.length });
    const short = (name: string, ...content: Part[]) => pack(name, big(pack(...content).length, 3), ...content);
    expect(await about(tag(2, 0, short("TT2", [0], "Old"), short("PIC", [0], "PNG", [3, 0], png)))).toEqual({ title: "Old", type: "image/png", size: png.length });
  });

  it("finds the very old tags at the end, and the ones inside a WAV", async () => {
    const field = (text: string) => text.padEnd(30, "\0");
    expect(await about(sound, "TAG", field("Rain on tin"), field("The Gutters"), new Uint8Array(65))).toEqual({ title: "Rain on tin", artist: "The Gutters" });
    const chunk = (name: string, ...content: Part[]) => pack(name, little(pack(...content).length), ...content, pack(...content).length % 2 ? [0] : []);
    const id3 = tag(3, 0, pack("TIT2", big(5), [0, 0], [0], "Roof"));
    expect(await about("RIFF", little(999), "WAVE", chunk("data", sound), chunk("LIST", "INFO", chunk("INAM", "Attic\0"), chunk("IART", "Pigeons\0")), chunk("id3 ", id3))).toEqual({ title: "Roof", artist: "Pigeons" });
  });

  it("reads FLAC and Ogg", async () => {
    const entries = (...list: string[]) => pack(little(4), "test", little(list.length), ...list.flatMap((entry) => [little(utf8(entry).length), utf8(entry)]));
    const cover = pack(big(3), big(9), "image/png", big(2), "hm", new Uint8Array(16), big(png.length), png);
    const block = (kind: number, content: Uint8Array) => pack([kind], big(content.length, 3), content);
    const text = entries("title=Über den Dächern", "ARTIST=A", "ARTIST=B", "LYRICS=plain", "SYNCEDLYRICS=[00:01.00]Oh");
    expect(await about("fLaC", block(0, new Uint8Array(34)), block(4, text), block(128 + 6, cover), sound)).toEqual({ title: "Über den Dächern", artist: "A, B", words: "[00:01.00]Oh", type: "image/png", size: png.length });

    // The comments of this one run over two pages.
    const picture = btoa(String.fromCharCode(...cover));
    const packet = pack("OpusTags", entries("TITLE=Steam", `METADATA_BLOCK_PICTURE=${picture}`, `LYRICS=${"la ".repeat(400)}`));
    const page = (...pieces: number[][]) => {
      const sizes = pieces.map((piece) => piece.length);
      return pack("OggS", new Uint8Array(22), [sizes.length], sizes, pieces.flat());
    };
    const pieces: number[][] = [];
    for (let at = 0; at <= packet.length; at += 255) pieces.push([...packet.subarray(at, at + 255)]);
    const found = await about(page([...pack("OpusHead", new Uint8Array(11))]), page(...pieces.slice(0, 2)), page(...pieces.slice(2)), sound);
    expect(found).toEqual({ title: "Steam", words: "la ".repeat(400).trim(), type: "image/png", size: png.length });
  });

  it("reads M4A, wherever the box with the names stands", async () => {
    const box = (name: string, ...content: Part[]) => pack(big(pack(...content).length + 8), name, ...content);
    const item = (name: string, kind: number, content: Part) => box(name, box("data", big(kind), big(0), content));
    const list = box("ilst", item("\u00a9nam", 1, utf8("Kettle – live")), item("\u00a9ART", 1, "The Spouts"), item("\u00a9lyr", 1, "One\rTwo"), item("covr", 13, jpeg));
    const movie = (...start: Part[]) => box("moov", box("mvhd", new Uint8Array(20)), box("udta", box("meta", ...start, box("hdlr", new Uint8Array(25)), list)));
    const whole = { title: "Kettle – live", artist: "The Spouts", words: "One\nTwo", type: "image/jpeg", size: jpeg.length };
    expect(await about(box("ftyp", "M4A "), box("mdat", sound), movie(big(0)))).toEqual(whole);
    expect(await about(box("ftyp", "qt  "), movie(), box("mdat", sound))).toEqual(whole);
  });

  it("stays calm when a file is cut off, empty or nonsense", async () => {
    const good = tag(3, 0, pack("TIT2", big(5), [0, 0], [0], "Roof"), pack("APIC", big(90_000), [0, 0], [0], "image/png\0", [3, 0], png));
    for (let size = 0; size < good.length; size += 7) expect(Object.keys(await about(good.subarray(0, size))).length).toBeLessThanOrEqual(3);
    for (const start of ["fLaC", "OggS", "RIFF", "ID3", "    ftyp"]) expect(await about(start, Uint8Array.from({ length: 300 }, (_, i) => (i * 73) % 256))).toEqual({});
    expect(await about("")).toEqual({});
  });
});
