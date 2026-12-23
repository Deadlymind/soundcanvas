// Reads a sound file of the visitor with the decoders the browser has.
import type { Sound } from "./ear";
import { Issue } from "./issue";

export const longest = 600;
const biggest = 200 * 1_000_000;
const rate = 48_000;
const tooLong = (seconds: number) =>
  new Issue("This file is {minutes} minutes long. SoundCanvas takes up to {limit}.", { minutes: Math.ceil(seconds / 60), limit: longest / 60 }, "Cut out the part you need first, for example with AudioPolish.");
const unreadable = () => new Issue("This browser cannot read that sound file.", {}, "Save it as MP3, M4A or WAV and open it again.");

/** Asks the browser how long a file is, without decoding it: an hour of sound would not fit into the memory. */
function lengthOfFile(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const address = URL.createObjectURL(file);
    const done = (seconds: number) => {
      clearTimeout(timer);
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(address);
      resolve(seconds);
    };
    // Some files do not tell. Then the decoder has to find out.
    const timer = setTimeout(() => done(Number.NaN), 4000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(Number.NaN);
    audio.src = address;
  });
}

export async function readSong(file: Blob): Promise<{ sound: Sound; buffer: AudioBuffer }> {
  if (!file.size) throw new Issue("This file is empty.");
  if (file.size > biggest) throw new Issue("This file is larger than {size} MB.", { size: biggest / 1_000_000 }, "Save it as MP3 or M4A, that makes it much smaller.");
  if (typeof OfflineAudioContext === "undefined") throw new Issue("This browser cannot work with sound.", {}, "Try a newer one.");
  const known = await lengthOfFile(file);
  if (Number.isFinite(known) && known > longest + 0.5) throw tooLong(known);
  const context = new OfflineAudioContext(2, 1, rate);
  let buffer = await context.decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw unreadable();
  });
  if (buffer.duration > longest + 0.5) throw tooLong(buffer.duration);
  if (buffer.duration < 0.1) throw new Issue("This file is too short to make a show of.");
  if (buffer.numberOfChannels > 2) {
    // Surround sound becomes the stereo mix a listener would hear.
    const mix = new OfflineAudioContext(2, buffer.length, buffer.sampleRate);
    const source = mix.createBufferSource();
    source.buffer = buffer;
    source.connect(mix.destination);
    source.start();
    buffer = await mix.startRendering();
  }
  return { buffer, sound: soundOf(buffer) };
}

/** The live memory of the buffer, so a long song is not kept twice. */
const soundOf = (buffer: AudioBuffer): Sound => ({
  rate: buffer.sampleRate,
  length: buffer.length,
  left: buffer.getChannelData(0),
  ...(buffer.numberOfChannels > 1 ? { right: buffer.getChannelData(1) } : {}),
});

export function bufferOf({ rate: sampleRate, length, left, right }: Sound): AudioBuffer {
  const buffer = new AudioBuffer({ length, sampleRate, numberOfChannels: right ? 2 : 1 });
  buffer.getChannelData(0).set(left);
  if (right) buffer.getChannelData(1).set(right);
  return buffer;
}

/** A title of at most 80 letters. A longer one ends after a whole word where it has words, and never with half a sign. */
export function short(title: string, most = 80): string {
  if (title.length <= most) return title;
  const end = title.lastIndexOf(" ", most);
  return title.slice(0, end > most / 2 ? end : most).replace(/[\ud800-\udbff]$|[\s\-–—,;:&([]+$/, "");
}

/** The title and the artist, as far as the name of a file gives them away: "01 - Artist - Title.mp3". */
export function namesFrom(fileName: string): { title: string; artist: string } {
  const plain = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^\s*\d{1,3}\s*[-.)]\s+/, "")
    .trim();
  const parts = plain.split(/\s+[-–]\s+/);
  return parts.length > 1 ? { artist: short(parts[0]), title: short(parts.slice(1).join(" - ")) } : { artist: "", title: short(plain) };
}
