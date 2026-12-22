"use client";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Link from "next/link";
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rtl, t } from "@/i18n";
import { useCommands, useIntake } from "@/kit";
import { hand } from "@/sound/booth";
import { player } from "@/sound/player";
import { cityPaint, drawCity, planCity, sketchOf, unpackSketch } from "@/show/city";
import { palettes } from "@/show/colour";
import { type Area, awayFrom } from "@/show/frame";
import { firstLook, type Look, styleNames } from "@/show/look";
import { showName } from "@/show/names";
import { sampleLines } from "@/show/sample-words";
import { sceneOf } from "@/show/scene";
import { drawShow } from "@/show/show";
import { sampleTown } from "@/show/sample-town";
import { setFont } from "@/show/type";
import { singingTimes, timedOf } from "@/show/words";
import { canvasFonts, wakeFonts } from "@/ui/fonts";
import { keepArrows, useSingleSpace } from "@/ui/keys";
import { keepPainting, onFrame, repaint } from "@/ui/ticker";
import { clock } from "@/ui/time";
import { useCalm } from "@/ui/use-calm";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { usePlayer } from "@/ui/use-player";
import { useLocale } from "@/use-locale";
import { Headline } from "./Headline";
import { goTo, heardNow, lightsOn, momentNow, openOwn, roomNow, setRoom, showAt, toggle, turnTo, useRoom } from "./room";

const [ground, main, second, light] = palettes.Midnight;
const looks: Record<string, Look> = Object.fromEntries(styleNames.map((style) => [style, { ...firstLook, style, dust: true, beat: { effect: "zoom", strength: 35, every: 1 } }]));

/** While the stage is dragged: how far, -1 to 1, and which show comes in. */
type Wipe = { part: number; to: number };

