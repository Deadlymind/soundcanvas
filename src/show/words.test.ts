import { describe, expect, it } from "vitest";
import { isSpaced, keepLater, keepTimes, type Line, lineAt, longestLine, lrcOf, lrcTime, mostLines, moveLine, readWords, shifted, singingTimes, srtOf, sung, tap, timedOf, unitsOf } from "./words";
import { decodeFile, decodeText } from "./words-file";

describe("reading words", () => {
  it("reads an .lrc file with names, repeats and silences", () => {
    const sheet = readWords("\ufeff[ti:Kettle]\n[ar:The Spouts]\n[by:nobody]\n[00:12.30]Water\n[00:20.5][01:02.03]Steam\n[00:15.00]\n");
    expect(sheet).toEqual({
      title: "Kettle",
      artist: "The Spouts",
      lines: [
        { text: "Water", at: 12.3, end: 15 },
        { text: "Steam", at: 20.5 },
        { text: "Steam", at: 62.03 },
      ],
    });
  });

  it("moves everything by the offset of the file", () => {
    expect(readWords("[offset:+500]\n[00:10.00]Soon").lines[0].at).toBe(9.5);
    expect(readWords("[offset:-250]\n[00:10.00]Late").lines[0].at).toBe(10.25);
  });

  it("takes the third part of a time for hundredths, as old .lrc files do", () => {
    expect(readWords("[00:12:50]Colon\n[01:02:03]<01:02:03>One <01:02:80>two").lines).toEqual([
      { text: "Colon", at: 12.5 },
      { text: "One two", at: 62.03, words: [62.03, 62.8] },
    ]);
  });

  it("reads the time of every word", () => {
    const [line] = readWords("[00:01.00]<00:01.00>After <00:01.60>mid<00:01.90>night <00:02.40>tea").lines;
    expect(line).toEqual({ text: "After midnight tea", at: 1, words: [1, 1.6, 2.4] });
    // Tags that run backwards are not used.
    expect(readWords("[00:01.00]<00:03.00>One <00:02.00>two").lines[0]).toEqual({ text: "One two", at: 1 });
  });

  it("reads .srt and .vtt", () => {
    const srt = "1\r\n00:00:01,500 --> 00:00:03,000\r\nTwo rows\r\nin one\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\n<i>Later</i>\r\n";
    expect(readWords(srt).lines).toEqual([
      { text: "Two rows in one", at: 1.5, end: 3 },
      { text: "Later", at: 60, end: 62 },
    ]);
    const vtt = "WEBVTT\n\nNOTE hello\n\nintro\n00:01.000 --> 00:02.500 align:start\nFirst\n";
    expect(readWords(vtt).lines).toEqual([{ text: "First", at: 1, end: 2.5 }]);
    expect(readWords("WEBVTT\n\n01:00:01.000 --> 01:00:02.000\n<b>Salt</b> &amp; pepper&nbsp;&lt;3 &amp;lt;\n").lines).toEqual([{ text: "Salt & pepper <3 &lt;", at: 3601, end: 3602 }]);
  });

  it("does not mind how the lines of a file end", () => {
    const lrc = "[00:01.00]One\n[00:02.50]Two\n";
    const srt = "1\n00:00:01,000 --> 00:00:02,000\nOne\n\n2\n00:00:02,500 --> 00:00:04,000\nTwo\n";
    const plain = "One\nTwo\n";
    for (const end of ["\n", "\r\n", "\r"]) {
      expect(readWords(lrc.replaceAll("\n", end)).lines, JSON.stringify(end)).toEqual([{ text: "One", at: 1 }, { text: "Two", at: 2.5 }]);
      expect(readWords(srt.replaceAll("\n", end)).lines, JSON.stringify(end)).toEqual([{ text: "One", at: 1, end: 2 }, { text: "Two", at: 2.5, end: 4 }]);
      expect(readWords(plain.replaceAll("\n", end)).lines, JSON.stringify(end)).toEqual([{ text: "One", at: null }, { text: "Two", at: null }]);
    }
  });

  it("finds the captions of an .srt file that is not quite right", () => {
    const right = [
      { text: "One, in two rows", at: 1, end: 2 },
      { text: "Two", at: 2.5, end: 4 },
      { text: "3 is a number", at: 3661.25, end: 3662 },
    ];
    const cues = ["1\n00:00:01,000 --> 00:00:02,000\nOne, in\ntwo rows\n", "2\n00:00:02.500 --> 00:00:04.000\nTwo\n", "3\n01:01:01,250-->01:01:02,000\n3 is a number\n"];
    expect(readWords(cues.join("\n")).lines).toEqual(right);
    // Spaces in the empty lines, no empty lines at all, or more of them than needed.
    for (const between of ["  \t\n", "", "\n\n\n"]) expect(readWords(cues.join(between)).lines, JSON.stringify(between)).toEqual(right);
    expect(readWords("WEBVTT\n\n00:01.000 --> 00:02.000\nSoft<br>rain\n\nNOTE not a word of it\n\n00:03.000 --> 00:04.000\nLoud\n").lines.map((line) => line.text)).toEqual(["Soft rain", "Loud"]);
  });

  it("takes an arrow in a song for an arrow", () => {
    expect(readWords("Left --> right\nUp and down\n").lines).toEqual([{ text: "Left --> right", at: null }, { text: "Up and down", at: null }]);
  });

  it("takes plain text and leaves out what nobody sings", () => {
    expect(readWords("[Chorus]\n  Hello   there \n\n(softly) again\n").lines).toEqual([
      { text: "Hello there", at: null },
      { text: "(softly) again", at: null },
    ]);
    expect(readWords(" \n ").lines).toEqual([]);
    const book = readWords(`${"x".repeat(999)}\n`.repeat(mostLines + 5)).lines;
    expect(book).toHaveLength(mostLines);
    expect(book[0].text).toHaveLength(longestLine);
  });

  it("knows the old ways to write text files", () => {
    const bytes = (...list: number[]) => Uint8Array.from(list).buffer;
    expect(decodeText(new TextEncoder().encode("Grüße").buffer as ArrayBuffer, "de")).toBe("Grüße");
    expect(decodeText(bytes(0x47, 0x72, 0xfc, 0xdf, 0x65), "de")).toBe("Grüße");
    expect(decodeText(bytes(0xff, 0xfe, 0x41, 0x00), "en")).toBe("A");
    expect(decodeText(bytes(0xd2, 0xb9, 0xbf, 0xd5), "zh")).toBe("夜空");
    // UTF-16 in both orders, without the mark that says so.
    const text = "[00:01.00]夜空 Ночь\r\n";
    const pairs = [...text].map((sign) => sign.charCodeAt(0)).map((code) => [code & 255, code >> 8]);
    const [little, big] = [pairs.flat(), pairs.flatMap(([low, high]) => [high, low])];
    for (const list of [little, big, [0xff, 0xfe, ...little], [0xfe, 0xff, ...big]]) expect(decodeFile(bytes(...list), "en")).toBe(text);
    // In a song file a zero ends a text or lies between two of them. That is no UTF-16, and neither is one zero too many.
    expect(decodeText(bytes(0x4f, 0x6e, 0x65, 0, 0x54, 0x77, 0x6f, 0), "en")).toBe("One\0Two\0");
    expect(decodeFile(bytes(0x4f, 0x6e, 0x65, 0), "en")).toBe("One\0");
    expect(decodeFile(bytes(0x47, 0x72, 0xfc, 0xdf, 0x65), "de")).toBe("Grüße");
  });
});

