"use client";
import { Pause, Play } from "lucide-react";
import { type PointerEvent, useEffect, useRef } from "react";
import { t } from "@/i18n";
import { cellPace, pace, tones } from "@/sound/analyse";
import { beatBefore, tempoAt } from "@/sound/beat";
import { noteName } from "@/sound/ear";
import { player } from "@/sound/player";
import { mix, palettes } from "@/show/colour";
import { keepArrows } from "@/ui/keys";
import { onFrame } from "@/ui/ticker";
import { clock } from "@/ui/time";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { usePlayer } from "@/ui/use-player";
import { useLocale } from "@/use-locale";
import { goTo, heardNow, lightsOn, momentNow, roomNow, useRoom } from "./room";

const [, main, second, light] = palettes.Midnight;
const ground = "#070c27";
/** Seconds that fit across the panel. */
const span = 6;
/** Where the three strips begin and end, as shares of the height. */
const strips = [
  [0.02, 0.3],
  [0.35, 0.74],
  [0.79, 0.98],
] as const;

/** Three views of the same six seconds: the wave, the tones and the beat. They are dragged together. */
export function Anatomy() {
  useLocale();
  useRoom();
  const { playing } = usePlayer();
  const numbers = useRef<HTMLDListElement>(null);
  const time = useRef<HTMLInputElement>(null);
  const { seconds } = heardNow().analysis;

  const canvas = useCanvas((c, w, h) => {
    const { analysis, ear } = heardNow();
    const now = momentNow();
    const each = w / span;
    const x = (at: number) => w / 2 + (at - now) * each;
    const unit = Math.min(w / 760, h / 460);
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    const from = Math.max(0, now - span / 2);
    const to = Math.min(seconds, now + span / 2);

    // The wave from afar: how far it swings.
    const [top, foot] = strips[0].map((part) => part * h);
    const middle = (top + foot) / 2;
    const first = Math.floor(from * pace);
    const last = Math.min(analysis.swing.length - 1, Math.ceil(to * pace));
    const tall = (i: number) => Math.max(0.75 * unit, (analysis.swing[i] * (foot - top)) / 2);
    c.fillStyle = main;
    c.beginPath();
    for (let i = first; i <= last; i += 1) c.lineTo(x(i / pace), middle - tall(i));
    for (let i = last; i >= first; i -= 1) c.lineTo(x(i / pace), middle + tall(i));
    c.fill();

    // The tones, as the windows of a very long house.
    const [roof, floor] = strips[1].map((part) => part * h);
    const storey = (floor - roof) / tones;
    const wide = each / cellPace;
    const lamps = [second, light, main];
    for (let lamp = 0; lamp < 3; lamp += 1) {
      for (let bright = 0; bright < 4; bright += 1) {
        c.fillStyle = mix(ground, lamps[lamp], [0.1, 0.34, 0.66, 1][bright]);
        c.beginPath();
        for (let cell = Math.floor(from * cellPace); cell < to * cellPace; cell += 1) {
          for (let tone = (lamp * tones) / 3; tone < ((lamp + 1) * tones) / 3; tone += 1) {
            const level = analysis.cells[cell * tones + tone];
            const grade = level > 0.74 ? 3 : level > 0.58 ? 2 : level > 0.4 ? 1 : 0;
            if (grade === bright) c.rect(x(cell / cellPace) + wide * 0.14, floor - (tone + 1) * storey + storey * 0.16, wide * 0.72, storey * 0.68);
          }
        }
        c.fill();
      }
    }

    // What has not been heard yet lies in the dark.
    c.fillStyle = "rgb(7 12 39 / 0.58)";
    c.fillRect(w / 2, 0, w / 2, h);

    // The beat: one lamp for each.
    const [high, low] = strips[2].map((part) => part * h);
    const line = (high + low) / 2;
    const { times, force } = analysis.beats;
    c.fillStyle = mix(ground, main, 0.3);
    c.fillRect(Math.max(0, x(0)), line - 0.75 * unit, Math.min(w, x(seconds)) - Math.max(0, x(0)), 1.5 * unit);
    for (const [i, at] of times.entries()) {
      if (at < now - span / 2 - 0.3 || at > now + span / 2 + 0.3) continue;
      const since = now - at;
      const r = (6 + 13 * force[i]) * unit;
      c.fillStyle = since < 0 ? mix(ground, second, 0.45) : second;
      c.beginPath();
      c.arc(x(at), line, r, 0, Math.PI * 2);
      c.fill();
      if (since >= 0 && since < 0.3) {
        c.fillStyle = light;
        c.beginPath();
        c.arc(x(at), line, r * (1.25 - since * 2), 0, Math.PI * 2);
        c.fill();
      }
    }

    // One line through all three: now.
    c.fillStyle = "#ffffff";
    c.fillRect(w / 2 - unit, 0, 2 * unit, h);
    // A lens on the wave, a hundred times closer.
    const r = ((foot - top) / 2) * 1.02;
    c.fillStyle = ground;
    c.strokeStyle = "#ffffff";
    c.lineWidth = 2 * unit;
    c.beginPath();
    c.arc(w / 2, middle, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.save();
    c.clip();
    c.strokeStyle = light;
    c.lineWidth = 2.6 * unit;
    c.lineJoin = "round";
    c.beginPath();
    const wave = ear.wave(now, 0.02, 220);
    for (const [i, value] of wave.entries()) c.lineTo(w / 2 - r + (i / (wave.length - 1)) * r * 2, middle - Math.max(-1, Math.min(1, value * 1.3)) * r * 0.86);
    c.stroke();
    c.restore();
  });

  // The figures change ten times a second at most: faster cannot be read.
  useEffect(() => {
    let last = -1;
    const show = () => {
      const { song } = roomNow();
      const at = momentNow();
      if (time.current && document.activeElement !== time.current) time.current.value = String(Math.round(at * 10) / 10);
      if (Math.abs(at - last) < 0.1) return;
      time.current?.setAttribute("aria-valuetext", clock(at));
      const places = numbers.current?.querySelectorAll("output");
      if (!places) return;
      const { beats } = heardNow().analysis;
      const { index } = beatBefore(beats, at);
      places[2].value = beats.tempo ? t("{count} of {total}, {tempo} a minute", { count: index + 1, total: beats.times.length, tempo: Math.round(tempoAt(beats, Math.max(0, index))) }) : t("No steady beat");
      // Loudness and tone need the sound itself. Until it is there, nothing stands in their place.
      if (!song) return;
      last = at;
      const loud = song.ear.loudness(at);
      places[0].value = loud < -80 ? t("Silence") : `${loud.toFixed(0).replace("-", "−")} dB`;
      const tone = song.ear.tone(at);
      places[1].value = tone ? `${Math.round(tone)} Hz, ${noteName(tone)}` : t("Silence");
    };
    show();
    return onFrame(show);
  }, []);

  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const area = event.currentTarget;
    const { clientX, pointerId } = event;
    const from = momentNow();
    const was = player.playing;
    player.pause();
    area.setPointerCapture(pointerId);
    const move = (now: globalThis.PointerEvent) => goTo(from - ((now.clientX - clientX) / area.clientWidth) * span);
    const drop = () => {
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerup", drop);
      area.removeEventListener("pointercancel", drop);
      if (was) void player.play();
    };
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", drop);
    area.addEventListener("pointercancel", drop);
  };

  return (
    <section className="anatomy" aria-labelledby="anatomy">
      <div className="anatomy-head">
        <h2 id="anatomy">What the show hears</h2>
        <p>Three views of the same six seconds, read from the same sound that drives every show. Drag them, or play the song and watch them run past.</p>
      </div>
      <dl className="anatomy-list" ref={numbers}>
        <div>
          <dt>Wave</dt>
          <dd>
            <output data-user-content="" />
            <p>How the air moves. Scope draws it as it is.</p>
          </dd>
        </div>
        <div>
          <dt>Tones</dt>
          <dd>
            <output data-user-content="" />
            <p>Bass at the bottom, treble at the top. Rays, columns, mountains and letters listen to them.</p>
          </dd>
        </div>
        <div>
          <dt>Beat</dt>
          <dd>
            <output data-user-content="" />
            <p>Where you would tap your foot. It bursts the rockets and drives flash and zoom.</p>
          </dd>
        </div>
      </dl>
      <div className="anatomy-panel">
        <canvas ref={canvas} {...unseen} onPointerDown={drag} />
        <div className="anatomy-time">
          <button type="button" className="knob knob-lit" onClick={() => (playing ? player.pause() : void lightsOn(momentNow()))} aria-label={playing ? t("Pause") : t("Play")}>
            {playing ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
          </button>
          <input
            ref={time}
            type="range"
            min={0}
            max={Math.floor(seconds * 10) / 10}
            step={0.1}
            defaultValue={0}
            aria-label={t("Place in the song")}
            aria-valuetext={clock(0)}
            onKeyDown={keepArrows}
            onChange={(event) => goTo(Number(event.currentTarget.value))}
          />
        </div>
      </div>
    </section>
  );
}
