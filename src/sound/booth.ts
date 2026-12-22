// The songs that are open, and what one page hands to the next.
import type { ShapeName } from "../video/formats";
import type { StyleName } from "../show/look";
import { locale } from "../i18n";
import type { Analysis } from "./analyse";
import { Ear, type Sound } from "./ear";
import { listen, sampleSong } from "./listen";
import { bufferOf, namesFrom, readSong } from "./song-file";
import { readTags } from "./tags";

export type Song = {
  id: string;
  /** The name of the file, or nothing for the song that comes with the app. */
  name: string;
  title: string;
  artist: string;
  sample: boolean;
  /** The words and the cover, where the file brings them along. */
  words?: string;
  cover?: Blob;
  file?: Blob;
  buffer: AudioBuffer;
  sound: Sound;
  analysis: Analysis;
  ear: Ear;
};

/** What the pictures need of a song. */
export type Heard = Pick<Song, "sample" | "title" | "artist" | "analysis" | "ear">;

export const sampleId = "after-midnight";
export const sampleTitle = "After midnight";
export const sampleArtist = "The Upstairs Neighbours";
type Report = (part: number) => void;

let ready: Promise<Song> | undefined;
let sampleNow: Song | undefined;

/** The song that comes with the app. Made once per visit, and everyone who waits hears how far it is. */
export function sample(report?: Report): Promise<Song> {
  if (sampleNow) return Promise.resolve(sampleNow);
  const made = sampleSong(report);
  ready ??= made.then(({ sound, analysis }) => {
    const buffer = bufferOf(sound);
    sampleNow = { id: sampleId, name: "", title: sampleTitle, artist: sampleArtist, sample: true, buffer, sound, analysis, ear: new Ear(sound, analysis.lift) };
    return sampleNow;
  });
  ready.catch(() => {
    ready = undefined;
  });
  return ready;
}
export const sampleIfReady = (): Song | undefined => sampleNow;

let count = 0;
/** Reads a file of the visitor and listens through it. `report` goes from 0 to 1. */
export async function songFrom(file: Blob & { name?: string }, name = file.name ?? "", report?: Report, id?: string): Promise<Song> {
  report?.(0.04);
  const { title, artist, words, cover } = await readTags(file, locale());
  const { sound, buffer } = await readSong(file);
  report?.(0.35);
  const analysis = await listen(sound, (part) => report?.(0.35 + part * 0.65));
  count += 1;
  const named = namesFrom(name);
  return { id: id ?? `song-${Date.now().toString(36)}-${count}`, name, title: title ?? named.title, artist: artist ?? named.artist, words, cover, sample: false, file, buffer, sound, analysis, ear: new Ear(sound, analysis.lift) };
}

/** What the first page gives to the editor. It lives as long as the visit, which is all that is needed. */
export type Handover = { song?: Song; style?: StyleName; shape?: ShapeName; time?: number; playing?: boolean };
let handed: Handover | undefined;
export function hand(over: Handover): void {
  handed = over;
}
export function takeOver(): Handover | undefined {
  const over = handed;
  handed = undefined;
  return over;
}