describe("timing", () => {
  const lines: Line[] = [
    { text: "One two", at: null },
    { text: "Three", at: null },
  ];
  it("gives a line its time with one tap", () => {
    const first = tap(lines, { line: 0, word: 0 }, 1.2345, "line");
    expect(first.lines[0]).toEqual({ text: "One two", at: 1.235 });
    const second = tap(first.lines, first.cursor, 3, "line");
    expect(second.lines.map((line) => line.at)).toEqual([1.235, 3]);
    expect(second.cursor.line).toBe(2);
    expect(tap(second.lines, second.cursor, 9, "line").lines).toEqual(second.lines);
    expect(lines[0].at).toBeNull();
  });
  it("gives each word its time with one tap for each", () => {
    const one = tap(lines, { line: 0, word: 0 }, 1, "word");
    expect(one.cursor).toEqual({ line: 0, word: 1 });
    const two = tap(one.lines, one.cursor, 1.5, "word");
    expect(two.lines[0]).toEqual({ text: "One two", at: 1, words: [1, 1.5] });
    expect(two.cursor).toEqual({ line: 1, word: 0 });
  });
  it("moves lines with everything in them, but never before the start", () => {
    const line: Line = { text: "One two", at: 1, end: 2, words: [1, 1.5] };
    expect(moveLine(line, 3)).toEqual({ text: "One two", at: 3, end: 4, words: [3, 3.5] });
    expect(moveLine({ text: "Three", at: null }, 2)).toEqual({ text: "Three", at: 2 });
    expect(shifted([line, lines[1]], -5)).toEqual([{ text: "One two", at: 0, end: 0, words: [0, 0] }, lines[1]]);
  });
  it("keeps the old times behind the place where the tapping stopped", () => {
    const before: Line[] = [{ text: "One", at: 1 }, { text: "Two", at: 2 }, { text: "Three", at: 3 }, { text: "Four", at: 4 }, { text: "Five", at: null }];
    const tapped: Line[] = [{ text: "One", at: 1.5 }, { text: "Two", at: 3.2 }, { text: "Three", at: null }, { text: "Four", at: null }, { text: "Five", at: null }];
    expect(keepLater(tapped, before).map((line) => line.at)).toEqual([1.5, 3.2, null, 4, null]);
    expect(keepLater([tapped[0], { text: "Other", at: null }], before)[1].at).toBeNull();
  });
  it("keeps the times of lines that stay the same", () => {
    const before: Line[] = [{ text: "La", at: 1 }, { text: "La", at: 2 }, { text: "Old", at: 3 }];
    expect(keepTimes(before, [{ text: "La", at: null }, { text: "New", at: null }, { text: "La", at: null }]).map((line) => line.at)).toEqual([1, null, 2]);
  });
});

