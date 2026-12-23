// Words in time: reading and writing the usual files, timing, and what is being sung at a moment.

export type Line = {
  text: string;
  /** When the line starts, in seconds of the song. null while it has not been timed. */
  at: number | null;
  /** When it ends, if that is known. */
  end?: number;
  /** When each word starts, if that is known. As many as `unitsOf` gives. */
  words?: number[];
};
export type TimedLine = Line & { at: number };
export type Sheet = { lines: Line[]; title?: string; artist?: string };

const round = (seconds: number) => Math.max(0, Math.round(seconds * 1000) / 1000);
const spaceless = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/** The parts of a line that light up one after the other. Languages without spaces are cut by their words. */
export function unitsOf(text: string): string[] {
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length > 1 || !spaceless.test(text) || typeof Intl.Segmenter === "undefined") return parts;
  const units: string[] = [];
  for (const { segment, isWordLike } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
    // Punctuation stays with the word before it.
    if (isWordLike || !units.length) units.push(segment);
    else units[units.length - 1] += segment;
  }
  return units;
}

/** Whether the units of a line stand apart with a space. */
export const isSpaced = (text: string): boolean => /\s/.test(text.trim()) || !spaceless.test(text);

const clock = /(?:(\d{1,2}):)?(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,3}))?/;
function secondsOf(text: string): number | null {
  const match = clock.exec(text);
  if (!match) return null;
  const [, hours = "0", minutes, seconds, part = "0"] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(`0.${part}`);
}

/** Old .lrc files write "01:23:45" and mean hundredths. No song there is an hour long. */
const lrcSeconds = (text: string): number | null => secondsOf(text.replace(/^(\d{1,3}):(\d{1,2}):(\d{1,3})$/, "$1:$2.$3"));

/** Splits "<00:12.30>After <00:12.90>midnight" into the text and the moments of its words. */
function taggedWords(text: string): { text: string; words?: number[] } {
  const parts = text.split(/<([\d:.,]+)>/);
  if (parts.length < 3) return { text: text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim() };
  const words: number[] = [];
  let plain = "";
  let now: number | null = null;
  for (const [i, part] of parts.entries()) {
    if (i % 2) {
      now = lrcSeconds(part);
      continue;
    }
    const clean = part.replace(/<[^>]*>/g, "");
    // A tag in the middle of a word belongs to a syllable. The word keeps its first moment.
    const joins = plain !== "" && !/\s$/.test(plain) && !/^\s/.test(clean);
    const count = unitsOf(clean).length - (joins && clean.trim() ? 1 : 0);
    for (let k = 0; k < count; k += 1) words.push(now ?? Number.NaN);
    plain += clean;
  }
  const line = plain.replace(/\s+/g, " ").trim();
  const whole = words.length === unitsOf(line).length && words.every((time, i) => Number.isFinite(time) && (i === 0 || time >= words[i - 1]));
  return whole ? { text: line, words: words.map(round) } : { text: line };
}

function fromLrc(text: string): Sheet {
  const lines: TimedLine[] = [];
  const silences: number[] = [];
  let shift = 0;
  let title: string | undefined;
  let artist: string | undefined;
  for (const row of text.split("\n")) {
    const tag = /^\s*\[(ti|ar|offset):(.*)\]\s*$/i.exec(row);
    if (tag) {
      const value = tag[2].trim();
      if (tag[1].toLowerCase() === "ti") title = value || undefined;
      else if (tag[1].toLowerCase() === "ar") artist = value || undefined;
      // A positive offset means that the words come sooner.
      else shift = -(Number.parseInt(value, 10) || 0) / 1000;
      continue;
    }
    const times: number[] = [];
    let rest = row.trimStart();
    for (let match = /^\[([\d:.,]+)\]\s*/.exec(rest); match; match = /^\[([\d:.,]+)\]\s*/.exec(rest)) {
      const time = lrcSeconds(match[1]);
      if (time !== null) times.push(time);
      rest = rest.slice(match[0].length);
    }
    if (!times.length) continue;
    const { text: words, words: moments } = taggedWords(rest);
    for (const time of times) {
      if (!words) silences.push(time);
      // The word times belong to the first repeat only.
      else lines.push({ text: words, at: time, ...(moments && time === times[0] ? { words: moments } : {}) });
    }
  }
  lines.sort((a, b) => a.at - b.at);
  silences.sort((a, b) => a - b);
  return {
    title,
    artist,
    lines: lines.map((line, i) => {
      const next = lines[i + 1]?.at ?? Number.POSITIVE_INFINITY;
      const quiet = silences.find((time) => time > line.at && time <= next);
      return {
        ...line,
        at: round(line.at + shift),
        ...(quiet !== undefined ? { end: round(quiet + shift) } : {}),
        ...(line.words ? { words: line.words.map((time) => round(time + shift)) } : {}),
      };
    }),
  };
}

