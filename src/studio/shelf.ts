"use client";
// The looks a visitor has kept. They belong to the visitor, not to a project, so undo leaves them alone.
import { useEffect, useSyncExternalStore } from "react";
import { readKey, writeKey } from "@/kit";
import { type Look, lookFrom, type NamedLook, sameLook } from "@/show/look";
import { looksKey } from "./project";

let looks: readonly NamedLook[] = [];
const none: readonly NamedLook[] = [];
const listeners = new Set<() => void>();

function show(next: readonly NamedLook[]): void {
  looks = next;
  for (const listener of listeners) listener();
}

let reading: Promise<void> | undefined;
/** Brings the looks of earlier visits, once. */
export function fromShelf(): Promise<void> {
  reading ??= readKey<unknown>(looksKey)
    .then((stored) => {
      if (!Array.isArray(stored)) return;
      show([...stored.flatMap((entry: { name?: unknown; look?: unknown } | null) => (entry && typeof entry.name === "string" ? [{ name: entry.name, look: lookFrom(entry.look) }] : [])), ...looks]);
    })
    .catch(() => undefined);
  return reading;
}

/** Shows the change at once. It is only written after the old looks have been read, so none of them gets lost. */
function publish(next: readonly NamedLook[]): void {
  show(next);
  void fromShelf()
    .then(() => writeKey(looksKey, looks))
    // Where nothing can be stored, the looks last as long as the visit.
    .catch(() => undefined);
}

export function useShelf(): readonly NamedLook[] {
  useEffect(() => {
    void fromShelf();
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => looks,
    () => none,
  );
}

/** Keeps a look under a name. The same name replaces the old one. */
export function shelve(name: string, look: Look): void {
  const at = looks.findIndex((one) => one.name === name);
  publish(at < 0 ? [...looks, { name, look }] : looks.map((one, i) => (i === at ? { name, look } : one)));
}

/** Adds looks from a file, except those that are here already. Returns how many were new. */
export function shelveAll(more: readonly NamedLook[]): number {
  const fresh = more.filter((one) => !looks.some((other) => other.name === one.name && sameLook(other.look, one.look)));
  if (fresh.length) publish([...looks, ...fresh.map((one) => ({ ...one, name: free(one.name) }))]);
  return fresh.length;
}
const free = (name: string): string => {
  let out = name;
  for (let i = 2; looks.some((one) => one.name === out); i += 1) out = `${name} ${i}`;
  return out;
};

/** Takes a look away. Returns a function that puts it back where it was. */
export function unshelve(name: string): () => void {
  const at = looks.findIndex((one) => one.name === name);
  if (at < 0) return () => undefined;
  const gone = looks[at];
  publish(looks.filter((_, i) => i !== at));
  return () => publish([...looks.slice(0, at), gone, ...looks.slice(at)]);
}

/** After the saved work has been cleared, nothing is left on the shelf. */
export function clearShelf(): void {
  show([]);
}
