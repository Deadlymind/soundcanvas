// The score of "After midnight": 24 bars at 120 beats a minute. The words are
// sung by the lead voice, so the time of every word comes from the notes.
export const beat = 0.5;
export const bar = 4 * beat;
export const bars = 24;
export const songSeconds = bars * bar;

/** Start and length in beats, note as a MIDI number, vowel (and the vowel it moves to). */
export type Syllable = readonly [at: number, beats: number, note: number, vowel: Vowel, to?: Vowel];
export type Vowel = "a" | "e" | "i" | "ih" | "o" | "u" | "uh" | "er";
type Phrase = { bar: number; words: readonly (readonly [string, ...Syllable[]])[]; bend?: number };

export const score: readonly Phrase[] = [
  { bar: 4, words: [["The", [0.5, 0.5, 52, "er"]], ["fridge", [1, 0.5, 57, "ih"]], ["is", [1.5, 0.5, 57, "ih"]], ["humming", [2, 0.5, 59, "uh"], [2.5, 0.5, 60, "ih"]], ["in", [3, 0.5, 59, "ih"]], ["A", [3.5, 1, 57, "e", "i"]], ["minor", [4.5, 0.5, 60, "a", "ih"], [5, 2.25, 57, "er"]]] },
  { bar: 6, words: [["The", [0.5, 0.5, 55, "er"]], ["streetlights", [1, 1, 60, "i"], [2, 0.5, 60, "a", "ih"]], ["hum", [2.5, 1, 62, "uh"]], ["along", [3.5, 0.5, 60, "er"], [4, 2.75, 59, "o"]]] },
  { bar: 8, words: [["Someone", [0, 0.5, 57, "uh"], [0.5, 0.5, 60, "uh"]], ["upstairs", [1, 0.5, 64, "uh"], [1.5, 1, 64, "e"]], ["is", [2.5, 0.5, 62, "ih"]], ["learning", [3, 0.5, 60, "er"], [3.5, 0.5, 59, "ih"]], ["drums", [4, 2.75, 60, "uh"]]] },
  // The last word lives up to its name and sags by a semitone.
  { bar: 10, bend: -1, words: [["and", [0.5, 0.5, 62, "a"]], ["gets", [1, 0.5, 64, "e"]], ["the", [1.5, 0.5, 62, "er"]], ["chorus", [2, 1, 64, "o"], [3, 0.5, 62, "er"]], ["wrong", [4, 2.25, 62, "o"]]] },
  { bar: 12, words: [["After", [0, 0.75, 64, "a"], [0.75, 0.75, 64, "er"]], ["midnight", [1.5, 1, 67, "ih"], [2.5, 3.25, 64, "a", "ih"]]] },
  { bar: 14, words: [["every", [0, 0.5, 67, "e"], [0.5, 0.5, 67, "i"]], ["window", [1, 0.5, 64, "ih"], [1.5, 0.5, 62, "o"]], ["is", [2, 0.5, 60, "ih"]], ["a", [2.5, 0.5, 62, "er"]], ["stage", [3, 3.5, 62, "e", "i"]]] },
  { bar: 16, words: [["After", [0, 0.75, 64, "a"], [0.75, 0.75, 64, "er"]], ["midnight", [1.5, 1, 67, "ih"], [2.5, 3.25, 69, "a", "ih"]]] },
  { bar: 18, words: [["no", [0, 1, 67, "o", "u"]], ["one", [1, 0.5, 64, "uh"]], ["acts", [1.5, 1, 62, "a"]], ["their", [2.5, 0.5, 60, "e"]], ["age", [3.5, 3.25, 59, "e", "i"]]] },
];

export type SungLine = { at: number; end: number; text: string; words: number[] };

/** The words with the moment each of them starts, straight from the score. */
export const songWords: readonly SungLine[] = score.map(({ bar: from, words }) => {
  const last = words.at(-1)?.at(-1) as Syllable;
  return {
    at: from * bar + (words[0][1] as Syllable)[0] * beat,
    end: from * bar + (last[0] + last[1]) * beat,
    text: words.map(([word]) => word).join(" "),
    words: words.map(([, first]) => from * bar + (first as Syllable)[0] * beat),
  };
});