const signs: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', "#39": "'" };

/** "from --> to", as SubRip and WebVTT write it. */
const cue = /^\s*(\d{1,3}:[\d:.,]+)\s*-->\s*(\d{1,3}:[\d:.,]+)/;

/** SubRip and WebVTT: a line with two times, and below it the text up to an empty line or the next cue. */
function fromCaptions(text: string): Sheet {
  const cues: { from: number; to: number | null; rows: string[] }[] = [];
  /** Where the next row belongs. After an empty line that is nowhere: numbers, names and notes stand there. */
  let open: string[] | undefined;
  for (const row of text.split("\n")) {
    const times = cue.exec(row);
    if (times) {
      // Without an empty line in between, the number of this cue was taken for a line of the one before.
      if (open?.length && /^\s*\d+\s*$/.test(open[open.length - 1])) open.pop();
      open = [];
      const from = secondsOf(times[1]);
      if (from !== null) cues.push({ from, to: secondsOf(times[2]), rows: open });
    } else if (row.trim()) open?.push(row);
    else if (open?.length) open = undefined;
  }
  const lines = cues.flatMap(({ from, to, rows }): TimedLine[] => {
    const { text: words, words: moments } = taggedWords(rows.join(" ").replace(/\{\\[^}]*\}/g, "").replace(/<br\s*\/?>/gi, " "));
    const plain = words.replace(/&(amp|lt|gt|nbsp|quot|#39);/g, (_, sign: string) => signs[sign]).trim();
    return plain ? [{ text: plain, at: round(from), ...(to !== null && to > from ? { end: round(to) } : {}), ...(moments ? { words: moments } : {}) }] : [];
  });
  return { lines: lines.sort((a, b) => a.at - b.at) };
}

const fromPlain = (text: string): Sheet => ({
  lines: text
    .split("\n")
    .map((row) => row.replace(/\s+/g, " ").trim())
    // Lyric pages like to mark the parts of a song: "[Chorus]". Nobody sings that.
    .filter((row) => row && !/^\[[^\]]*\]$/.test(row))
    .map((row) => ({ text: row, at: null })),
});

/** No song has more words than this. It keeps a wrong file from filling the page. */
export const mostLines = 2000;
export const longestLine = 300;

