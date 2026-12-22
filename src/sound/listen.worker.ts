// Does the listening away from the page, so that nothing on it stands still.
import { analyse } from "./analyse";
import type { Order, Reply } from "./listen";
import { playSong } from "./song";
import { thinned } from "./thin";

const answer = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });

self.onmessage = ({ data }: MessageEvent<Order>) => {
  const { id } = data;
  try {
    if (data.kind === "song") {
      const sound = playSong((part) => answer({ id, part: part * 0.85 }));
      const analysis = analyse(thinned(sound), (part) => answer({ id, part: 0.85 + part * 0.15 }));
      answer({ id, sound, analysis }, [sound.left.buffer, ...(sound.right ? [sound.right.buffer] : [])]);
    } else {
      answer({ id, analysis: analyse(data.sound, (part) => answer({ id, part })) });
    }
  } catch (cause) {
    answer({ id, problem: String(cause) });
  }
};
