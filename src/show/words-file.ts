// Files with words are often older than UTF-8.
const usual: Record<string, string> = { zh: "gb18030", ja: "shift_jis", ko: "euc-kr", ru: "windows-1251", uk: "windows-1251", ar: "windows-1256", ur: "windows-1256", tr: "windows-1254", pl: "windows-1250", vi: "windows-1258" };

/** Decodes a text file: by its mark, as UTF-8, or else in the way that was usual for the language. */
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
