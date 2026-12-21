// Keep the key and values until render so an open alert can change language.
export class MediaIssue extends Error {
  readonly values: Record<string, number>;
  constructor(key: string, values: Record<string, number> = {}) {
    super(key);
    this.values = values;
  }
}

export const downloadFailure = "Could not download the file. Try again.";

// A canvas keeps its fallback glyphs when the browser finishes loading a font.
// Redraw only the still-current preview, never an old frame over a recording.
export function paintPreview(paint: () => void) {
  paint();
  if (document.fonts?.status === "loading") {
    document.fonts.addEventListener("loadingdone", paint, { once: true });
    return () => document.fonts.removeEventListener("loadingdone", paint);
  }
}

export function message(
  cause: unknown,
  fallback = "The browser could not process that file.",
) {
  return cause instanceof MediaIssue ? cause : new MediaIssue(fallback);
}

export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw new MediaIssue(
      "The browser returned an empty file. Try another format.",
    );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
export function timecode(t: number) {
  const ticks = Math.round(t * 100);
  const minutes = Math.floor(ticks / 6000);
  const seconds = String(Math.floor(ticks / 100) % 60).padStart(2, "0");
  return minutes + ":" + seconds + "." + String(ticks % 100).padStart(2, "0");
}
