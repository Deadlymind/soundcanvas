// The smaller things to take home: one picture, the sound, and the words.
import { t } from "@/i18n";
import { fileName, save, toast } from "@/kit";
import { player } from "@/sound/player";
import { wavOf } from "@/sound/wav";
import { fadeAt } from "@/show/show";
import { lrcOf, srtOf, timedOf } from "@/show/words";
import { sizeOf } from "@/video/formats";
import type { Desk } from "./desk";

/** A file to take home, or the reason why there is none. */
export type Takeaway = { blob: Blob; name: string } | { problem: string; advice: string };

/** What the files are called: like the title, or like the app. */
export const nameFor = (desk: Pick<Desk, "title">, ending: string): string => fileName(desk.title, ending, "soundcanvas");

const failed = (): Takeaway => ({ problem: t("The file could not be made."), advice: t("Try a smaller size, or close other tabs to free some memory.") });

/** Saves it, and says so at the edge of the page. */
export async function take(wanted: Takeaway | Promise<Takeaway>): Promise<void> {
  const it = await wanted;
  if ("problem" in it) toast.error(it.problem, { description: it.advice });
  else save(it.blob, it.name);
}

/** The picture at this moment, as PNG. */
export async function pictureFile(desk: Desk, lines = 1080): Promise<Takeaway> {
  const canvas = document.createElement("canvas");
  const { width, height } = sizeOf(desk.project.shape, lines);
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) return failed();
  desk.paint(c, width, height, player.time);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  canvas.width = 0;
  return blob ? { blob, name: nameFor(desk, "png") } : failed();
}

/** The sound of the clip, with its fades. */
export function soundFile(desk: Desk): Takeaway {
  const { song, clip } = desk;
  if (!song) return failed();
  try {
    return { blob: wavOf(song.sound, clip.start, clip.end, (time) => fadeAt(time, clip)), name: nameFor(desk, "wav") };
  } catch {
    return failed();
  }
}

export function wordsFile(desk: Desk, kind: "lrc" | "srt"): Takeaway {
  const { lines, clip, title, artist } = desk;
  const timed = timedOf(lines);
  const text = kind === "lrc" ? lrcOf(timed, { title, artist }) : srtOf(timed, clip.start, clip.end);
  if (!text.trim()) return { problem: t("No line falls into this clip."), advice: t("Make the clip longer, or save the words as .lrc.") };
  return { blob: new Blob([text], { type: kind === "lrc" ? "text/plain" : "application/x-subrip" }), name: nameFor(desk, kind) };
}
