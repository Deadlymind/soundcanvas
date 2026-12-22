// The big files of this visit: songs and pictures. The project only names
// them, so an undo step costs nothing and can still bring an old song back.
import { type Song, songFrom } from "@/sound/booth";
import { Issue } from "@/sound/issue";
import { fileName, readKey } from "@/kit";
import { readPicture } from "@/show/backdrop";
import type { Picture } from "@/show/show";
import { pictureKey, songKey } from "./project";

export type StoredFile = { id: string; name: string; file: Blob };
type Report = (part: number) => void;

const songFiles = new Map<string, StoredFile>();
const pictureFiles = new Map<string, StoredFile>();
/** The last two songs, newest first. Unpacked, a long one takes a few hundred megabytes. */
const songs: Song[] = [];
const pictures = new Map<string, Picture>();

export function keepSong(song: Song): void {
  if (song.file) songFiles.set(song.id, { id: song.id, name: song.name, file: song.file });
  const at = songs.findIndex(({ id }) => id === song.id);
  if (at >= 0) songs.splice(at, 1);
  songs.unshift(song);
  songs.length = Math.min(songs.length, 2);
}
/** The cover that came with the song, as a file like any other picture. */
export function coverOf({ cover, title }: Song): File | undefined {
  return cover && new File([cover], fileName(title, cover.type === "image/jpeg" ? "jpg" : cover.type.slice(6), "cover"), { type: cover.type });
}
export const songInHand = (id: string): Song | undefined => songs.find((song) => song.id === id);
export const songFile = (id: string): StoredFile | undefined => songFiles.get(id);

/** A song this visit has seen, or the one that was kept with the draft. */
export async function bringSong(id: string, report: Report): Promise<Song> {
  const known = songInHand(id);
  if (known) return known;
  const entry = songFiles.get(id) ?? (await kept(songKey, id));
  if (!entry) throw new Issue("The song of this draft is no longer on this device.", {}, "Open it again to go on. The words and the look are still here.");
  const song = await songFrom(entry.file, entry.name, report, id);
  keepSong(song);
  return song;
}

export async function addPicture(file: Blob, name: string): Promise<{ id: string; name: string }> {
  const picture = await readPicture(file);
  const id = `picture-${Date.now().toString(36)}-${pictures.size}`;
  pictureFiles.set(id, { id, name, file });
  pictures.set(id, picture);
  return { id, name };
}
export const pictureInHand = (id: string): Picture | undefined => pictures.get(id);
export const pictureFile = (id: string): StoredFile | undefined => pictureFiles.get(id);

export async function bringPicture(id: string): Promise<Picture> {
  const known = pictures.get(id);
  if (known) return known;
  const entry = pictureFiles.get(id) ?? (await kept(pictureKey, id));
  if (!entry) throw new Issue("The background picture of this draft is no longer on this device.", {}, "Choose it again in Backdrop.");
  const picture = await readPicture(entry.file);
  pictureFiles.set(id, entry);
  pictures.set(id, picture);
  return picture;
}

async function kept(key: string, id: string): Promise<StoredFile | undefined> {
  const stored = await readKey<StoredFile>(key).catch(() => undefined);
  return stored?.id === id && stored.file instanceof Blob ? stored : undefined;
}
