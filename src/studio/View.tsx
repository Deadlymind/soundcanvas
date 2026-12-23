"use client";
// The picture of the video, as large as the screen allows, and the buttons that play it.
import { Camera, Maximize, Pause, Play, Repeat, SkipBack, Volume2, VolumeX } from "lucide-react";
import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { player } from "@/sound/player";
import { calmGlow } from "@/show/flash";
import { fadeAt } from "@/show/show";
import { keepArrows } from "@/ui/keys";
import { pickFile, songKinds } from "@/ui/pick-file";
import { onFrame } from "@/ui/ticker";
import { fineClock } from "@/ui/time";
import { useCanvas } from "@/ui/use-canvas";
import { usePlayer } from "@/ui/use-player";
import { useLocale } from "@/use-locale";
import { shapes } from "@/video/formats";
import { useDesk } from "./desk";
import { pictureFile, take } from "./extras";

/** Plays, or stops. While words are being timed, the tapping decides that. */
export const playOrPause = (): void => player.toggle();

export function View({ frame }: { frame: RefObject<HTMLDivElement | null> }) {
  useLocale();
  const desk = useDesk();
  const { project, busy, missing, song, picture, panel, tryOut, settle, tapping } = desk;
  const [x, y] = shapes[project.shape];
  const [glow] = useState(() => calmGlow());
  const canvas = useCanvas((c, w, h) => desk.paint(c, w, h, player.time, glow));
  const outside = useRef<HTMLParagraphElement>(null);
  const { start, end } = desk.clip;
  // Somebody who listens around in the song should know that this will not be in the video.
  useEffect(
    () =>
      onFrame(() => {
        if (outside.current) outside.current.hidden = player.time >= start - 0.01 && player.time <= end + 0.01;
      }),
    [start, end],
  );
  const movable = panel === "backdrop" && Boolean(picture);

  /** The backdrop can be pushed around on the stage itself. */
  const push = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const area = event.currentTarget;
    const { pointerId, clientX, clientY } = event;
    const from = project.look.backdrop;
    const box = area.getBoundingClientRect();
    let moved = false;
    const move = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId || !movable || !picture) return;
      if (!moved && Math.hypot(now.clientX - clientX, now.clientY - clientY) < 4) return;
      if (!moved) area.setPointerCapture(pointerId);
      moved = true;
      // How far the picture sticks out of the frame decides how far it can go.
      const cover = Math.max(box.width / picture.width, box.height / picture.height);
      const wide = picture.width * cover - box.width;
      const tall = picture.height * cover - box.height;
      const to = (start: number, by: number, room: number) => (room < 1 ? start : Math.round(Math.max(0, Math.min(100, start - (by / room) * 100))));
      const next = { ...from, x: to(from.x, now.clientX - clientX, wide), y: to(from.y, now.clientY - clientY, tall) };
      tryOut((before) => ({ ...before, look: { ...before.look, backdrop: next } }));
    };
    const drop = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerup", drop);
      area.removeEventListener("pointercancel", drop);
      if (moved) settle();
      else if (now.type === "pointerup" && !tapping && song) playOrPause();
    };
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", drop);
    area.addEventListener("pointercancel", drop);
  };

  return (
    <div className="view" ref={frame} style={{ "--ratio": x / y } as React.CSSProperties}>
      <div className="view-frame" style={{ aspectRatio: `${x} / ${y}` }} data-movable={movable ? "" : undefined}>
        <canvas ref={canvas} role="img" aria-label={t("The video at this moment")} onPointerDown={push} />
        <p ref={outside} className="view-outside" hidden translate="no">
          {t("Outside the clip")}
        </p>
        {busy?.name ? (
          <div className="view-busy">
            <span className="view-moon" style={{ "--part": `${Math.round(busy.part * 100)}%` } as React.CSSProperties} aria-hidden="true" />
            <p id="listening" role="status" translate="no">
              {t("Listening to {name}", { name: busy.name })}
            </p>
            <p className="view-part" role="progressbar" aria-labelledby="listening" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(busy.part * 100)} translate="no">
              {Math.round(busy.part * 100)}%
            </p>
          </div>
        ) : null}
      </div>
      {missing && !busy ? (
        <div className="view-missing">
          <p dir="auto" data-user-content="">
            {project.song.name}
          </p>
          <p role="alert" translate="no">
            {t(missing.text, missing.values)} {missing.advice ? t(missing.advice) : null}
          </p>
          <div className="buttons">
            <button type="button" className="button" onClick={() => pickFile(songKinds, (file) => void desk.openSong(file))}>
              {t("Open the song")}
            </button>
            <button type="button" className="textbutton" onClick={desk.bringSample}>
              {t("Use the sample song")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Transport({ frame, children }: { frame: RefObject<HTMLDivElement | null>; children?: React.ReactNode }) {
  useLocale();
  const desk = useDesk();
  const { clip, song, heard, busy, seconds, tapping } = desk;
  const { playing, loop, volume } = usePlayer();
  const clock = useRef<HTMLSpanElement>(null);
  const [before, setBefore] = useState(1);
  const [full, setFull] = useState(false);
  // While the sample song is being made, the moon of the play button gets full.
  const tuning = Boolean(busy && !busy.name);
  const percent = Math.round((busy?.part ?? 1) * 100);
  useEffect(() => setFull(document.fullscreenEnabled === true), []);

  // The running time and the fades of the sound, with every picture.
  useEffect(() => {
    let last = "";
    const stop = onFrame(() => {
      player.setFade(fadeAt(player.time, clip));
      const now = fineClock(player.time);
      if (clock.current && now !== last) clock.current.textContent = now;
      last = now;
    });
    return () => {
      stop();
      player.setFade(1);
    };
  }, [clip]);

  return (
    <div className="transport" dir="ltr">
      <button type="button" className="knob" onClick={() => player.seek(clip.start)} aria-label={t("Go to the start")} disabled={!heard}>
        <SkipBack aria-hidden="true" size={20} fill="currentColor" />
      </button>
      <button
        type="button"
        className="knob knob-lit transport-play"
        style={{ "--part": `${percent}%` } as React.CSSProperties}
        data-tuning={tuning ? "" : undefined}
        onClick={playOrPause}
        aria-label={playing ? t("Pause") : t("Play")}
        title={tapping ? t("First finish the tapping") : undefined}
        disabled={!song || Boolean(tapping)}
      >
        {playing ? <Pause aria-hidden="true" size={24} fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" size={24} fill="currentColor" strokeWidth={0} />}
      </button>
      {tuning ? (
        <p className="transport-time" dir="auto" role="progressbar" aria-label={t("Tuning up")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} translate="no">
          <span className="transport-tuning">{t("Tuning up")}</span>
          <span>{percent}%</span>
        </p>
      ) : (
        <p className="transport-time" dir="ltr" translate="no">
          <span ref={clock} data-user-content="">
            {fineClock(player.time)}
          </span>
          <span className="transport-end">/ {fineClock(seconds)}</span>
        </p>
      )}
      <button type="button" className="knob" aria-pressed={loop} onClick={() => player.setLoop(!loop)} aria-label={t("Repeat the clip")} disabled={Boolean(tapping)}>
        <Repeat aria-hidden="true" size={20} />
      </button>
      <div className="transport-volume">
        <button
          type="button"
          className="knob"
          aria-label={volume ? t("Mute") : t("Sound on")}
          onClick={() => {
            if (volume) setBefore(volume);
            player.setVolume(volume ? 0 : before);
          }}
        >
          {volume ? <Volume2 aria-hidden="true" size={20} /> : <VolumeX aria-hidden="true" size={20} />}
        </button>
        <input type="range" min={0} max={1} step={0.05} value={volume} aria-label={t("Volume")} aria-valuetext={`${Math.round(volume * 100)}%`} onChange={(event) => player.setVolume(Number(event.currentTarget.value))} onKeyDown={keepArrows} />
      </div>
      <span className="transport-gap" />
      {children}
      <button type="button" className="knob transport-save" onClick={() => void take(pictureFile(desk))} aria-label={t("Save this picture")} disabled={!song}>
        <Camera aria-hidden="true" size={20} />
      </button>
      {full ? (
        <button type="button" className="knob transport-full" onClick={() => void frame.current?.requestFullscreen().catch(() => undefined)} aria-label={t("Full screen")}>
          <Maximize aria-hidden="true" size={20} />
        </button>
      ) : null}
    </div>
  );
}
