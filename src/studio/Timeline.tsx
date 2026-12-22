"use client";
// The whole song as a street at night. The lit part goes into the video. Its
// ends are dragged, and the words lie on the pavement, where they can be moved.
import { type KeyboardEvent, type PointerEvent, useMemo, useRef } from "react";
import { t } from "@/i18n";
import { player } from "@/sound/player";
import { type City, planCity, sketchOf, unpackSketch } from "@/show/city";
import { sampleTown } from "@/show/sample-town";
import { moveLine } from "@/show/words";
import { repaint } from "@/ui/ticker";
import { clock, exactClock } from "@/ui/time";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import { useDesk } from "./desk";
import { fitClip, type Project } from "./project";
import { above, below, dark, drawLamp, drawStreet } from "./street";
import { useStreet, type Zoom } from "./use-street";

export function Timeline({ zoomer }: { zoomer: React.Ref<Zoom> }) {
  const locale = useLocale();
  const { song, heard, seconds, clip, beats, sung, lines, set, tryOut, settle, tapping, setPanel } = useDesk();
  const scroller = useRef<HTMLDivElement>(null);
  const seek = useRef<HTMLInputElement>(null);
  const layer = useRef<{ canvas: HTMLCanvasElement; made: readonly unknown[] } | null>(null);
  const plan = useRef<{ city: City; made: readonly unknown[] } | null>(null);
  const { zoom, hold, look, dragging } = useStreet(scroller, seek, seconds, zoomer);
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
        drawStreet(s, city, { left, view: w / scale, width, tall, seconds, clip, times: beats?.times ?? new Float32Array(0) });
        layer.current = { canvas: sheet, made: wanted };
      }
      c.clearRect(0, 0, w, h);
      c.drawImage(layer.current.canvas, 0, 0);
      drawLamp(c, ((player.time / seconds) * width - left) * scale, h, scale);
    },
    { steady: true },
  );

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
    /** The picture shows the new first or last moment. */
    const show = (time: number) => {
      if (!player.playing) player.seek(fitClip({ ...clip, [side]: time }, seconds, side)[side]);
    };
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
              show(time);
            },
            (moved) => {
              if (moved) settle();
              else player.seek(side === "start" ? value : Math.max(clip.start, value - 1));
            },
          )
        }
        onKeyDown={(event) =>
          nudge(event, (by) => {
            set(moveTo(value + by), side);
            show(value + by);
          })
        }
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
      onPointerDown={look}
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
