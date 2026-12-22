// The sample song before it has been made. The town that comes with the page
// was drawn from the same analysis, so its lit windows can be read back like
// notes. Every picture on the page is alive with them until the real sound is there.
import { type Analysis, between, cellPace, pace, tones } from "../sound/analyse";
import { type Heard, sampleArtist, sampleTitle } from "../sound/booth";
import { Ear } from "../sound/ear";
import { beat } from "../sound/score";
import { type Sketch, unpackLine, unpackSketch } from "./city";
import { sampleSwing, sampleTown } from "./sample-town";

/** How high each tone usually stands in this song when its window is lit, and when it is dark. In hundredths. */
const lit = [79, 79, 81, 81, 81, 81, 77, 79, 82, 82, 80, 85, 82, 75, 78, 73, 70, 65, 61, 55, 50, 46, 49, 52];
const dark = [41, 41, 43, 35, 36, 52, 63, 71, 73, 70, 69, 71, 69, 59, 63, 54, 52, 49, 44, 36, 29, 23, 19, 18];

const lowest = 45;
const highest = 10_500;
const hertzOf = (tone: number) => lowest * (highest / lowest) ** ((tone + 0.5) / tones);

class Notes extends Ear {
  constructor(private readonly cells: Float32Array) {
    super({ rate: 48_000, length: 0, left: new Float32Array(0), right: new Float32Array(0) });
  }

  private level(time: number, tone: number): number {
    return between(this.cells, cellPace, time, tones, tone);
  }

  override levels(time: number, count: number, gain = 1): Float32Array {
    return Float32Array.from({ length: count }, (_, band) => {
      const hertz = 40 * (15_500 / 40) ** ((band + 0.5) / count);
      const at = Math.max(0, Math.min(tones - 1.001, (tones * Math.log(hertz / lowest)) / Math.log(highest / lowest) - 0.5));
      const low = Math.floor(at);
      const part = at - low;
      return Math.max(0, Math.min(1, (this.level(time, low) * (1 - part) + this.level(time, low + 1) * part) * gain));
    });
  }

  override instant(time: number, count: number): Float32Array {
    return this.levels(time, count);
  }

  override wave(time: number, seconds: number, count: number, side: "left" | "right" = "left"): Float32Array {
    const voices = Array.from({ length: 8 }, (_, i) => ({ turn: hertzOf(i * 3) * 2 * Math.PI, height: this.level(time, i * 3) ** 3 }));
    return Float32Array.from({ length: count }, (_, i) => {
      const t = (i / (count - 1)) * seconds;
      return voices.reduce((sum, { turn, height }, k) => sum + Math.sin(turn * t + (side === "right" ? k : 0)) * height, 0) * 0.24;
    });
  }
}

function analysisOf({ seconds, loud, lit: windows }: Sketch): Analysis {
  // The last beat falls into the silence after the song.
  const beats = Float32Array.from({ length: Math.round(seconds / beat) - 1 }, (_, i) => i * beat);
  const count = seconds * pace + 1;
  const fine = Float32Array.from({ length: count }, (_, i) => between(loud, cellPace, i / pace));
  // Every letter stands for two readings.
  const outline = unpackLine(sampleSwing);
  return {
    seconds,
    loud: fine,
    swing: Float32Array.from({ length: count }, (_, i) => outline[i >> 1] ?? 0),
    beats: { tempo: 60 / beat, times: beats, force: beats.map((time) => between(loud, cellPace, time)) },
    lift: 0,
    cells: Float32Array.from(windows, (on, i) => (on ? lit : dark)[i % tones] / 100),
    typical: Float32Array.from(lit, (value, tone) => (value + dark[tone]) / 200),
  };
}

let notes: Heard | undefined;
/** The sample song as far as its notes tell. Good enough for pictures, not for ears. */
export function sampleNotes(): Heard {
  if (!notes) {
    const analysis = analysisOf(unpackSketch(sampleTown));
    notes = { sample: true, title: sampleTitle, artist: sampleArtist, analysis, ear: new Notes(analysis.cells) };
  }
  return notes;
}
