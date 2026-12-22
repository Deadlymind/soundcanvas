"use client";
// The whole song as a street at night. The lit part goes into the video. Its
// ends are dragged, and the words lie on the pavement, where they can be moved.
import { type KeyboardEvent, type PointerEvent, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { cellPace, tones } from "@/sound/analyse";
import { player } from "@/sound/player";
import { type City, cityPaint, drawCity, planCity, type Sketch, sketchOf, unpackSketch } from "@/show/city";
import { mix, palettes } from "@/show/colour";
import { sampleTown } from "@/show/sample-town";
import { setFont } from "@/show/type";
import { moveLine } from "@/show/words";
import { canvasFonts } from "@/ui/fonts";
import { onFrame, repaint } from "@/ui/ticker";
import { clock, exactClock, fineClock } from "@/ui/time";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import { useDesk } from "./desk";
import { fitClip, type Project } from "./project";

const [, main, second, light] = palettes.Midnight;
const ground = "#070c27";
const paint = cityPaint(ground, main, second, light);
/** Heights in CSS pixels: the times above the street, and the pavement with the beats below it. */
const above = 20;
const below = 10;

/** The street of a song that has not been heard yet: no light, and no house that stands out. */
const dark: Sketch = { seconds: 1, loud: new Float32Array(cellPace), lit: new Uint8Array(cellPace * tones) };

export type Zoom = { by: (factor: number) => void };

/** A round number of seconds between two marks that leaves room for the writing. */
export function markEvery(pixelsPerSecond: number, room = 58): number {
  return [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((step) => step * pixelsPerSecond >= room) ?? 600;
}

export function Timeline({ zoomer }: { zoomer: React.Ref<Zoom> }) {
  const locale = useLocale();
  const { song, heard, seconds, clip, beats, sung, lines, set, tryOut, settle, tapping, setPanel } = useDesk();
  const scroller = useRef<HTMLDivElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const layer = useRef<{ canvas: HTMLCanvasElement; made: readonly unknown[] } | null>(null);
  const plan = useRef<{ city: City; made: readonly unknown[] } | null>(null);
  const looked = useRef(0);
  /** Where the pointer holds the lamp: 0 to 1 of the part that can be seen. */
  const held = useRef<number | null>(null);
  const pulled = useRef(0);
  /** A handle or a line is being dragged. */
  const dragging = useRef(false);
  const [zoom, setZoom] = useState(1);
  const sketch = useMemo(() => (song ? sketchOf(song.analysis) : heard ? unpackSketch(sampleTown) : dark), [song, heard]);

  const canvas = useCanvas(
    (c, w, h, scale) => {
      const left = scroller.current?.scrollLeft ?? 0;
      const width = (w / scale) * zoom;
      const tall = h / scale;
      const planned = [sketch, width, tall];
      if (!plan.current?.made.every((part, i) => part === planned[i])) plan.current = { city: planCity(sketch, width, tall - above - below - 8, zoom > 3 ? 26 : 19), made: planned };
      const { city } = plan.current as { city: City };
      const wanted = [city, w, h, left, clip.start, clip.end, seconds, beats];
      if (!layer.current?.made.every((part, i) => part === wanted[i])) {
        // Only the lamp moves while the song plays, so the street is painted once and kept.
        const sheet = layer.current?.canvas ?? document.createElement("canvas");
        sheet.width = w;
        sheet.height = h;
        const s = sheet.getContext("2d");
        if (!s) return;
        s.scale(scale, scale);
        street(s, city, { left, view: w / scale, width, tall, seconds, clip, times: beats?.times ?? new Float32Array(0) });
        layer.current = { canvas: sheet, made: wanted };
      }
      c.clearRect(0, 0, w, h);
      c.drawImage(layer.current.canvas, 0, 0);
      // The lamp that walks down the street.
      const x = ((player.time / seconds) * width - left) * scale;
      c.fillStyle = light;
      c.fillRect(x - scale, above * 0.55 * scale, 2 * scale, h - above * 0.55 * scale);
      c.beginPath();
      c.arc(x, above * 0.55 * scale, 5 * scale, 0, Math.PI * 2);
      c.fill();
    },
    { steady: true },
  );

  useEffect(() => {
    let last = -1;
    return onFrame(() => {
      const at = Math.round(player.time * 20) / 20;
      const input = seek.current;
      const moved = at !== last;
      if (input && moved) {
        input.value = String(at);
        input.setAttribute("aria-valuetext", fineClock(at));
      }
      last = at;
      const area = scroller.current;
      if (!area || dragging.current || area.scrollWidth <= area.clientWidth + 1) return;
      if (held.current !== null) {
        pull(area, held.current);
        return;
      }
      // The street follows the lamp, but not while somebody looks around in it.
      const looking = performance.now() - looked.current;
      if (player.playing ? looking < 2500 : !moved || looking < 400) return;
      const x = (player.time / seconds) * area.scrollWidth;
      if (x < area.scrollLeft || x > area.scrollLeft + area.clientWidth * 0.92) area.scrollLeft = x - area.clientWidth * 0.12;
    });

    /** A lamp that is held at the edge pulls the street along, the faster the further out. */
    function pull(area: HTMLElement, place: number): void {
      const edge = 0.08;
      const out = place > 1 - edge ? place - 1 + edge : place < edge ? place - edge : 0;
      const before = area.scrollLeft;
      if (!out || (out < 0 ? before <= 0 : before >= area.scrollWidth - area.clientWidth - 1)) return;
      repaint();
      const now = performance.now();
      if (now < pulled.current) return;
      area.scrollLeft += Math.max(-2.5, Math.min(2.5, out / edge)) * Math.min(50, now - pulled.current) * 0.0006 * area.clientWidth;
      // Less than a pixel is not lost: it waits for the next picture.
      if (area.scrollLeft === before) return;
      pulled.current = now;
      player.seek(Math.max(0, Math.min(seconds, ((area.scrollLeft + place * area.clientWidth) / area.scrollWidth) * seconds)));
    }
  }, [seconds]);

  const hold = (event: PointerEvent<HTMLInputElement>) => {
    if (event.button !== 0) return;
    const { pointerId } = event;
    const follow = (now: { pointerId: number; clientX: number }) => {
      const box = scroller.current?.getBoundingClientRect();
      if (now.pointerId !== pointerId || !box) return;
      held.current = (now.clientX - box.left) / box.width;
      repaint();
    };
    const drop = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      held.current = null;
      looked.current = performance.now();
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
    };
    // A click near the edge is only a click.
    pulled.current = performance.now() + 300;
    follow(event);
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  };

  /** Zooms, and keeps the moment under `anchor` (0 to 1 of the visible part) where it is. */
  const goTo = useRef<number | null>(null);
  const rescale = (factor: number, anchor?: number) => {
    const area = scroller.current;
    if (!area) return;
    const most = Math.max(1, (seconds * 140) / area.clientWidth);
    const next = Math.max(1, Math.min(most, zoom * factor));
    const lamp = ((player.time / seconds) * area.scrollWidth - area.scrollLeft) / area.clientWidth;
    const at = anchor ?? (lamp >= 0 && lamp <= 1 ? lamp : 0.5);
    goTo.current = ((area.scrollLeft + at * area.clientWidth) / area.scrollWidth) * area.clientWidth * next - at * area.clientWidth;
    looked.current = performance.now();
    setZoom(next);
  };
  useImperativeHandle(zoomer, () => ({ by: rescale }));
  // biome-ignore lint/correctness/useExhaustiveDependencies: the place to scroll to only makes sense after the new width is there
  useEffect(() => {
    if (goTo.current !== null && scroller.current) scroller.current.scrollLeft = goTo.current;
    goTo.current = null;
    repaint();
  }, [zoom]);
  const wheel = useRef(rescale);
  useEffect(() => {
    wheel.current = rescale;
  });
  useEffect(() => {
    const area = scroller.current;
    if (!area) return;
    const roll = (event: WheelEvent) => {
      looked.current = performance.now();
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = area.getBoundingClientRect();
      wheel.current(Math.exp(-event.deltaY * 0.0035), (event.clientX - box.left) / box.width);
    };
    area.addEventListener("wheel", roll, { passive: false });
    return () => area.removeEventListener("wheel", roll);
  }, []);

  /** Close to a beat, a handle lands on it. Alt lets it stand anywhere. */
  const land = (time: number, free: boolean): number => {
    const area = scroller.current;
    if (free || !area) return time;
    const reach = (7 / area.scrollWidth) * seconds;
    let best = time;
    let gap = reach;
    for (const at of [0, seconds, player.time, ...(beats?.times ?? [])]) {
      if (Math.abs(at - time) >= gap) continue;
      gap = Math.abs(at - time);
      best = at;
    }
    return best;
  };

  const drag = (event: PointerEvent<HTMLElement>, from: number, to: (time: number) => void, done: (moved: boolean) => void) => {
    if (event.button !== 0) return;
    const area = event.currentTarget;
    const { pointerId, clientX } = event;
    const width = scroller.current?.scrollWidth ?? 1;
    let moved = false;
    dragging.current = true;
    area.setPointerCapture(pointerId);
    const move = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId || (!moved && Math.abs(now.clientX - clientX) < 3)) return;
      moved = true;
      to(land(from + ((now.clientX - clientX) / width) * seconds, now.altKey));
    };
    const drop = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerup", drop);
      area.removeEventListener("pointercancel", drop);
      dragging.current = false;
      // A finger that goes up or down scrolls the page, and nothing has been moved.
      if (now.type === "pointercancel") settle(false);
      else done(moved);
    };
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", drop);
    area.addEventListener("pointercancel", drop);
  };

  const nudge = (event: KeyboardEvent, act: (by: number) => void) => {
    const way = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!way || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    act(way * (event.shiftKey ? 1 : 0.1));
  };
  const grip = (side: "start" | "end") => {
    const value = clip[side];
    const moveTo = (time: number) => (before: Project): Project => ({ ...before, clip: fitClip({ ...before.clip, end: Math.min(before.clip.end, seconds), [side]: time }, seconds, side) });
    return (
      <div
        className="time-grip"
        data-side={side}
        role="slider"
        tabIndex={0}
        aria-label={side === "start" ? t("Start of the clip") : t("End of the clip")}
        aria-valuemin={0}
        aria-valuemax={Math.round(seconds * 10) / 10}
        aria-valuenow={Math.round(value * 100) / 100}
        aria-valuetext={exactClock(value)}
        style={{ "--at": `${(value / seconds) * 100}%` } as React.CSSProperties}
        onPointerDown={(event) =>
          drag(
            event,
            value,
            (time) => {
              tryOut(moveTo(time));
              // The picture shows the new first or last moment.
              if (!player.playing) player.seek(time);
            },
            (moved) => {
              if (moved) settle();
              else player.seek(side === "start" ? value : Math.max(clip.start, value - 1));
            },
          )
        }
        onKeyDown={(event) => nudge(event, (by) => set(moveTo(value + by), side))}
      />
    );
  };

  // Which entry of the project a line on the pavement is. Only lines with a time lie there, in order.
  const places = useMemo(() => {
    const all = tapping?.lines ?? lines;
    return all.flatMap((line, i) => (line.at === null ? [] : [{ i, at: line.at }])).sort((a, b) => a.at - b.at);
  }, [lines, tapping]);
  // Either all lines are written on the pavement or none: a few words here and there would look like a mistake.
  const roomy = useMemo(() => {
    const widths = sung.map((line) => line.end - line.at).sort((a, b) => a - b);
    return { "--line": `${((widths[Math.floor(widths.length / 2)] ?? 0) / seconds) * zoom * 100}cqi` } as React.CSSProperties;
  }, [sung, seconds, zoom]);
  const move = (index: number, time: number) => (before: Project): Project => ({ ...before, lines: (before.lines ?? lines).map((line, i) => (i === index ? moveLine(line, Math.max(0, Math.min(seconds - 0.1, time))) : line)) });

  return (
    <div
      className="time"
      dir="ltr"
      ref={scroller}
      onScroll={() => repaint()}
      onPointerDown={() => {
        looked.current = performance.now();
      }}
    >
      <div className="time-inside" style={{ width: `${zoom * 100}%` }}>
        <canvas ref={canvas} {...unseen} />
        <input
          ref={seek}
          className="time-seek"
          type="range"
          min={0}
          max={Math.floor(seconds * 20) / 20}
          step={0.05}
          defaultValue={0}
          disabled={!heard}
          onPointerDown={hold}
          aria-label={t("Place in the song")}
          aria-valuetext={clock(0)}
          onChange={(event) => player.seek(Number(event.currentTarget.value))}
          onKeyDown={(event) =>
            nudge(event, (by) => {
              player.seek(player.time + by * 10);
            })
          }
        />
        {grip("start")}
        {grip("end")}
        <div className="time-words" data-locale={locale} style={roomy}>
          {sung.map((line, k) => {
            const place = places[k];
            if (!place) return null;
            return (
              <button
                key={`${place.i}-${line.text}`}
                type="button"
                className="time-line"
                data-user-content=""
                dir="auto"
                style={{ left: `${(line.at / seconds) * 100}%`, width: `${((line.end - line.at) / seconds) * 100}%` }}
                aria-label={t("{text}, at {time}", { text: line.text, time: exactClock(line.at) })}
                onPointerDown={(event) => {
                  if (tapping) return;
                  drag(
                    event,
                    line.at,
                    (time) => tryOut(move(place.i, time)),
                    (moved) => {
                      if (moved) settle();
                      else {
                        player.seek(line.at);
                        setPanel("words");
                      }
                    },
                  );
                }}
                onKeyDown={(event) => {
                  if (tapping) return;
                  nudge(event, (by) => set(move(place.i, line.at + by), `line-${place.i}`));
                  if (event.key === "Enter") {
                    player.seek(line.at);
                    setPanel("words");
                  }
                }}
              >
                <span>{line.text}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type Street = { left: number; view: number; width: number; tall: number; seconds: number; clip: { start: number; end: number }; times: Float32Array };

/** The part of the street that can be seen, with the times above it and the beats below. */
function street(c: CanvasRenderingContext2D, city: City, { left, view, width, tall, seconds, clip, times }: Street): void {
  const each = width / seconds;
  c.fillStyle = ground;
  c.fillRect(0, 0, view, tall);
  const from = clip.start * each - left;
  const to = clip.end * each - left;
  // The sky over the clip is a little lighter.
  c.fillStyle = "#101a4d";
  c.fillRect(Math.max(0, from), above, Math.min(view, to) - Math.max(0, from), tall - above);
  const [a, b] = [left / width - 0.02, (left + view) / width + 0.02].map((part) => part * city.houses.length);
  const near: City = { ...city, houses: city.houses.slice(Math.max(0, Math.floor(a)), Math.ceil(b)) };
  drawCity(c, near, paint, { x: -left, floor: tall - below, done: clip.end / seconds, from: clip.start / seconds, backs: false });
  c.fillStyle = "#0b1238";
  c.fillRect(0, tall - below, view, below);

  // The times.
  const step = markEvery(each);
  setFont(c, 500, 12, canvasFonts().text);
  c.textAlign = "left";
  c.textBaseline = "middle";
  for (let i = Math.max(0, Math.floor(left / each / step)); i * step <= seconds; i += 1) {
    const x = i * step * each - left;
    if (x > view) break;
    c.fillStyle = "#5f6ca6";
    c.fillRect(x, 3, 1, above - 6);
    c.fillStyle = "#aab4de";
    const text = step < 1 ? fineClock(i * step) : clock(i * step);
    if (x + c.measureText(text).width + 6 < view) c.fillText(text, x + 5, above / 2 + 0.5);
  }

  // The beats, or every fourth or sixteenth where they would touch.
  const gap = times.length > 1 ? ((times[times.length - 1] - times[0]) / (times.length - 1)) * each : 0;
  const every = [1, 2, 4, 8, 16, 32].find((count) => count * gap >= 5) ?? 64;
  for (let i = 0; i < times.length; i += every) {
    const x = times[i] * each - left;
    if (x < -4 || x > view + 4) continue;
    const inside = times[i] >= clip.start - 0.01 && times[i] <= clip.end + 0.01;
    c.fillStyle = inside ? second : mix("#0b1238", second, 0.35);
    c.beginPath();
    c.arc(x, tall - below / 2, 1.8, 0, Math.PI * 2);
    c.fill();
  }
}
