export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw Error("The browser returned an empty file. Try another format.");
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
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "The browser could not process that file.";
