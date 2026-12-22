// The way through the street: closer and further away, along with the lamp, and under a finger at its edge.
import { type PointerEvent, type Ref, type RefObject, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { player } from "@/sound/player";
import { onFrame, repaint } from "@/ui/ticker";
import { fineClock } from "@/ui/time";

export type Zoom = { by: (factor: number) => void };

export function useStreet(scroller: RefObject<HTMLElement | null>, seek: RefObject<HTMLInputElement | null>, seconds: number, zoomer: Ref<Zoom>) {
  const [zoom, setZoom] = useState(1);
  /** When somebody last looked around in the street. */
  const looked = useRef(0);
  const look = useCallback(() => {
    looked.current = performance.now();
  }, []);
  /** Where the pointer holds the lamp: 0 to 1 of the part that can be seen. */
  const held = useRef<number | null>(null);
  const pulled = useRef(0);
  /** A handle or a line is being dragged, so the street has to lie still. */
  const dragging = useRef(false);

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
  }, [scroller, seek, seconds]);

  /** For the slider that seeks: remembers where it is held. */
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
      look();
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
    look();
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
      look();
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = area.getBoundingClientRect();
      wheel.current(Math.exp(-event.deltaY * 0.0035), (event.clientX - box.left) / box.width);
    };
    area.addEventListener("wheel", roll, { passive: false });
    return () => area.removeEventListener("wheel", roll);
  }, [scroller, look]);

  return { zoom, hold, look, dragging };
}
