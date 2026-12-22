"use client";
// What all parts of the first page share: the song, whether the lights are on, and which show runs.
import { useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { type Song, sample, sampleIfReady, songFrom } from "@/sound/booth";
import { player } from "@/sound/player";
import { styleNames } from "@/show/look";
import { tell } from "@/ui/tell";
import { repaint } from "@/ui/ticker";

export type Room = {
  song?: Song;
  /** How far the song is, 0 to 1, while someone waits for it. */
  busy: number | null;
  /** True once the lights have been on. Before that the town stands still. */
  on: boolean;
  show: number;
};

let room: Room = { busy: null, on: false, show: 0 };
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

/** Puts a song on the stage, stopped. */
export function seat(song: Song): void {
  const whole = { start: 0, end: song.analysis.seconds };
  if (room.song !== song || room.busy !== null) setRoom({ song, busy: null });
  player.load(song.buffer, whole);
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
    if (room.busy !== null) setRoom({ busy: part });
  })
    .then((song) => {
      // An own song may have been opened in the meantime.
      if (!room.song) seat(song);
    })
    .catch(() => undefined);
}

/** Sound on, lights on. */
export async function lightsOn(at?: number): Promise<void> {
  // The loudspeaker has to be woken within the click, before anything else is waited for.
  player.unlock();
  if (!room.song) {
    setRoom({ busy: 0 });
    try {
      const song = sampleIfReady() ?? (await sample());
      if (!room.song) seat(song);
    } catch {
      setRoom({ busy: null });
      toast.error(t("The sample song could not be made on this device."), { description: t("Choose a song of your own instead.") });
      return;
    }
  }
  setRoom({ on: true });
  await player.play(at);
}

export const toggle = (): void => {
  if (player.playing) player.pause();
  else void lightsOn();
};

export async function openOwn(file: File): Promise<void> {
  player.unlock();
  player.pause();
  setRoom({ busy: 0.02 });
  try {
    const song = await songFrom(file, file.name, (part) => setRoom({ busy: part }));
    seat(song);
    setRoom({ on: true });
    await player.play(0);
  } catch (cause) {
    setRoom({ busy: null });
    tell(cause);
  }
}

/** Moves on to the next or the last show, round and round. */
export const showAt = (index: number) => styleNames[((index % styleNames.length) + styleNames.length) % styleNames.length];
export const turnTo = (index: number): void => setRoom({ show: ((index % styleNames.length) + styleNames.length) % styleNames.length });
