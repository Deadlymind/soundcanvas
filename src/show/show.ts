// Draws one moment of the show, at any size.
import type { Analysis } from "../sound/analyse";
import { type Beats, beatBefore, firstOf } from "../sound/beat";
import type { Ear } from "../sound/ear";
import { clear, inkOn } from "./colour";
import { flashesOf, type Glow } from "./flash";
import { type Area, type Canvas, clamp, type Frame } from "./frame";
import type { Look, StyleName } from "./look";
import { credits, type Overlay, singAlong } from "./overlay";
import { columns } from "./styles/columns";
import { fireworks } from "./styles/fireworks";
import { dust } from "./styles/ground";
import { letters } from "./styles/letters";
import { mirage } from "./styles/mirage";
import { orbit } from "./styles/orbit";
import { record } from "./styles/record";
import { scope } from "./styles/scope";
import { terrain } from "./styles/terrain";
import { lineAt, type SungLine } from "./words";

const styles: Record<StyleName, (frame: Frame) => void> = { orbit, fireworks, terrain, letters, columns, record, mirage, scope };

/** An own picture behind the show, already blurred if it should be. */
export type Picture = { image: CanvasImageSource; width: number; height: number };

export type Scene = {
  ear: Ear;
  analysis?: Analysis;
  beats: Beats;
  look: Look;
  clip: { start: number; end: number };
  title: string;
  artist: string;
  lines: readonly SungLine[];
  picture?: Picture;
  fonts: { display: string; text: string };
  /** The middle of the show as a share of the picture. The first page moves it aside to make room. */
  middle?: { x: number; y: number };
  /** Leaves out the title and the words in front of the show. */
  bare?: boolean;
  /** Where the page itself writes on the picture. */
  quiet?: readonly Area[];
  /** Has the last word on how bright a flash gets, where a hand can move the song. */
  glow?: Glow;
};

const silent: Beats = { tempo: 0, times: new Float32Array(0), force: new Float32Array(0) };

export function drawShow(c: Canvas, w: number, h: number, scene: Scene, t: number): void {
  const { ear, look, lines, picture, bare } = scene;
  const [ground, main, second, light] = look.colours;
  const base = Math.min(w, h);
  const ink = inkOn(ground);
  const gain = look.gain / 100;
  const beats = scene.beats ?? silent;
  c.save();
  c.globalAlpha = 1;
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);

  const { effect, strength, every } = look.beat;
  const zooms = effect === "zoom" || effect === "both";
  const flashes = effect === "flash" || effect === "both";
  const wordsBelow = !bare && lines.length > 0 && look.words.place === "bottom" && look.style !== "letters";
  const titleBelow = !bare && look.credits !== "hidden";
  const cx = w * (scene.middle?.x ?? 0.5);
  const cy = h * (scene.middle?.y ?? (wordsBelow ? 0.42 : titleBelow ? 0.46 : 0.5));
  c.save();
  if (zooms) {
    const { since, force } = beatBefore(beats, t, every, firstOf(beats, every));
    const scale = 1 + (strength / 100) * 0.11 * force * Math.exp(-since / 0.13);
    c.translate(cx, cy);
    c.scale(scale, scale);
    c.translate(-cx, -cy);
  }
  if (picture) {
    const { dim, x, y } = look.backdrop;
    const cover = Math.max(w / picture.width, h / picture.height);
    const wide = picture.width * cover;
    const tall = picture.height * cover;
    c.drawImage(picture.image, (w - wide) * (x / 100), (h - tall) * (y / 100), wide, tall);
    c.fillStyle = clear(ground, dim / 100);
    // A little more than the picture, because the beat may push it.
    c.fillRect(-w, -h, w * 3, h * 3);
  }
  const at = lineAt(lines, t);
  const frame: Frame = {
    c,
    w,
    h,
    base,
    cx,
    cy,
    room: 2 * Math.min(cx, w - cx),
    t,
    look,
    ground,
    main,
    second,
    light,
    ink,
    over: Boolean(picture),
    quiet: scene.quiet ?? [],
    levels: (count, time = t) => ear.levels(time, count, gain),
    bass: clamp(ear.bass(t) * gain),
    wave: (seconds, count, side) => ear.wave(t, seconds, count, side),
    stereo: Boolean(ear.sound.right),
    beats,
    analysis: scene.analysis,
    clip: scene.clip,
    title: scene.title,
    line: at >= 0 ? lines[at] : undefined,
    fonts: scene.fonts,
  };
  if (look.dust) dust(frame);
  styles[look.style](frame);
  c.restore();

  if (flashes) {
    // A millionth of a second late is on time. Otherwise rounding would push single flashes one picture further.
    const { since, force } = beatBefore(flashesOf(beats, every, scene.clip), t + 1e-6);
    const wanted = (strength / 100) * 0.62 * force * Math.exp(-since / 0.1);
    const bright = scene.glow ? scene.glow(wanted, t) : wanted;
    if (bright > 0.01) {
      c.fillStyle = clear(light, bright);
      c.fillRect(0, 0, w, h);
    }
  }
  if (!bare) {
    const overlay: Overlay = { c, w, h, base, look, ground, main, light, ink, fonts: scene.fonts };
    // The letters and the label of the record already carry the title. Said once is enough.
    const floor = look.style === "letters" && !lines.length ? credits(overlay, "", scene.artist) : credits(overlay, scene.title, scene.artist);
    if (look.style !== "letters") singAlong(overlay, lines, t, floor);
  }
  c.restore();
}

/** How visible and how loud the clip is at `t`, while it fades in and out. Outside the clip nothing fades. */
export function fadeAt(t: number, { start, end, fadeIn, fadeOut }: { start: number; end: number; fadeIn: number; fadeOut: number }): number {
  if (t < start - 0.001 || t > end + 0.001) return 1;
  const first = fadeIn > 0 ? clamp((t - start) / fadeIn) : 1;
  const last = fadeOut > 0 ? clamp((end - t) / fadeOut) : 1;
  return Math.min(first, last);
}

/** One picture of the video: the show, and the ground colour over it while the clip fades. */
export function drawFilm(c: Canvas, w: number, h: number, scene: Scene, t: number, clip: { start: number; end: number; fadeIn: number; fadeOut: number }): void {
  drawShow(c, w, h, scene, t);
  const seen = fadeAt(t, clip);
  if (seen >= 1) return;
  c.fillStyle = clear(scene.look.colours[0], 1 - seen);
  c.fillRect(0, 0, w, h);
}
