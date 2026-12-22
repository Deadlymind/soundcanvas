// The page's side of the listening worker.
import type { Analysis } from "./analyse";
import type { Sound } from "./ear";
import { thinned } from "./thin";

export type Order = { id: number } & ({ kind: "song" } | { kind: "listen"; sound: Sound });
export type Reply = { id: number; part?: number; sound?: Sound; analysis?: Analysis; problem?: string };
export type Heard = { sound: Sound; analysis: Analysis };
type Report = (part: number) => void;

let worker: Worker | undefined;
let count = 0;
const open = new Map<number, (reply: Reply) => void>();

function work(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./listen.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => open.get(data.id)?.(data);
    worker.onerror = () => {
      // Everyone who waits gets an answer, and the next order starts a new worker.
      for (const [id, give] of open) give({ id, problem: "The worker stopped." });
      worker = undefined;
    };
  }
  return worker;
}

function ask(order: { kind: "song" } | { kind: "listen"; sound: Sound }, report?: Report): Promise<Reply> {
  count += 1;
  const id = count;
  return new Promise((resolve, reject) => {
    open.set(id, (reply) => {
      if (reply.part !== undefined) {
        report?.(reply.part);
        return;
      }
      open.delete(id);
      if (reply.problem) reject(new Error(reply.problem));
      else resolve(reply);
    });
    const transfer = order.kind === "listen" ? [order.sound.left.buffer, ...(order.sound.right ? [order.sound.right.buffer] : [])] : [];
    work().postMessage({ id, ...order } satisfies Order, transfer);
  });
}

let sample: Promise<Heard> | undefined;
const waiting = new Set<Report>();

/** The song that comes with the app. It is made once per visit, whoever asks first. */
export function sampleSong(report?: Report): Promise<Heard> {
  if (report) waiting.add(report);
  sample ??= (async () => {
    const tell: Report = (part) => {
      for (const listener of waiting) listener(part);
    };
    try {
      const { sound, analysis } = await ask({ kind: "song" }, tell);
      if (sound && analysis) return { sound, analysis };
    } catch {
      // Without workers the page has to do it itself.
    }
    const [{ playSong }, { analyse }] = await Promise.all([import("./song"), import("./analyse")]);
    const sound = playSong(tell);
    return { sound, analysis: analyse(thinned(sound)) };
  })();
  sample.catch(() => {
    sample = undefined;
  });
  return sample.finally(() => report && waiting.delete(report));
}

/** Loudness, tones and beats of a whole song. */
export async function listen(sound: Sound, report?: Report): Promise<Analysis> {
  try {
    const { analysis } = await ask({ kind: "listen", sound: thinned(sound) }, report);
    if (analysis) return analysis;
  } catch {
    // Without workers the page has to do it itself.
  }
  const { analyse } = await import("./analyse");
  return analyse(thinned(sound), report);
}
