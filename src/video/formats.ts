// Which files this browser can make, and how good they get.

export type Format = {
  id: "mp4" | "webm" | "live";
  ending: "mp4" | "webm";
  mime: string;
  /** False when a player may stay silent, because the sound in the MP4 file is Opus. */
  everywhere: boolean;
  video?: VideoEncoderConfig;
  audio?: AudioEncoderConfig;
};
export type Size = { width: number; height: number; fps: number };

export const shapes = { wide: [16, 9], square: [1, 1], tall: [9, 16], portrait: [4, 5] } as const;
export type ShapeName = keyof typeof shapes;
export const shapeNames = Object.keys(shapes) as ShapeName[];

/** Width and height for a shape, where `lines` is the shorter side. Encoders want even numbers. */
export function sizeOf(shape: ShapeName, lines: number): { width: number; height: number } {
  const [x, y] = shapes[shape];
  const scale = lines / Math.min(x, y);
  return { width: Math.round((x * scale) / 2) * 2, height: Math.round((y * scale) / 2) * 2 };
}

/** Sharp lines on flat colour need fewer bits than film, but they show every mistake. */
export function bitrateFor({ width, height, fps }: Size): number {
  return Math.round(Math.max(2_500_000, Math.min(60_000_000, width * height * (fps > 40 ? 45 : 30) * 0.115)));
}

/** Bits a second for the sound. */
export const soundBits = 192_000;

/** What a video weighs at most, in bytes. Encoders may go a little over what they were asked for. */
export const weightOf = (size: Size, seconds: number): number => ((bitrateFor(size) + soundBits) * 1.1 * seconds) / 8;

/** The H.264 level that allows this many blocks a second. */
export function levelFor({ width, height, fps }: Size): string {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const rate = blocks * fps;
  const levels: [string, number, number][] = [
    ["1f", 3600, 108_000],
    ["20", 5120, 216_000],
    ["28", 8192, 245_760],
    ["2a", 8704, 522_240],
    ["32", 22_080, 589_824],
    ["33", 36_864, 983_040],
    ["34", 36_864, 2_073_600],
  ];
  return (levels.find(([, most, speed]) => blocks <= most && rate <= speed) ?? levels[levels.length - 1])[0];
}

const soundRate = 48_000;
export const aac: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: soundRate, numberOfChannels: 2, bitrate: soundBits };
export const opus: AudioEncoderConfig = { codec: "opus", sampleRate: soundRate, numberOfChannels: 2, bitrate: 160_000 };

async function firstVideo(codecs: readonly string[], size: Size): Promise<VideoEncoderConfig | undefined> {
  for (const codec of codecs) {
    const config: VideoEncoderConfig = {
      codec,
      width: size.width,
      height: size.height,
      framerate: size.fps,
      bitrate: bitrateFor(size),
      latencyMode: "quality",
      ...(codec.startsWith("avc") ? { avc: { format: "avc" as const } } : {}),
    };
    const answer = await VideoEncoder.isConfigSupported(config).catch(() => undefined);
    if (answer?.supported) return config;
  }
  return undefined;
}

const canSound = async (config: AudioEncoderConfig): Promise<boolean> => Boolean((await AudioEncoder.isConfigSupported(config).catch(() => undefined))?.supported);

/** The files this browser can write at this size, the most useful one first. */
export async function formatsFor(size: Size): Promise<Format[]> {
  const list: Format[] = [];
  if (typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined" && typeof VideoFrame !== "undefined") {
    const level = levelFor(size);
    const [h264, vp9, hasAac, hasOpus] = await Promise.all([
      firstVideo([`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.42e0${level}`], size),
      firstVideo(["vp09.00.51.08", "vp8"], size),
      canSound(aac),
      canSound(opus),
    ]);
    if (h264 && hasAac) list.push({ id: "mp4", ending: "mp4", mime: "video/mp4", everywhere: true, video: h264, audio: aac });
    if (vp9 && hasOpus) list.push({ id: "webm", ending: "webm", mime: "video/webm", everywhere: true, video: vp9, audio: opus });
    if (h264 && !hasAac && hasOpus) list.push({ id: "mp4", ending: "mp4", mime: "video/mp4", everywhere: false, video: h264, audio: opus });
  }
  if (!list.length && typeof MediaRecorder !== "undefined") {
    const mime = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    if (mime) list.push({ id: "live", ending: mime.startsWith("video/mp4") ? "mp4" : "webm", mime, everywhere: true });
  }
  return list;
}
