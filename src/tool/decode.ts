import { MediaIssue } from "./media";

export async function decode(file: File, limit: number) {
  if (file.size > 65 * 1024 * 1024)
    throw new MediaIssue("Choose a file no larger than 65 MB.");
  if (!file.size)
    throw new MediaIssue("The browser could not process that file.");
  if (typeof AudioContext === "undefined")
    throw new MediaIssue(
      "Audio previews require Web Audio. Try a modern browser.",
    );
  const ctx = new AudioContext({ sampleRate: 48000 });
  try {
    const data = await ctx
      .decodeAudioData(await file.arrayBuffer())
      .catch(() => {
        throw new MediaIssue("The browser could not process that file.");
      });
    if (
      !Number.isFinite(data.duration) ||
      data.duration > limit ||
      data.duration < 0.1
    )
      throw new MediaIssue(
        "Choose an audio file between {min} and {max} seconds long.",
        { min: 0.1, max: limit },
      );
    if (data.numberOfChannels > 2) {
      // Match the stereo mix heard through the recorder and avoid dropping surround channels.
      const mix = new OfflineAudioContext(2, data.length, data.sampleRate);
      const source = mix.createBufferSource();
      source.buffer = data;
      source.connect(mix.destination);
      source.start();
      return await mix.startRendering();
    }
    return data;
  } finally {
    await ctx.close();
  }
}
