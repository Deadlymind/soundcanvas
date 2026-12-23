// Files with words are often older than UTF-8.
const usual: Record<string, string> = { zh: "gb18030", ja: "shift_jis", ko: "euc-kr", ru: "windows-1251", uk: "windows-1251", ar: "windows-1256", ur: "windows-1256", tr: "windows-1254", pl: "windows-1250", vi: "windows-1258" };

/** Decodes text: by its mark, as UTF-8, or else in the way that was usual for the language. */
export function decodeText(bytes: ArrayBuffer, language: string): string {
  const [a, b] = new Uint8Array(bytes.slice(0, 2));
  if (a === 0xff && b === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (a === 0xfe && b === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(usual[language] ?? "windows-1252").decode(bytes);
  }
}

/**
 * Decodes a whole file. Some are UTF-16 without the mark that says so: there every digit,
 * space and line end brings a zero, always on the same side. Other text files have none.
 */
export function decodeFile(bytes: ArrayBuffer, language: string): string {
  const zeros = [0, 0];
  for (const [i, byte] of new Uint8Array(bytes.slice(0, 20_000)).entries()) if (!byte) zeros[i % 2] += 1;
  const [high, low] = zeros;
  if (Math.max(high, low) > 3 * Math.min(high, low) + 1) return new TextDecoder(low > high ? "utf-16le" : "utf-16be").decode(bytes);
  return decodeText(bytes, language);
}
