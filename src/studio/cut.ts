// Which part of the song goes into the video.
import { player } from "@/sound/player";
import { strongest } from "@/sound/strongest";
import type { Desk } from "./desk";
import { clipAt, fitClip } from "./project";

/** Lets the clip start or end where the lamp stands. A song that plays is over there after its new end, so it goes back to the start. */
export function cutHere({ clip, seconds, set }: Desk, side: "start" | "end"): void {
  const next = clipAt(clip, side, player.time, seconds);
  set((now) => ({ ...now, clip: next }));
  if (side === "end" && player.playing) player.seek(next.start);
}

/** Takes the loudest part of this length, from its first moment. */
export function takeBest({ clip, seconds, song, set }: Desk, length: number): void {
  if (!song) return;
  const next = fitClip({ ...clip, ...strongest(song.analysis, length) }, seconds);
  set((now) => ({ ...now, clip: next }));
  player.seek(next.start);
}
