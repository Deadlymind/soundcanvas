// What the encoders hand over, and what the two file writers take.
export type Bytes = Uint8Array<ArrayBuffer>;

/** One encoded picture, or one short piece of encoded sound. Times in microseconds. A Blob need not lie in the memory of the page. */
export type Sample = { data: Bytes | Blob; size: number; time: number; duration: number; key: boolean };
/** What a file is made of, in order. */
export type Parts = (Bytes | Blob)[];

export type VideoTrack = {
  codec: "avc" | "vp9" | "vp8";
  width: number;
  height: number;
  fps: number;
  /** The decoder's setup: an avcC box for H.264. */
  setup?: Bytes;
  samples: Sample[];
};

export type AudioTrack = {
  codec: "aac" | "opus";
  channels: number;
  rate: number;
  /** AudioSpecificConfig for AAC, an OpusHead for Opus. */
  setup: Bytes;
  samples: Sample[];
};

export type Film = { video: VideoTrack; audio: AudioTrack; seconds: number; title?: string };

export function join(parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export const textBytes = (text: string): Bytes => new TextEncoder().encode(text) as Bytes;

/** The setup of an Opus stream, for encoders that do not give one. */
export function opusHead(channels: number, rate: number, skip = 312): Bytes {
  const head = new Uint8Array(19);
  head.set(textBytes("OpusHead"));
  const view = new DataView(head.buffer);
  view.setUint8(8, 1);
  view.setUint8(9, channels);
  view.setUint16(10, skip, true);
  view.setUint32(12, rate, true);
  return head;
}

/** Samples an Opus decoder throws away at the start, as written in its head. */
export const opusSkip = (head: Uint8Array): number => (head.length >= 12 ? head[10] | (head[11] << 8) : 0);
