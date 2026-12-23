// The big files of this visit: songs and pictures. The project only names
// them, so an undo step costs nothing and can still bring an old song back.
import { type Song, songFrom } from "@/sound/booth";
import { Issue } from "@/sound/issue";
import { fileName, readKey, removeKey, writeKey } from "@/kit";
import { readPicture } from "@/show/backdrop";
import type { Picture } from "@/show/show";
import { draftNames, pictureKey, projectFrom, songKey } from "./project";

type StoredFile = { id: string; name: string; file: Blob };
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

/** The files kept beside the drafts, newest first. */
async function filesUnder(key: string): Promise<StoredFile[]> {
  const stored = await readKey<unknown>(key);
  return Array.isArray(stored) ? stored.filter((one: Partial<StoredFile> | null) => typeof one?.id === "string" && one.file instanceof Blob) : [];
}
const kept = async (key: string, id: string) => (await filesUnder(key).catch(() => [])).find((one) => one.id === id);

/** What did not fit on this device. Nobody tries that again with every change. */
const tooLarge = new Set<string>();

/** One after the other, also among several tabs. Where a browser has no locks, the tabs have to do without. */
let last: Promise<unknown> = Promise.resolve();
function inTurn(act: () => Promise<void>): Promise<unknown> {
  if ("locks" in navigator) return navigator.locks.request("soundcanvas-files", act);
  last = last.then(act, act);
  return last;
}

/**
 * Keeps the files that are used here beside the drafts, and throws away those that no draft
 * names any more: another tab may have a draft of its own. Says whether the song had room.
 */
export async function keepFiles(song: string, picture: string): Promise<boolean> {
  // Each of them reads the lists before it writes them.
  await inTurn(async () => {
    const drafts = await Promise.all(draftNames.map((name) => readKey<{ value: unknown }>(name)));
    const projects = drafts.flatMap((draft) => (draft ? [projectFrom(draft.value)] : []));
    const named = new Set([song, picture, ...projects.flatMap((project) => [project.song.id, project.picture?.id])]);
    for (const [key, file] of [[songKey, songFiles.get(song)], [pictureKey, pictureFiles.get(picture)]] as const) {
      const before = await filesUnder(key);
      const after = before.filter(({ id }) => named.has(id));
      // A song that was missing keeps its place, also with another file.
      const same = file && after.find(({ id }) => id === file.id);
      const fresh = file && !tooLarge.has(file.id) && !(same?.name === file.name && same.file.size === file.file.size) ? file : undefined;
      if (!fresh && after.length === before.length) continue;
      if (!fresh) await (after.length ? writeKey(key, after) : removeKey(key));
      // Where there is no room for more than one, the newest counts.
      else await writeKey(key, [fresh, ...after.filter((one) => one !== same)]).catch(() => writeKey(key, [fresh]).catch(() => tooLarge.add(fresh.id)));
    }
  });
  return !tooLarge.has(song);
}