describe("singing", () => {
  const sheet = singingTimes(timedOf([{ text: "Second line", at: 4 }, { text: "First line here", at: 1 }, { text: "Not yet", at: null }]));
  it("fills in ends and words, in order", () => {
    expect(sheet.map((line) => line.text)).toEqual(["First line here", "Second line"]);
    for (const line of sheet) {
      expect(line.words).toHaveLength(line.units.length);
      expect(line.words[0]).toBe(line.at);
      for (const [k, at] of line.words.entries()) if (k) expect(at).toBeGreaterThan(line.words[k - 1]);
      expect(line.end).toBeGreaterThan(line.words.at(-1) as number);
    }
    expect(sheet[0].end).toBeLessThanOrEqual(sheet[1].at);
  });
  it("knows what is sung at a moment", () => {
    expect([0, 1, 3.9, 4, 99].map((time) => lineAt(sheet, time))).toEqual([-1, 0, 0, 1, 1]);
    expect(sung(sheet[0], 0, 0.9)).toBe(0);
    expect(sung(sheet[0], 0, 2.9)).toBe(1);
  });
  it("cuts languages without spaces into words", () => {
    expect(unitsOf("One  two")).toEqual(["One", "two"]);
    const units = unitsOf("夜の街は、静かだ。");
    expect(units.length).toBeGreaterThan(2);
    expect(units.join("")).toBe("夜の街は、静かだ。");
    expect([isSpaced("One"), isSpaced("夜の街")]).toEqual([true, false]);
  });
});

describe("writing words", () => {
  const lines: Line[] = [
    { text: "One two", at: 61.5, end: 63, words: [61.5, 62.25] },
    { text: "Three", at: 70 },
    { text: "Never", at: null },
  ];
  it("comes back the same from an .lrc file", () => {
    const text = lrcOf(lines, { title: "Kettle", artist: "The Spouts" });
    expect(text).toContain("[01:01.50]<01:01.50>One <01:02.25>two");
    const { title, artist, lines: back } = readWords(text);
    expect({ title, artist, back }).toEqual({ title: "Kettle", artist: "The Spouts", back: lines.slice(0, 2) });
    expect(lrcTime(59.999)).toBe("01:00.00");
  });
  it("counts an .srt file from the start of the clip", () => {
    expect(srtOf(lines, 62, 69)).toBe("1\n00:00:00,000 --> 00:00:01,000\nOne two\n");
    expect(srtOf(lines, 0, 10)).toBe("");
  });
});
