// What the editor works on, apart from the big files: everything here can be undone.
import { asideOf } from "../kit/keep";
import { sampleId } from "../sound/booth";
import { songSeconds } from "../sound/score";
import { firstLook, type Look, lookFrom } from "../show/look";
import { type Line, longestLine, mostLines } from "../show/words";
import { type ShapeName, shapeNames } from "../video/formats";

export type Clip = { start: number; end: number; fadeIn: number; fadeOut: number };
export type Project = {
  /**
   * The files of the song and the picture are kept beside the project, under these ids.
   * How long the song is stands here as well, for the day its file is missing.
   */
  song: { id: string; name: string; seconds?: number };
  picture: { id: string; name: string } | null;
  /** Without an own title the one of the song is shown. An empty one is a choice, too. */
  title?: string;
  artist?: string;
  look: Look;
  /** null stands for the words that belong to the sample song. They follow the language of the page. */
  lines: Line[] | null;
  shape: ShapeName;
  clip: Clip;
  /** Half or double time, where the beat was found at the wrong pace. */
  pace: 0.5 | 1 | 2;
};

/** Where the work is kept in the storage of the browser. */
export const draftName = "soundcanvas";
export const songKey = "soundcanvas-song";
export const pictureKey = "soundcanvas-picture";
export const looksKey = "soundcanvas-looks";
/** Where a second tab has other work, the kit puts one of the two drafts aside. */
export const draftNames = [draftName, asideOf(draftName)] as const;
/** Everything that is kept. Together with the draft goes the one that was put aside. */
export const storedKeys = [draftName, songKey, pictureKey, looksKey] as const;
/** The last choices of the export window. They are small, so they lie in the local storage. */
export const exportKey = "soundcanvas-export";
export const draftVersion = 1;

export const firstProject: Project = {
  song: { id: sampleId, name: "" },
  picture: null,
  look: firstLook,
  lines: null,
  shape: "wide",
  clip: { start: 0, end: songSeconds, fadeIn: 0, fadeOut: 0 },
  pace: 1,
};

/** The shortest clip, in seconds. */
export const shortest = 0.5;
const tenth = (value: number) => Math.round(value * 100) / 100;

/** Puts start and end into the song and keeps them apart. `held` is the end that was moved. */
export function fitClip(clip: Clip, seconds: number, held: "start" | "end" = "end"): Clip {
  const whole = Math.max(0.05, seconds);
  // A song may be shorter than that. Then all of it is the clip.
  const least = Math.min(shortest, whole);
  let start = Math.max(0, Math.min(whole - least, clip.start));
  let end = Math.max(least, Math.min(whole, clip.end));
  if (end - start < least) {
    if (held === "start") start = end - least;
    else end = start + least;
  }
  const length = end - start;
  const fadeIn = Math.max(0, Math.min(clip.fadeIn, length));
  return { start: tenth(start), end: end >= whole ? whole : tenth(end), fadeIn: tenth(fadeIn), fadeOut: tenth(Math.max(0, Math.min(clip.fadeOut, length - fadeIn))) };
}

/** Lets the clip start or end at `time`. Beyond its other end, the whole clip moves there. */
export function clipAt(clip: Clip, side: "start" | "end", time: number, seconds: number): Clip {
  const length = clip.end - clip.start;
  if (side === "start") return fitClip({ ...clip, start: time, end: time > clip.end - shortest ? time + length : clip.end }, seconds, side);
  return fitClip({ ...clip, end: time, start: time < clip.start + shortest ? time - length : clip.start }, seconds, side);
}

const text = (value: unknown, most: number) => (typeof value === "string" ? value.slice(0, most) : undefined);
const seconds = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined);
const object = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

function linesFrom(value: unknown): Line[] | null {
  if (!Array.isArray(value)) return null;
  return value.slice(0, mostLines).flatMap((entry) => {
    const { text: words, at, end, words: moments } = object(entry);
    const line = text(words, longestLine);
    if (!line) return [];
    const times = Array.isArray(moments) && moments.every((time) => seconds(time) !== undefined) ? (moments as number[]) : undefined;
    return [{ text: line, at: seconds(at) ?? null, ...(seconds(end) !== undefined ? { end: seconds(end) } : {}), ...(times ? { words: times } : {}) }];
  });
}

const reference = (value: unknown) => {
  const { id, name } = object(value);
  return typeof id === "string" && id ? { id, name: text(name, 200) ?? "" } : null;
};

/** Reads a stored project. Whatever is missing or broken takes its first value. */
export function projectFrom(value: unknown): Project {
  const from = object(value);
  const clip = object(from.clip);
  const song = reference(from.song);
  const long = seconds(object(from.song).seconds);
  const title = text(from.title, 80);
  const artist = text(from.artist, 80);
  return {
    song: song ? { ...song, ...(long ? { seconds: long } : {}) } : firstProject.song,
    picture: reference(from.picture),
    ...(title !== undefined ? { title } : {}),
    ...(artist !== undefined ? { artist } : {}),
    look: lookFrom(from.look),
    lines: linesFrom(from.lines),
    shape: shapeNames.includes(from.shape as ShapeName) ? (from.shape as ShapeName) : firstProject.shape,
    clip: { start: seconds(clip.start) ?? 0, end: seconds(clip.end) ?? songSeconds, fadeIn: seconds(clip.fadeIn) ?? 0, fadeOut: seconds(clip.fadeOut) ?? 0 },
    pace: from.pace === 0.5 || from.pace === 2 ? from.pace : 1,
  };
}

/** More than any song has. Something longer was pasted by mistake, and would be written again with every key. */
const longestText = 200_000;
/** The draft also holds the words somebody is still writing. */
export const typedFrom = (value: unknown): string | null => text(object(value).typed, longestText) ?? null;