/** Reads words from any of the usual files, or from plain text with one line for each line. */
export function readWords(text: string): Sheet {
  // Windows ends a line with two signs, old Macs did it with the other one alone.
  const clean = text.replace(/^\ufeff/, "").replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n");
  const sheet = /^\s*\[\d{1,3}:\d{1,2}/m.test(clean) ? fromLrc(clean) : new RegExp(cue, "m").test(clean) ? fromCaptions(clean) : fromPlain(clean);
  return { ...sheet, lines: sheet.lines.slice(0, mostLines).map((line) => (line.text.length > longestLine ? { text: line.text.slice(0, longestLine), at: line.at } : line)) };
}

/** The words alone, one row for each line. */
export const textOf = (lines: readonly Line[]): string => lines.map((line) => line.text).join("\n");

/** New text for the same song: lines that stay as they are keep their times. */
export function keepTimes(before: readonly Line[], after: readonly Line[]): Line[] {
  const left = [...before];
  return after.map((line) => {
    if (line.at !== null) return line;
    const same = left.findIndex((old) => old.text === line.text);
    return same < 0 ? line : left.splice(same, 1)[0];
  });
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0");
export function lrcTime(seconds: number): string {
  const hundredths = Math.round(seconds * 100);
  return `${pad(Math.floor(hundredths / 6000))}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`;
}
function srtTime(seconds: number): string {
  const thousandths = Math.round(seconds * 1000);
  return `${pad(Math.floor(thousandths / 3_600_000))}:${pad(Math.floor(thousandths / 60_000) % 60)}:${pad(Math.floor(thousandths / 1000) % 60)},${pad(thousandths % 1000, 3)}`;
}

export const timedOf = (lines: readonly Line[]): TimedLine[] => lines.filter((line): line is TimedLine => line.at !== null).sort((a, b) => a.at - b.at);

/** An .lrc file. Word times go in as "enhanced" tags, which players without them skip. */
export function lrcOf(lines: readonly Line[], { title, artist }: { title?: string; artist?: string } = {}): string {
  const out: string[] = [];
  if (title) out.push(`[ti:${title}]`);
  if (artist) out.push(`[ar:${artist}]`);
  const timed = timedOf(lines);
  for (const [i, line] of timed.entries()) {
    const units = unitsOf(line.text);
    const words = line.words?.length === units.length ? line.words : undefined;
    const joint = isSpaced(line.text) ? " " : "";
    out.push(`[${lrcTime(line.at)}]${words ? units.map((unit, k) => `<${lrcTime(words[k])}>${unit}`).join(joint) : line.text}`);
    const next = timed[i + 1]?.at ?? Number.POSITIVE_INFINITY;
    if (line.end !== undefined && line.end < next - 0.05) out.push(`[${lrcTime(line.end)}]`);
  }
  return `${out.join("\n")}\n`;
}

/** An .srt file, with times counted from the start of the clip. */
export function srtOf(lines: readonly Line[], from: number, to: number): string {
  return singingTimes(timedOf(lines))
    .filter((line) => line.end > from && line.at < to)
    .map((line, i) => `${i + 1}\n${srtTime(Math.max(line.at, from) - from)} --> ${srtTime(Math.min(line.end, to) - from)}\n${line.text}\n`)
    .join("\n");
}

export type SungLine = { text: string; units: string[]; spaced: boolean; at: number; end: number; words: number[] };

/** Fills in what the file did not say: where a line ends and when each of its words comes. */
export function singingTimes(timed: readonly TimedLine[]): SungLine[] {
  return timed.map((line, i) => {
    const units = unitsOf(line.text);
    const next = timed[i + 1]?.at ?? Number.POSITIVE_INFINITY;
    const letters = units.map((unit) => [...unit].length + 1.5);
    const whole = letters.reduce((sum, count) => sum + count, 0);
    // About how long it takes to sing it, when nothing else is known.
    const usual = Math.max(1.1, whole * 0.1);
    if (line.words?.length === units.length && units.length) {
      const last = line.words.at(-1) as number;
      return { text: line.text, units, spaced: isSpaced(line.text), at: line.at, end: Math.min(next, Math.max(line.end ?? last + 1, last + 0.2)), words: line.words };
    }
    const end = Math.min(next, line.end ?? line.at + usual * 1.35);
    const singing = Math.max(0.2, Math.min(end - line.at, usual));
    let before = 0;
    const words = letters.map((count) => {
      const at = line.at + (before / whole) * singing;
      before += count;
      return at;
    });
    return { text: line.text, units, spaced: isSpaced(line.text), at: line.at, end: Math.max(end, line.at + 0.2), words };
  });
}

/** The number of the last line that has started at `time`, or -1. */
export function lineAt(lines: readonly SungLine[], time: number): number {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle].at <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/** How much of word `k` has been sung at `time`, 0 to 1. */
export function sung(line: SungLine, k: number, time: number): number {
  const from = line.words[k];
  const to = line.words[k + 1] ?? line.end;
  return Math.max(0, Math.min(1, (time - from) / Math.max(0.08, Math.min(to - from, 1.6))));
}

/** One tap while the song plays: the next line, or the next word, starts now. */
export type Cursor = { line: number; word: number };
export function tap(lines: readonly Line[], { line, word }: Cursor, time: number, each: "line" | "word"): { lines: Line[]; cursor: Cursor } {
  const now = lines[line];
  if (!now) return { lines: [...lines], cursor: { line, word } };
  const at = round(time);
  const next = [...lines];
  if (each === "line") {
    next[line] = { text: now.text, at };
    return { lines: next, cursor: { line: line + 1, word: 0 } };
  }
  const units = unitsOf(now.text);
  const words = [...(word ? (now.words ?? []) : []).slice(0, word), at];
  next[line] = { text: now.text, at: words[0], words };
  const done = word + 1 >= units.length;
  return { lines: next, cursor: done ? { line: line + 1, word: 0 } : { line, word: word + 1 } };
}

/** When the tapping stops early, the lines behind it keep the times they had, as long as those still come later. */
export function keepLater(tapped: readonly Line[], before: readonly Line[]): Line[] {
  const last = Math.max(0, ...tapped.map((line) => line.words?.at(-1) ?? line.at ?? 0));
  return tapped.map((line, i) => {
    const old = before[i];
    return line.at === null && old?.text === line.text && old.at !== null && old.at > last ? old : line;
  });
}

/** Moves every time by the same amount. */
export const shifted = (lines: readonly Line[], seconds: number): Line[] =>
  lines.map((line) =>
    line.at === null ? line : { ...line, at: round(line.at + seconds), ...(line.end !== undefined ? { end: round(line.end + seconds) } : {}), ...(line.words ? { words: line.words.map((time) => round(time + seconds)) } : {}) },
  );

/** Gives one line a new start. Its words and its end move along. */
export function moveLine(line: Line, at: number): Line {
  const to = round(at);
  if (line.at === null) return { text: line.text, at: to };
  return shifted([line], to - line.at)[0];
}
