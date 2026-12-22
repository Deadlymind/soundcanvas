"use client";
// The video that is being made. It lives outside the window that shows it, so
// the window can be closed and the work goes on.
import { useSyncExternalStore } from "react";
import type { Job } from "@/video/film";

export type Work =
  | { state: "idle" }
  | { state: "working"; name: string; part: number; /** Seconds left, once that can be told. */ left: number | null }
  | { state: "done"; file: File; address: string; seconds: number; width: number; height: number }
  | { state: "failed"; name: string };

const idle: Work = { state: "idle" };
let work: Work = idle;
let control: AbortController | undefined;
const listeners = new Set<() => void>();

function publish(next: Work): void {
  if (work.state === "done" && work !== next) URL.revokeObjectURL(work.address);
  work = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useWork = (): Work => useSyncExternalStore(subscribe, () => work, () => idle);

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/** Keeps the screen of a phone awake, where the browser can. */
async function stayAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock?.request("screen");
    return () => void lock?.release().catch(() => undefined);
  } catch {
    return () => undefined;
  }
}

/** Makes the video. Returns the file, or how it ended without one. */
export async function startWork(job: Omit<Job, "signal" | "report">, name: string): Promise<File | "stopped" | "failed"> {
  control?.abort();
  const mine = new AbortController();
  control = mine;
  const begun = performance.now();
  let told = 0;
  publish({ state: "working", name, part: 0, left: null });
  // Safari only lets a sound begin in the moment of a click, so this must not wait for anything.
  const speaker = job.format.id === "live" ? new AudioContext({ sampleRate: job.sound.rate }) : undefined;
  void speaker?.resume();
  const sleep = await stayAwake();
  window.addEventListener("beforeunload", warn);
  const report = (part: number) => {
    const now = performance.now();
    if (mine.signal.aborted || now - told < 120) return;
    told = now;
    const spent = (now - begun) / 1000;
    publish({ state: "working", name, part, left: part > 0.02 && spent > 1 ? (spent / part) * (1 - part) : null });
  };
  try {
    const all = { ...job, signal: mine.signal, report };
    const blob = speaker ? await (await import("@/video/live")).recordLive(all, speaker) : await (await import("@/video/film")).makeFilm(all);
    if (mine.signal.aborted) return "stopped";
    const file = new File([blob], name, { type: blob.type });
    publish({ state: "done", file, address: URL.createObjectURL(file), seconds: (performance.now() - begun) / 1000, width: job.size.width, height: job.size.height });
    return file;
  } catch {
    if (mine.signal.aborted) return "stopped";
    publish({ state: "failed", name });
    return "failed";
  } finally {
    // Another video may have been started in the meantime. It still needs the warning.
    if (control === mine) window.removeEventListener("beforeunload", warn);
    void speaker?.close();
    sleep();
  }
}

export function stopWork(): void {
  control?.abort();
  publish(idle);
}
/** Back to the settings, for another video. */
export const clearWork = (): void => publish(idle);

let seen: Work | undefined;
/** Notes that the visitor has seen how it ended. */
export const markSeen = (): void => {
  seen = work;
};
/** Opens the window with the settings again, unless there is news in it. */
export const freshen = (): void => {
  if (work === seen && (work.state === "done" || work.state === "failed")) publish(idle);
};
