// Makes the video picture by picture, as fast as the device can draw and pack
// them. No picture is ever dropped, because nothing plays while it works.
import type { Sound } from "../sound/ear";
import type { Format, Size } from "./formats";
import { mp4 } from "./mp4";
import { type Bytes, type Film, opusHead, type Sample } from "./samples";
import { webm } from "./webm";

export type Clip = { start: number; end: number; fadeIn: number; fadeOut: number };
export type Job = {
  /** Draws the picture for a moment of the song on a canvas of the wanted size. */
  draw: (c: CanvasRenderingContext2D, time: number) => void;
  level: (time: number) => number;
  sound: Sound;
  clip: Clip;
  size: Size;
  format: Format;
  title?: string;
  signal: AbortSignal;
  /** How much is done, 0 to 1. */
  report: (part: number) => void;
};

/** Lets the page breathe. Timers sleep in a hidden tab, messages do not. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

const copyOf = (chunk: EncodedVideoChunk | EncodedAudioChunk, fallback: number): Sample => {
  const data: Bytes = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  return { data, size: data.length, time: chunk.timestamp, duration: chunk.duration ?? fallback, key: chunk.type === "key" };
};
const bytesOf = (source: AllowSharedBufferSource): Bytes => {
  const view = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  return Uint8Array.from(view);
};

/** Waits while an encoder has more than enough to do. */
async function patience(encoder: VideoEncoder | AudioEncoder, most: number): Promise<void> {
  while (encoder.state === "configured" && encoder.encodeQueueSize > most) {
    await new Promise<void>((resolve) => {
      const go = () => {
        clearTimeout(timer);
        encoder.removeEventListener("dequeue", go);
        resolve();
      };
      const timer = setTimeout(go, 250);
      encoder.addEventListener("dequeue", go);
    });
  }
}

export async function makeFilm({ draw, level, sound, clip, size, format, title, signal, report }: Job): Promise<Blob> {
  if (!format.video || !format.audio) throw new Error("This format is recorded live.");
  const seconds = clip.end - clip.start;
  const frames = Math.max(1, Math.round(seconds * size.fps));
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new Error("This browser gives no canvas.");

  const pictures: Sample[] = [];
  const pieces: Sample[] = [];
  let videoSetup: Bytes | undefined;
  let audioSetup: Bytes | undefined;
  let failure: unknown;
  const fail = (cause: unknown) => {
    failure ??= cause;
  };
  const video = new VideoEncoder({
    output: (chunk, about) => {
      const picture = copyOf(chunk, 1e6 / size.fps);
      // Ten minutes would fill the memory of the page. A Blob can lie on the disk until the file is put together.
      pictures.push({ ...picture, data: new Blob([picture.data]) });
      if (about?.decoderConfig?.description) videoSetup ??= bytesOf(about.decoderConfig.description);
    },
    error: fail,
  });
  const audio = new AudioEncoder({
    output: (chunk, about) => {
      pieces.push(copyOf(chunk, 20_000));
      if (about?.decoderConfig?.description) audioSetup ??= bytesOf(about.decoderConfig.description);
    },
    error: fail,
  });
  const check = () => {
    if (failure) throw failure;
    signal.throwIfAborted();
  };
  try {
    video.configure(format.video);
    audio.configure(format.audio);

    // The sound first: it is quick, and a browser that cannot do it says so at once.
    const total = Math.round(seconds * sound.rate);
    const from = Math.round(clip.start * sound.rate);
    const step = sound.rate / 10;
    for (let at = 0; at < total; at += step) {
      check();
      const count = Math.min(step, total - at);
      const data = new Float32Array(count * 2);
      for (let i = 0; i < count; i += 1) {
        const gain = level(clip.start + (at + i) / sound.rate);
        const left = (sound.left[from + at + i] ?? 0) * gain;
        data[i] = left;
        data[count + i] = sound.right ? (sound.right[from + at + i] ?? 0) * gain : left;
      }
      const piece = new AudioData({ format: "f32-planar", sampleRate: sound.rate, numberOfChannels: 2, numberOfFrames: count, timestamp: Math.round((at * 1e6) / sound.rate), data });
      audio.encode(piece);
      piece.close();
      if (audio.encodeQueueSize > 40) await patience(audio, 20);
    }

    const every = Math.round(size.fps * 2);
    for (let i = 0; i < frames; i += 1) {
      check();
      draw(c, clip.start + i / size.fps);
      const picture = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / size.fps), duration: Math.round(1e6 / size.fps) });
      video.encode(picture, { keyFrame: i % every === 0 });
      picture.close();
      report((i + 1) / (frames + 1));
      await breathe();
      await patience(video, 6);
    }
    await Promise.all([video.flush(), audio.flush()]);
    check();
  } finally {
    for (const encoder of [video, audio]) if (encoder.state !== "closed") encoder.close();
    // Gives the memory back at once. Some phones allow only a few megabytes of canvas.
    canvas.width = 0;
    canvas.height = 0;
  }

  const film: Film = {
    seconds: frames / size.fps,
    title,
    video: { codec: format.video.codec.startsWith("avc") ? "avc" : format.video.codec === "vp8" ? "vp8" : "vp9", width: size.width, height: size.height, fps: size.fps, setup: videoSetup, samples: pictures },
    audio: { codec: format.audio.codec === "opus" ? "opus" : "aac", channels: 2, rate: sound.rate, setup: audioSetup ?? (format.audio.codec === "opus" ? opusHead(2, sound.rate) : lowComplexity(sound.rate)), samples: pieces },
  };
  const file = new Blob(format.ending === "mp4" ? mp4(film) : webm(film), { type: format.mime });
  // Without room for it the browser still hands out a file, which nobody can read. So it is opened once.
  await file.slice(0, 1).arrayBuffer();
  report(1);
  return file;
}

/** The setup of a stereo AAC stream, for encoders that do not give one. */
function lowComplexity(rate: number): Bytes {
  const rates = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000];
  const index = Math.max(0, rates.indexOf(rate));
  return Uint8Array.from([(2 << 3) | (index >> 1), ((index & 1) << 7) | (2 << 3)]);
}
