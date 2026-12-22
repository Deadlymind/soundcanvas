"use client";
// What all parts of the first page share: the song, whether the lights are on, and which show runs.
import { useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { type Heard, type Song, sample, sampleIfReady, songFrom } from "@/sound/booth";
import { player } from "@/sound/player";
import { styleNames } from "@/show/look";
import { sampleNotes } from "@/show/notes";
import { goodMoment } from "@/show/scene";
import { tell } from "@/ui/tell";
import { repaint } from "@/ui/ticker";

export type Room = {
  song?: Song;
  /** How far the song is, 0 to 1, while someone waits for it. */
  busy: number | null;
  /** True once the lights are on. Before that there is only the sky over the town. */
  on: boolean;
  /** True once the song was played or somebody moved in it. */
  begun: boolean;
  show: number;
};

let room: Room = { busy: null, on: false, begun: false, show: 0 };
const start: Room = room;
const listeners = new Set<() => void>();

export function setRoom(change: Partial<Room>): void {
  room = { ...room, ...change };
  for (const listener of listeners) listener();
  repaint();
}
export const roomNow = (): Room => room;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useRoom = (): Room => useSyncExternalStore(subscribe, () => room, () => start);

/** What the pictures of this page are drawn from: the song, or its notes while it is being made. */
export const heardNow = (): Heard => room.song ?? sampleNotes();
/** The moment they show: where the song is, or a good one as long as nothing was played. */
export const momentNow = (): number => (room.begun ? player.time : goodMoment(heardNow()));

/** Jumps to a moment of the song, even before the song is there. */
export function goTo(at: number): void {
  player.seek(at);
  setRoom({ on: true, begun: true });
}

/** The file that is being read. The sample song keeps back until that is done. */
let opening: File | null = null;

/** Puts a song on the stage, stopped. */
export function seat(song: Song): void {
  const whole = { start: 0, end: song.analysis.seconds };
  if (room.song !== song || room.busy !== null) setRoom({ song, busy: null });
  player.load(song.buffer, whole, song.sample);
  // The editor may have left a shorter part behind.
  player.setRegion(whole);
  player.setLoop(true);
}

/** Gets the sample song ready in the background, so that the button answers at once. */
export function prepare(): void {
  if (room.song) {
    seat(room.song);
    return;
  }
  void sample((part) => {
    if (room.busy !== null && !opening) setRoom({ busy: part });
  })
    .then((song) => {
      if (!room.song && !opening) seat(song);
    })
    .catch(() => undefined);
}

/** Sound on, lights on. */
export async function lightsOn(at?: number): Promise<void> {
  // The loudspeaker has to be woken within the click, before anything else is waited for.
  player.unlock();
  if (opening) return;
  if (!room.song) {
    setRoom({ busy: 0 });
    try {
      const song = sampleIfReady() ?? (await sample());
      // An own song that was opened in the meantime goes first.
      if (opening || roomNow().song?.sample === false) return;
      if (!room.song) seat(song);
    } catch {
      setRoom({ busy: null });
      toast.error(t("The sample song could not be made on this device."), { description: t("Choose a song of your own instead.") });
      return;
    }
  }
  setRoom({ on: true, begun: true });
  await player.play(at);
}

export const toggle = (): void => {
  if (player.playing) player.pause();
  else void lightsOn(room.begun ? undefined : 0);
};

export async function openOwn(file: File): Promise<void> {
  player.unlock();
  player.pause();
  opening = file;
  setRoom({ busy: 0.02 });
  try {
    const song = await songFrom(file, file.name, (part) => {
      if (opening === file) setRoom({ busy: part });
    });
    // Of several files opened in a hurry the last one counts.
    if (opening !== file) return;
    opening = null;
    seat(song);
    setRoom({ on: true, begun: true });
    await player.play(0);
  } catch (cause) {
    if (opening !== file) return;
    opening = null;
    setRoom({ busy: null });
    tell(cause);
    if (!room.song) prepare();
  }
}

/** Moves on to the next or the last show, round and round. */
export const showAt = (index: number) => styleNames[((index % styleNames.length) + styleNames.length) % styleNames.length];
export const turnTo = (index: number): void => setRoom({ show: ((index % styleNames.length) + styleNames.length) % styleNames.length });
