/** 75.3 → "1:15" */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds + 0.0001));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** 75.34 → "1:15.3" */
export function fineClock(seconds: number): string {
  const tenths = Math.max(0, Math.floor(seconds * 10 + 0.0001));
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** 75.34 → "1:15.34", for fields: nothing is lost when it is read back. */
export function exactClock(seconds: number): string {
  const hundredths = Math.max(0, Math.round(seconds * 100));
  return `${Math.floor(hundredths / 6000)}:${String(Math.floor(hundredths / 100) % 60).padStart(2, "0")}.${String(hundredths % 100).padStart(2, "0")}`;
}

/** Reads "1:15.3", "75.3", "75,3" or "1:02:03". Returns undefined for anything else. */
export function readClock(text: string): number | undefined {
  const parts = text.trim().replace(",", ".").split(":");
  if (parts.length > 3 || !parts.every((part, i) => (i === parts.length - 1 ? /^(\d+\.?\d*|\.\d+)$/ : /^\d+$/).test(part))) return undefined;
  return parts.reduce((sum, part) => sum * 60 + Number(part), 0);
}
