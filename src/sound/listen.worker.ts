// Does the listening away from the page, so that nothing on it stands still.
import { analyse } from "./analyse";
import type { Order, Reply } from "./listen";
import { playSong } from "./song";
import { thinned } from "./thin";

const answer = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });

self.onmessage = ({ data }: MessageEvent<Order>) => {
  try {
    if (data.kind === "listen") {
      answer({ analysis: analyse(data.sound, (part) => answer({ part })) });
      return;
    }
    const sound = playSong((part) => answer({ part: part * 0.85 }));
    const analysis = analyse(thinned(sound), (part) => answer({ part: 0.85 + part * 0.15 }));
    answer({ sound, analysis }, [sound.left.buffer, ...(sound.right ? [sound.right.buffer] : [])]);
  } catch (cause) {
    answer({ problem: String(cause) });
  }
};
