"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { player } from "@/sound/player";
import { onFrame } from "@/ui/ticker";
import { useCalm } from "@/ui/use-calm";
import { useLocale } from "@/use-locale";
import { roomNow } from "./room";

const rest = 800;
const light = 240;
const heavy = 900;

/** What stays together on a line: words, and in Japanese, which has no spaces, a word with the endings that hang on it. */
function piecesOf(text: string, language: string): string[] {
  if (!/^(ja|zh)/.test(language) || typeof Intl.Segmenter !== "function") return text.split(" ").map((word) => `${word} `);
  const pieces: string[] = [];
  for (const { segment } of new Intl.Segmenter(language, { granularity: "word" }).segment(text)) {
    if (pieces.length && /^[\u3040-\u309f\p{P}]/u.test(segment)) pieces[pieces.length - 1] += segment;
    else pieces.push(segment);
  }
  return pieces;
}

/**
 * The headline, whose letters get heavier with the bass. The weight runs
 * through the line word by word, like a push through a crowd. The lines are
 * broken for the heaviest letters, so nothing below ever moves.
 */
export function Headline({ id }: { id: string }) {
  const locale = useLocale();
  const calm = useCalm();
  const text = t("Give your song a light show");
  const words = piecesOf(text, locale);
  const ref = useRef<HTMLHeadingElement>(null);
  const [breaks, setBreaks] = useState<{ text: string; at: number[] } | null>(null);
  // Fonts for these scripts come in two weights at best, and would only flicker.
  const still = calm || /^(ja|ko|zh)/.test(locale);

  useLayoutEffect(() => {
    const heading = ref.current;
    if (!heading) return;
    const measure = () => {
      heading.dataset.measuring = "";
      heading.style.setProperty("--fit", "1");
      const spans = [...heading.querySelectorAll<HTMLElement>("[data-word]")];
      // A long word of another language makes all of them a little smaller.
      const widest = Math.max(1, ...spans.map((word) => word.getBoundingClientRect().width));
      heading.style.setProperty("--fit", String(Math.min(1, Math.floor((heading.clientWidth / widest) * 100) / 100)));
      const tops = spans.map((word) => word.offsetTop);
      delete heading.dataset.measuring;
      const at = tops.flatMap((top, i) => (i && top > tops[i - 1] + 4 ? [i] : []));
      setBreaks((before) => (before?.text === text && before.at.join() === at.join() ? before : { text, at }));
    };
    measure();
    void document.fonts.ready.then(measure);
    const watch = new ResizeObserver(measure);
    if (heading.parentElement) watch.observe(heading.parentElement);
    return () => watch.disconnect();
  }, [text]);

  useEffect(() => {
    const heading = ref.current;
    if (!heading || still) return;
    let weights: number[] = [];
    const paint = () => {
      const { song, on } = roomNow();
      const spans = heading.querySelectorAll<HTMLElement>("[data-word]");
      if (weights.length !== spans.length) weights = Array.from(spans, () => 0);
      for (const [i, span] of spans.entries()) {
        const loud = song && on && player.playing ? song.ear.bass(player.time - i * 0.045) : -1;
        const weight = loud < 0 ? rest : Math.round((light + (heavy - light) * Math.min(1, loud * 1.18) ** 1.5) / 5) * 5;
        if (weights[i] === weight) continue;
        weights[i] = weight;
        span.style.fontWeight = String(weight);
      }
    };
    const stop = onFrame(paint);
    return () => {
      stop();
      for (const span of heading.querySelectorAll<HTMLElement>("[data-word]")) span.style.removeProperty("font-weight");
    };
  }, [still]);

  const at = breaks?.text === text ? breaks.at : [];
  const lines = [0, ...at].map((from, i, starts) => words.slice(from, starts[i + 1]));
  let count = 0;
  return (
    <h1 id={id} ref={ref} className="headline" translate="no" data-set={breaks ? "" : undefined}>
      {lines.map((line) => {
        const first = count;
        count += line.length;
        return (
          <span key={first} className="headline-line">
            {line.map((word, i) => (
              // The words of a sentence have no other name than their place.
              // biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells two equal words apart
              <span key={i} data-word="">
                {word}
              </span>
            ))}
          </span>
        );
      })}
    </h1>
  );
}