export function Stage() {
  const locale = useLocale();
  const room = useRoom();
  usePlayer();
  const calm = useCalm();
  const { song, on, begun, busy, show } = room;
  const { playing } = player;
  const stage = useRef<HTMLElement>(null);
  const spot = useRef({ x: 0.5, y: 0.5 });
  /** Where the page writes: on the resting sky, and on a show. */
  const quiet = useRef<{ sky: Area[]; show: Area[] }>({ sky: [], show: [] });
  const wipe = useRef<Wipe | null>(null);
  const moving = useRef(0);
  const hover = useRef<number | null>(null);
  const time = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const sketch = useMemo(() => (song && !song.sample ? sketchOf(song.analysis) : unpackSketch(sampleTown)), [song]);
  const seconds = song?.analysis.seconds ?? sketch.seconds;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words are translated, so they change with the language
  const lines = useMemo(() => (!song || song.sample ? singingTimes(timedOf(sampleLines())) : []), [song, locale]);
  const mirrored = locale === "ar" || locale === "ur";

  useEffect(() => {
    wakeFonts();
    // The middle of the show goes where the words leave room for it.
    const place = () => {
      const box = stage.current?.getBoundingClientRect();
      const words = stage.current?.querySelector(".headline")?.getBoundingClientRect();
      const town = stage.current?.querySelector(".stage-town")?.getBoundingClientRect();
      if (!box || !words || !town) return;
      const wide = !window.matchMedia("(max-width: 860px) and (orientation: portrait)").matches;
      const side = window.matchMedia("(max-height: 560px)").matches ? 0.8 : 0.76;
      spot.current = wide ? { x: rtl() ? 1 - side : side, y: (town.top + 30 - box.top) / 2 / box.height + 0.06 } : { x: 0.5, y: ((words.bottom + town.top + 44) / 2 - box.top) / box.height };
      stage.current?.style.setProperty("--spot", `${spot.current.x * 100}%`);
      // Every line of the text, so that no star stands in for an apostrophe.
      const range = document.createRange();
      const linesOf = (selector: string): Area[] =>
        [...(stage.current?.querySelectorAll(selector) ?? [])].flatMap((text) => {
          range.selectNodeContents(text);
          return Array.from(range.getClientRects(), ({ left, top, width, height }) => ({ x: (left - box.left) / box.width, y: (top - box.top) / box.height, wide: width / box.width, tall: height / box.height }));
        });
      const [head, more] = [linesOf(".headline"), linesOf(".stage-more p")];
      // On a small screen only the headline stays while the song plays.
      quiet.current = { sky: [...head, ...more], show: wide ? [...head, ...more] : head };
      repaint();
    };
    place();
    const watch = new ResizeObserver(place);
    if (stage.current) watch.observe(stage.current);
    const words = stage.current?.querySelector(".headline");
    if (words) watch.observe(words);
    return () => watch.disconnect();
  }, []);

  const sky = useCanvas((c, w, h) => {
    const at = momentNow();
    const paint = (index: number) => {
      const look = looks[showAt(index)];
      // The letters sing. In front of a headline there is no room for more words.
      drawShow(c, w, h, sceneOf(heardNow(), look, { fonts: canvasFonts(), middle: spot.current, quiet: quiet.current.show, bare: true, lines: look.style === "letters" ? lines : [] }), at);
    };
    const { current } = wipe;
    if (!on && !current) {
      // Before the show there is only the sky.
      c.fillStyle = ground;
      c.fillRect(0, 0, w, h);
      drawStars(c, w, h, quiet.current.sky);
      return;
    }
    if (!current?.part) {
      paint(show);
      return;
    }
    const cut = Math.abs(current.part) * w;
    const from = current.part < 0 ? w - cut : 0;
    if (on) paint(show);
    else {
      c.fillStyle = ground;
      c.fillRect(0, 0, w, h);
      drawStars(c, w, h, quiet.current.sky);
    }
    c.save();
    c.beginPath();
    c.rect(from, 0, cut, h);
    c.clip();
    paint(current.to);
    c.restore();
    c.fillStyle = light;
    c.fillRect((current.part < 0 ? from : cut) - w * 0.0012, 0, Math.max(2, w * 0.0024), h);
  });

  const town = useCanvas(
    (c, w, h, scale) => {
      c.clearRect(0, 0, w, h);
      const width = w / scale;
      const height = h / scale;
      c.save();
      c.scale(scale, scale);
      const room0 = 34;
      const city = planCity(sketch, width, height - room0, width > 700 ? 29 : 17);
      const done = begun ? player.time / seconds : 1;
      drawCity(c, city, cityPaint(ground, main, second, light), { floor: height, done });
      const mark = hover.current ?? (begun ? done : null);
      if (mark !== null) {
        // A lamp on the roof shows the place in the song.
        const house = city.houses[Math.min(city.houses.length - 1, Math.floor(mark * city.houses.length))];
        const x = house.x + house.wide / 2;
        const roof = height - house.tall;
        c.fillStyle = light;
        c.fillRect(x - 1, roof - 14, 2, 15);
        c.beginPath();
        c.arc(x, roof - 16, hover.current === null ? 4 : 5, 0, Math.PI * 2);
        c.fill();
        if (hover.current !== null) {
          setFont(c, 700, 14, canvasFonts().text);
          c.textAlign = x < 30 ? "left" : x > width - 30 ? "right" : "center";
          c.fillStyle = "#ffffff";
          c.fillText(clock(mark * seconds), x < 30 ? 6 : x > width - 30 ? width - 6 : x, Math.max(13, roof - 25));
        }
      }
      c.restore();
    },
    { steady: true },
  );

  // The slider follows the song without a new render for every picture.
  useEffect(() => {
    let last = -1;
    return onFrame(() => {
      const input = time.current;
      if (!input || !player.loaded) return;
      const at = Math.round(player.time * 4) / 4;
      if (at === last) return;
      last = at;
      input.value = String(at);
      input.setAttribute("aria-valuetext", clock(at));
    });
  }, []);

  /** Slides to another show, from wherever the hand has let go. */
  const slide = useCallback(
    (to: number, direction: number, from = 0) => {
      cancelAnimationFrame(moving.current);
      const finish = () => {
        wipe.current = null;
        turnTo(to);
        setRoom({ on: true });
      };
      if (calm) {
        finish();
        return;
      }
      const begun = performance.now();
      const length = 90 + 230 * (1 - Math.abs(from));
      const step = (now: number) => {
        const x = Math.min(1, (now - begun) / length);
        const soft = 1 - (1 - x) ** 3;
        wipe.current = { to, part: -direction * (Math.abs(from) + (1 - Math.abs(from)) * soft) };
        if (x < 1) {
          moving.current = requestAnimationFrame(step);
          repaint();
        } else finish();
      };
      keepPainting(length + 60);
      step(begun);
    },
    [calm],
  );
  const next = useCallback((direction: number) => slide(roomNow().show + direction, direction), [slide]);

  const grab = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest("a, button, input, label")) return;
    const { pointerId, clientX, clientY } = event;
    const area = event.currentTarget;
    const width = area.clientWidth;
    let dragged = false;
    const move = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const away = now.clientX - clientX;
      if (!dragged && Math.abs(away) > 7 && Math.abs(away) > Math.abs(now.clientY - clientY)) {
        dragged = true;
        area.setPointerCapture(pointerId);
        cancelAnimationFrame(moving.current);
        setDragging(true);
      }
      if (!dragged) return;
      const part = Math.max(-1, Math.min(1, away / width));
      wipe.current = { part, to: roomNow().show + (part < 0 ? 1 : -1) };
      repaint();
    };
    const drop = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerup", drop);
      area.removeEventListener("pointercancel", drop);
      setDragging(false);
      const { current } = wipe;
      if (dragged && current) {
        const direction = current.part < 0 ? 1 : -1;
        if (now.type === "pointerup" && Math.abs(current.part) > 0.14) slide(current.to, direction, current.part);
        else {
          wipe.current = null;
          repaint();
        }
      } else if (now.type === "pointerup" && now.pointerType === "mouse" && roomNow().on) toggle();
    };
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", drop);
    area.addEventListener("pointercancel", drop);
  };

  const intake = useIntake({ accept: "audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac,.opus", onFiles: ([file]) => void openOwn(file), dropText: t("Drop your song to see it") });
  const name = showName(showAt(show));
  useSingleSpace();
  useCommands([
    { id: "play", title: playing ? t("Pause") : t("Play"), group: t("Show"), keys: "space", run: toggle },
    { id: "next-show", title: t("Next show"), group: t("Show"), keys: "right", run: () => next(1) },
    { id: "last-show", title: t("Previous show"), group: t("Show"), keys: "left", run: () => next(-1) },
    { id: "open", title: t("Choose your song"), group: t("File"), keys: "mod+o", run: intake.pick },
  ]);

  const percent = Math.round((busy ?? 0) * 100);
  return (
    <section ref={stage} className="stage" aria-labelledby="headline" data-on={on ? "" : undefined} data-playing={playing ? "" : undefined} data-dragging={dragging ? "" : undefined} data-mirrored={mirrored ? "" : undefined} onPointerDown={grab}>
      {intake.field}
      <canvas ref={sky} className="stage-sky" {...unseen} />
      <div className="stage-shade" />
      <button type="button" className="stage-moon" onClick={toggle} aria-label={busy !== null ? undefined : on ? (playing ? t("Pause") : t("Play")) : undefined} aria-busy={busy !== null}>
        {busy !== null ? (
          <span className="stage-tuning" style={{ "--part": `${percent}%` } as React.CSSProperties}>
            <span>{t("Tuning up")}</span>
            <span translate="no">{percent}%</span>
          </span>
        ) : playing ? (
          <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} />
        ) : (
          <>
            <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />
            {on ? null : <span>{t("Sound on")}</span>}
          </>
        )}
      </button>
      <canvas ref={town} className="stage-town" {...unseen} />
      <div className="stage-words">
        <Headline id="headline" />
        <div className="stage-more">
          <p>SoundCanvas turns any track into a video that moves with it: eight shows, your words on time, your own colours. It all happens in this browser.</p>
          <button type="button" className="button button-quiet" onClick={intake.pick}>
            Choose your song
          </button>
        </div>
      </div>
      <label className="stage-time" onPointerMove={(event) => pointTo(event)} onPointerLeave={() => pointTo(null)}>
        <span className="hidden">Place in the song</span>
        <input
          ref={time}
          type="range"
          min={0}
          max={Math.floor(seconds * 4) / 4}
          step={0.25}
          defaultValue={0}
          aria-valuetext={clock(0)}
          onKeyDown={keepArrows}
          onChange={(event) => goTo(Number(event.currentTarget.value))}
          onPointerUp={(event) => {
            // A click on a house starts the song there.
            if (!player.playing) void lightsOn(Number(event.currentTarget.value));
          }}
        />
      </label>
      <div className="stage-rail">
        <fieldset className="stage-switch">
          <legend className="hidden">Show</legend>
          <button type="button" className="knob" onClick={() => next(-1)} aria-label={t("Previous show")}>
            <ChevronLeft aria-hidden="true" className="turns" />
          </button>
          <span className="stage-name" aria-live="polite" translate="no">
            {name}
          </span>
          <button type="button" className="knob" onClick={() => next(1)} aria-label={t("Next show")}>
            <ChevronRight aria-hidden="true" className="turns" />
          </button>
        </fieldset>
        <p className="stage-hint">Drag the sky sideways for the next show. Click a house to jump there.</p>
        <Link className="button" href={`/editor/?show=${showAt(show)}`} prefetch={false} onClick={() => hand({ song, style: showAt(roomNow().show), time: player.time, playing: player.playing })}>
          Open this show in the editor
        </Link>
      </div>
    </section>
  );

  function pointTo(event: PointerEvent<HTMLElement> | null): void {
    if (event && event.pointerType !== "touch") {
      const box = event.currentTarget.getBoundingClientRect();
      hover.current = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    } else hover.current = null;
    repaint();
  }
}

/** A few stars for the resting sky. */
function drawStars(c: CanvasRenderingContext2D, w: number, h: number, quiet: readonly Area[]): void {
  const base = Math.min(w, h);
  for (let i = 0; i < 90; i += 1) {
    const x = (i * 0.61803398875 + 0.13) % 1;
    const y = ((i * 0.7548776662) % 1) ** 1.3 * 0.72;
    const size = base * (0.0013 + 0.0022 * ((i * 0.37) % 1)) * awayFrom(quiet, x * w, y * h, { w, h, base });
    c.fillStyle = i % 4 ? "#4a5a92" : "#8d8a6a";
    c.fillRect(x * w, y * h, size, size);
  }
}
