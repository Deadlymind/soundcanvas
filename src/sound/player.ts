// Plays the song and knows, at any moment, what can be heard right now.

type Region = { start: number; end: number };

export class Player {
  private context?: AudioContext;
  private volumeNode?: GainNode;
  private source?: AudioBufferSourceNode;
  private buffer?: AudioBuffer;
  private begun = 0;
  private from = 0;
  private at = 0;
  private region: Region = { start: 0, end: 0 };
  private looping = false;
  private loudness = 1;
  private fading = 1;
  private listeners = new Set<() => void>();
  playing = false;
  /** Counts up whenever something a page shows has changed. */
  version = 0;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = (): number => this.version;
  private changed(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  get loaded(): boolean {
    return Boolean(this.buffer);
  }
  get loop(): boolean {
    return this.looping;
  }
  get volume(): number {
    return this.loudness;
  }

  /** Another song, stopped at its start. With `stay` the first one stands where somebody has looked before it was there. */
  load(buffer: AudioBuffer, region: Region, stay = false): void {
    if (this.buffer === buffer) return;
    this.stop();
    this.at = this.buffer || !stay ? region.start : Math.max(region.start, Math.min(region.end, this.at));
    this.buffer = buffer;
    this.region = region;
    this.changed();
  }

  /** The part that plays. */
  setRegion(region: Region): void {
    if (region.start === this.region.start && region.end === this.region.end) return;
    const { time } = this;
    this.region = region;
    if (this.playing) {
      if (time < region.start || time >= region.end) this.begin(region.start);
      else this.begin(time);
    } else {
      this.at = Math.max(region.start, Math.min(region.end, this.at));
      this.changed();
    }
  }

  setLoop(loop: boolean): void {
    if (loop === this.looping) return;
    const { time } = this;
    this.looping = loop;
    if (this.playing) this.begin(time);
    this.changed();
  }

  setVolume(volume: number): void {
    this.loudness = Math.max(0, Math.min(1, volume));
    this.turn();
    this.changed();
  }

  /** The fade at the ends of the clip. The page sets it with every picture. */
  setFade(level: number): void {
    if (Math.abs(level - this.fading) < 0.002) return;
    this.fading = level;
    this.turn();
  }

  private turn(): void {
    if (this.context && this.volumeNode) this.volumeNode.gain.setTargetAtTime(this.loudness ** 1.6 * this.fading, this.context.currentTime, 0.012);
  }

  /** The moment that can be heard now, in seconds of the song. */
  get time(): number {
    if (!this.playing || !this.context) return this.at;
    // Sound needs a moment from here to the ear, longer with wireless headphones.
    const late = this.context.outputLatency || this.context.baseLatency || 0;
    const run = Math.max(0, this.context.currentTime - late - this.begun);
    const { start, end } = this.region;
    const time = this.from + run;
    if (time < end) return time;
    return this.looping && end > start ? start + ((time - start) % (end - start)) : end;
  }

  /** Wakes the loudspeaker. Browsers only allow that during a click or a key press. */
  unlock(): void {
    if (!this.context) {
      // Without this an iPhone with its switch on silent would play nothing.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
      this.context = new AudioContext({ latencyHint: "interactive", sampleRate: 48_000 });
      this.volumeNode = this.context.createGain();
      this.volumeNode.connect(this.context.destination);
      this.volumeNode.gain.value = this.loudness ** 1.6 * this.fading;
    }
    if (this.context.state !== "running") void this.context.resume().catch(() => undefined);
  }

  async play(at?: number): Promise<void> {
    if (!this.buffer) return;
    this.unlock();
    if (this.context?.state !== "running") await this.context?.resume();
    const { start, end } = this.region;
    const wanted = at ?? this.time;
    this.begin(wanted >= end - 0.02 || wanted < start ? start : wanted);
  }

  private begin(at: number): void {
    const { context, volumeNode, buffer } = this;
    if (!context || !volumeNode || !buffer) return;
    this.silence();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(volumeNode);
    const { start, end } = this.region;
    this.from = at;
    this.begun = context.currentTime + 0.02;
    if (this.looping) {
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = end;
      source.start(this.begun, at);
    } else {
      source.start(this.begun, at, Math.max(0.01, end - at));
      source.onended = () => {
        if (this.source !== source) return;
        this.source = undefined;
        this.playing = false;
        this.at = end;
        this.changed();
      };
    }
    this.source = source;
    this.playing = true;
    this.changed();
  }

  private silence(): void {
    const { source } = this;
    this.source = undefined;
    if (!source) return;
    source.onended = null;
    source.stop();
    source.disconnect();
  }

  pause(): void {
    if (!this.playing) return;
    this.at = this.time;
    this.stop();
    this.changed();
  }

  private stop(): void {
    this.silence();
    this.playing = false;
  }

  /** Jumps to a moment. The song goes on from there if it was playing. Before there is a song, the moment is remembered. */
  seek(time: number): void {
    const { start, end } = this.region;
    const to = Math.max(start, this.buffer ? Math.min(end, time) : time);
    if (this.playing) this.begin(to >= end - 0.02 ? start : to);
    else {
      this.at = to;
      this.changed();
    }
  }

  toggle(): void {
    if (this.playing) this.pause();
    else void this.play();
  }
}

/** There is one loudspeaker, so there is one player for all pages. */
export const player = new Player();
