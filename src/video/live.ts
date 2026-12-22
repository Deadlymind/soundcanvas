// The way out for browsers that cannot pack pictures themselves: the clip
// plays once while a recorder films the canvas. It takes as long as the clip.
import type { Job } from "./film";

export async function recordLive({ draw, level, sound, clip, size, format, signal, report }: Job): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new Error("This browser gives no canvas.");
  const seconds = clip.end - clip.start;
  const context = new AudioContext({ sampleRate: sound.rate });
  const from = Math.round(clip.start * sound.rate);
  const count = Math.round(seconds * sound.rate);
  const buffer = context.createBuffer(2, count, sound.rate);
  for (const [k, source] of [sound.left, sound.right ?? sound.left].entries()) {
    const channel = buffer.getChannelData(k);
    for (let i = 0; i < count; i += 1) channel[i] = (source[from + i] ?? 0) * level(clip.start + i / sound.rate);
  }
  const out = context.createMediaStreamDestination();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(out);
  const stream = new MediaStream([...canvas.captureStream(size.fps).getVideoTracks(), ...out.stream.getAudioTracks()]);
  const recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => {
    if (data.size) parts.push(data);
  };
  // In a hidden tab nothing is drawn, so the recording waits until it is looked at again.
  const wait = () => {
    if (recorder.state === "inactive") return;
    if (document.hidden) {
      recorder.pause();
      void context.suspend();
    } else {
      void context.resume().then(() => recorder.state === "paused" && recorder.resume());
    }
  };
  document.addEventListener("visibilitychange", wait);
  let frame = 0;
  try {
    draw(c, clip.start);
    await context.resume();
    await new Promise<void>((resolve, reject) => {
      recorder.onerror = () => reject(new Error("The recorder stopped."));
      recorder.onstop = () => resolve();
      const stop = () => {
        if (recorder.state !== "inactive") recorder.stop();
      };
      signal.addEventListener("abort", stop, { once: true });
      const start = context.currentTime + 0.05;
      const paint = () => {
        const time = Math.min(seconds, Math.max(0, context.currentTime - start));
        draw(c, clip.start + time);
        report(time / seconds);
        if (time >= seconds) stop();
        else if (!signal.aborted) frame = requestAnimationFrame(paint);
      };
      recorder.start(1000);
      source.start(start);
      paint();
    });
    signal.throwIfAborted();
  } finally {
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", wait);
    for (const track of stream.getTracks()) track.stop();
    await context.close();
    canvas.width = 0;
  }
  report(1);
  return new Blob(parts, { type: format.mime.split(";")[0] });
}
