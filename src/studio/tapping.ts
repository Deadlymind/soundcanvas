// Timing the words by ear: the song plays, and every tap says "now".
import { t } from "@/i18n";
import { toast } from "@/kit";
import { player } from "@/sound/player";
import { keepLater, type Line, tap } from "@/show/words";
import type { Desk, Tapping } from "./desk";

/** Begins with the first line without a time, or all over again when every line has one. */
export function startTapping(desk: Desk, each: Tapping["each"], from?: number): void {
  const { lines, clip, setTapping, setPanel } = desk;
  if (!lines.length) return;
  const open = lines.findIndex((line) => line.at === null);
  const line = from ?? Math.max(0, open);
  const before = lines[line - 1]?.at;
  setPanel("words");
  const begun = lines.map((one, i) => (i < line ? one : { text: one.text, at: null }));
  setTapping({ lines: begun, begun, cursor: { line, word: 0 }, each, loop: player.loop });
  player.setLoop(false);
  void player.play(before === null || before === undefined ? clip.start : Math.max(clip.start, before - 0.5));
}

export function tapNow(desk: Desk): void {
  const { tapping } = desk;
  if (!tapping) return;
  if (!player.playing) {
    void player.play();
    return;
  }
  const next = tap(tapping.lines, tapping.cursor, player.time, tapping.each);
  if (next.cursor.line >= next.lines.length) finish(desk, next.lines);
  else desk.setTapping({ ...tapping, ...next });
}

/** Takes the last line back and plays the moments before it again. */
export function tapBack(desk: Desk): void {
  const { tapping, clip } = desk;
  if (!tapping) return;
  const { cursor } = tapping;
  const line = cursor.word ? cursor.line : Math.max(0, cursor.line - 1);
  const old = tapping.lines[line]?.at;
  const before = tapping.lines[line - 1]?.at;
  desk.setTapping({ ...tapping, lines: tapping.lines.map((one, i): Line => (i < line ? one : { text: one.text, at: null })), cursor: { line, word: 0 } });
  const to = Math.max(clip.start, (old ?? player.time) - 3, (before ?? clip.start - 0.3) + 0.3);
  if (player.playing) player.seek(to);
  else void player.play(to);
}

export function finish(desk: Desk, tapped: readonly Line[] = desk.tapping?.lines ?? []): void {
  const { set, tapping, setTapping, clip } = desk;
  setTapping(null);
  player.setLoop(tapping?.loop ?? true);
  if (tapped.every((line) => line.at === null)) return;
  const lines = keepLater(tapped, desk.lines);
  const timed = lines.filter((line) => line.at !== null).length;
  set((now) => ({ ...now, lines }));
  toast.success(timed === lines.length ? t("Every line has its time") : t("{count} of {total} lines have a time", { count: timed, total: lines.length }), {
    id: "tapped",
    action: {
      label: t("Watch it"),
      onClick: () => {
        const first = lines.find((line) => line.at !== null)?.at ?? clip.start;
        void player.play(Math.max(clip.start, first - 1.5));
      },
    },
  });
}

/** Forgets the taps. The key lies beside "Finish here", so there is a way back. */
export function cancelTapping(desk: Desk): void {
  const { tapping } = desk;
  desk.setTapping(null);
  player.pause();
  player.setLoop(tapping?.loop ?? true);
  if (tapping && tapping.lines !== tapping.begun) toast(t("The times are as they were before"), { id: "tapped", action: { label: t("Undo"), onClick: () => finish(desk) } });
}
