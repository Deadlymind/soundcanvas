// Puts a song, a look and the words together into something that can be drawn.
import { t } from "../i18n";
import { pace } from "../sound/analyse";
import type { Beats } from "../sound/beat";
import type { Heard } from "../sound/booth";
import { Ear } from "../sound/ear";
import type { Look } from "./look";
import type { Scene } from "./show";
import type { SungLine } from "./words";

const quiet = new Ear({ rate: 48_000, length: 0, left: new Float32Array(0) });
const noBeats: Beats = { tempo: 0, times: new Float32Array(0), force: new Float32Array(0) };

export type Staging = Partial<Pick<Scene, "clip" | "title" | "artist" | "lines" | "beats" | "picture" | "middle" | "bare" | "quiet" | "glow">> & { fonts: Scene["fonts"] };

/** Without a song the show stands still, but it is there. */
export function sceneOf(song: Heard | undefined, look: Look, staging: Staging): Scene {
  return {
    ear: song?.ear ?? quiet,
    analysis: song?.analysis,
    beats: song?.analysis.beats ?? noBeats,
    clip: { start: 0, end: song?.analysis.seconds ?? 48 },
    title: song ? titleOf(song) : "",
    artist: song ? artistOf(song) : "",
    lines: [] as SungLine[],
    look,
    ...staging,
  };
}

export const titleOf = (song: Heard): string => (song.sample ? t("After midnight") : song.title);
export const artistOf = (song: Heard): string => (song.sample ? t("The Upstairs Neighbours") : song.artist);

/** The good moment of the sample song, known ahead. */
export const sampleMoment = 26.1;

/** A moment worth a picture: just after a hard beat in the loudest part. */
export function goodMoment({ sample, analysis: { loud, beats, seconds } }: Pick<Heard, "sample" | "analysis">): number {
  if (sample) return sampleMoment;
  const reach = pace;
  let sum = 0;
  let best = 0;
  let top = 0;
  for (let i = 0; i < loud.length; i += 1) {
    sum += loud[i] - (loud[i - reach] ?? 0);
    if (sum > best + 0.5) {
      best = sum;
      top = i;
    }
  }
  const time = Math.max(0, top / pace - 0.5);
  const beat = beats.times.find((at, i) => at >= time && beats.force[i] > 0.6);
  return Math.min(seconds, (beat ?? time) + 0.1);
}
