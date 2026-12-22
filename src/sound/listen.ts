// The page's side of the listening worker.
import type { Analysis } from "./analyse";
import type { Sound } from "./ear";
import { thinned } from "./thin";

export type Order = { kind: "song" } | { kind: "listen"; sound: Sound };
export type Reply = { part: number } | { problem: string } | { sound?: Sound; analysis: Analysis };
type Finding = { sound: Sound; analysis: Analysis };
type Report = (part: number) => void;

/** Every order gets a worker of its own, so an own song never waits for the sample. */
function ask(order: Order, report?: Report, transfer: Transferable[] = []): Promise<{ sound?: Sound; analysis: Analysis }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./listen.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ("part" in data) {
        report?.(data.part);
        return;
      }
      worker.terminate();
      if ("problem" in data) reject(new Error(data.problem));
      else resolve(data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("The worker stopped."));
    };
    worker.postMessage(order, transfer);
  });
}

let sample: Promise<Finding> | undefined;
const waiting = new Set<Report>();

/** The song that comes with the app. It is made once per visit, whoever asks first. */
export function sampleSong(report?: Report): Promise<Finding> {
  if (report) waiting.add(report);
  sample ??= (async () => {
    const tell: Report = (part) => {
      for (const listener of waiting) listener(part);
    };
    try {
      const { sound, analysis } = await ask({ kind: "song" }, tell);
      if (sound) return { sound, analysis };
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
  return sample;
}

/** Loudness, tones and beats of a whole song. */
export async function listen(sound: Sound, report?: Report): Promise<Analysis> {
  const copy = thinned(sound);
  try {
    const { analysis } = await ask({ kind: "listen", sound: copy }, report, [copy.left.buffer, ...(copy.right ? [copy.right.buffer] : [])]);
    return analysis;
  } catch {
    // Without workers the page has to do it itself.
  }
  const { analyse } = await import("./analyse");
  return analyse(thinned(sound), report);
}
