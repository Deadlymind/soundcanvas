import { describe, expect, it } from "vitest";
import { Player } from "./player";

/** A loudspeaker that only writes down what it is told, with a clock that the test turns. */
class Source {
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  offset = -1;
  length: number | undefined;
  stopped = false;
  connect = () => undefined;
  disconnect = () => undefined;
  start(_when: number, offset: number, length?: number): void {
    this.offset = offset;
    this.length = length;
  }
  stop(): void {
    this.stopped = true;
  }
}
class Speaker {
  static now: Speaker;
  state = "running";
  currentTime = 0;
  outputLatency = 0;
  baseLatency = 0;
  destination = {};
  sources: Source[] = [];
  constructor() {
    Speaker.now = this;
  }
  createGain(): unknown {
    return { connect: () => undefined, gain: { value: 1, setTargetAtTime: () => undefined } };
  }
  createBufferSource(): Source {
    const source = new Source();
    this.sources.push(source);
    return source;
  }
}
Object.assign(globalThis, { AudioContext: Speaker });

/** A song of a minute, of which 10 to 20 is the part that counts. */
async function playing(at?: number, loop = true) {
  const player = new Player();
  player.load({ duration: 60 } as AudioBuffer, { start: 10, end: 20 });
  player.setLoop(loop);
  if (at !== undefined) player.seek(at);
  await player.play();
  return { player, after: (seconds: number) => Object.assign(Speaker.now, { currentTime: Speaker.now.currentTime + seconds }), source: () => Speaker.now.sources.at(-1) as Source };
}

describe("the player", () => {
  it("plays the part round and round", async () => {
    const { player, after, source } = await playing();
    expect(source()).toMatchObject({ offset: 10, loop: true, loopStart: 10, loopEnd: 20 });
    after(3);
    expect(player.time).toBeCloseTo(13, 1);
    after(9);
    expect(player.time).toBeCloseTo(12, 1);
  });

  it("plays into the part from before it", async () => {
    const { player, after, source } = await playing(4);
    expect(source()).toMatchObject({ offset: 4, loop: true, loopStart: 10 });
    after(5);
    expect(player.time).toBeCloseTo(9, 1);
    after(12);
    expect(player.time).toBeCloseTo(11, 1);
  });

  it("goes on to the end of the song behind the part, and then begins the part again", async () => {
    const { player, after, source } = await playing(40);
    const first = source();
    expect(first).toMatchObject({ offset: 40, loop: false, length: 20 });
    after(5);
    expect(player.time).toBeCloseTo(45, 1);
    after(15.1);
    first.onended?.();
    expect(player.playing).toBe(true);
    expect(source()).toMatchObject({ offset: 10, loop: true });
  });

  it("stops at the end when nothing is repeated, and starts from the beginning then", async () => {
    const { player, after, source } = await playing(18, false);
    expect(source()).toMatchObject({ offset: 18, loop: false, length: 2 });
    after(2.1);
    source().onended?.();
    expect(player.playing).toBe(false);
    expect(player.time).toBe(20);
    await player.play();
    expect(source().offset).toBe(10);
  });

  it("stays in the part when its ends move, but leaves a place outside alone", async () => {
    const player = new Player();
    player.load({ duration: 60 } as AudioBuffer, { start: 10, end: 20 });
    player.seek(12);
    player.setRegion({ start: 16, end: 30 });
    expect(player.time).toBe(16);
    player.seek(45);
    player.setRegion({ start: 5, end: 30 });
    expect(player.time).toBe(45);
    player.seek(99);
    expect(player.time).toBe(60);
    player.seek(-3);
    expect(player.time).toBe(0);
    const live = await playing(12);
    live.player.setRegion({ start: 15, end: 30 });
    expect(live.source().offset).toBe(15);
  });

  it("is as late as the loudspeaker", async () => {
    const { player, after } = await playing();
    Speaker.now.outputLatency = 0.25;
    after(3);
    expect(player.time).toBeCloseTo(12.73, 2);
    player.pause();
    expect(player.time).toBeCloseTo(12.73, 2);
  });

  it("remembers a place before there is a song", () => {
    const player = new Player();
    player.seek(26);
    expect(player.time).toBe(26);
    player.load({ duration: 60 } as AudioBuffer, { start: 0, end: 60 }, true);
    expect(player.time).toBe(26);
    player.load({ duration: 30 } as AudioBuffer, { start: 0, end: 30 });
    expect(player.time).toBe(0);
  });
});
