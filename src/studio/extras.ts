// The smaller things to take home: one picture, the sound, and the words.
import { t } from "@/i18n";
import { fileName, save, toast } from "@/kit";
import { player } from "@/sound/player";
import { wavOf } from "@/sound/wav";
import { fadeAt } from "@/show/show";
import { lrcOf, srtOf, timedOf } from "@/show/words";
import { sizeOf } from "@/video/formats";
import type { Desk } from "./desk";

/** What the files are called: like the title, or like the app. */
export const nameFor = (desk: Pick<Desk, "title">, ending: string): string => fileName(desk.title, ending, "soundcanvas");

const oops = () => toast.error(t("The file could not be made."), { description: t("Try a smaller size, or close other tabs to free some memory.") });

/** The picture at this moment, as PNG. */
export async function savePicture(desk: Desk, lines = 1080): Promise<void> {
  const canvas = document.createElement("canvas");
  const { width, height } = sizeOf(desk.project.shape, lines);
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) {
    oops();
    return;
  }
  desk.paint(c, width, height, player.time);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  canvas.width = 0;
  if (blob) save(blob, nameFor(desk, "png"));
  else oops();
}

/** The sound of the clip, with its fades. */
export function saveSound(desk: Desk): void {
  const { song, clip } = desk;
  if (!song) return;
  try {
    save(
      wavOf(song.sound, clip.start, clip.end, (time) => fadeAt(time, clip)),
      nameFor(desk, "wav"),
    );
  } catch {
    oops();
  }
}

export function saveWords(desk: Desk, kind: "lrc" | "srt"): void {
  const { lines, clip, title, artist } = desk;
  const timed = timedOf(lines);
  const text = kind === "lrc" ? lrcOf(timed, { title, artist }) : srtOf(timed, clip.start, clip.end);
  if (!text.trim()) {
    toast.error(t("No line falls into this clip."), { description: t("Make the clip longer, or save the words as .lrc.") });
    return;
  }
  save(new Blob([text], { type: kind === "lrc" ? "text/plain" : "application/x-subrip" }), nameFor(desk, kind));
}
