"use client";
import { type RefObject, useEffect, useRef } from "react";
import { player } from "@/sound/player";
import { onFrame, quality, repaint, tick } from "./ticker";

/** For canvases that only show what the page also says in words. */
export const unseen = { "aria-hidden": true } as const;

/** Paints in device pixels. `scale` says how many of them make one CSS pixel. */
export type Paint = (c: CanvasRenderingContext2D, w: number, h: number, scale: number) => void;

/**
 * Keeps a canvas sharp at any size and paints it with the page's clock,
 * but only while it can be seen. `fine` limits the pixels per CSS pixel. With
 * `turn` a small canvas paints every fourth picture only, when it is its turn.
 */
export function useCanvas(paint: Paint, { fine = 2, steady = false, turn }: { fine?: number; steady?: boolean; turn?: number } = {}): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef(paint);
  useEffect(() => {
    now.current = paint;
    repaint();
  });
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    let seen = false;
    let size = { width: 0, height: 0 };
    const draw = () => {
      if (!seen || !size.width || !size.height) return;
      const scale = Math.min(fine, window.devicePixelRatio || 1) * (steady ? 1 : quality);
      const width = Math.max(1, Math.round(size.width * scale));
      const height = Math.max(1, Math.round(size.height * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      now.current(c, width, height, scale);
    };
    const measure = new ResizeObserver(([entry]) => {
      size = { width: entry.contentRect.width, height: entry.contentRect.height };
      // Painting right here keeps a canvas from flickering while it is resized.
      draw();
    });
    const watch = new IntersectionObserver(
      (entries) => {
        // While a page starts, several reports can arrive at once, and only the last one is true.
        seen = entries[entries.length - 1].isIntersecting;
        if (seen) repaint();
      },
      { rootMargin: "120px" },
    );
    measure.observe(canvas);
    watch.observe(canvas);
    const stop = onFrame(() => {
      if (turn === undefined || !player.playing || tick % 4 === turn % 4) draw();
    });
    return () => {
      stop();
      measure.disconnect();
      watch.disconnect();
    };
  }, [fine, steady, turn]);
  return ref;
}
