"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { hand, sample, sampleIfReady } from "@/sound/booth";
import { player } from "@/sound/player";
import { palettes } from "@/show/colour";
import { firstLook, type Look, wordStyles } from "@/show/look";
import { sampleLines } from "@/show/sample-words";
import { wordStyleName } from "@/show/names";
import { sampleNotes } from "@/show/notes";
import { sampleMoment, sceneOf } from "@/show/scene";
import { drawShow } from "@/show/show";
import { lineAt, singingTimes, sung, timedOf } from "@/show/words";
import { canvasFonts } from "@/ui/fonts";
import { keepArrows } from "@/ui/keep-arrows";
import { onFrame } from "@/ui/ticker";
import { clock } from "@/ui/time";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import { heardNow, lightsOn, momentNow, roomNow, seat, useRoom } from "./room";

const looks = Object.fromEntries(
  wordStyles.map((style) => [
    style,
    { ...firstLook, style: "columns", detail: 60, credits: "hidden", dust: false, beat: { ...firstLook.beat, effect: "none" }, words: { style, size: style === "single" ? 95 : 110, place: style === "follow" ? "bottom" : "middle" }, colours: palettes.Midnight } satisfies Look,
  ]),
) as Record<Look["words"]["style"], Look>;

/** The words of the sample song. A click on a line sings it. */
export function SingAlong() {
  const locale = useLocale();
  const { song } = useRoom();
  const [style, setStyle] = useState<Look["words"]["style"]>("follow");
  const list = useRef<HTMLOListElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words are translated, so they change with the language
  const lines = useMemo(() => singingTimes(timedOf(sampleLines())), [locale]);
  const own = Boolean(song && !song.sample);

  const canvas = useCanvas((c, w, h) => {
    // An own song has no words yet, so the sample goes on singing here.
    const heard = own ? (sampleIfReady() ?? sampleNotes()) : heardNow();
    drawShow(c, w, h, sceneOf(heard, looks[style], { fonts: canvasFonts(), lines }), own ? sampleMoment : momentNow());
  });

  // The list lights up with the song, word by word.
  useEffect(() => {
    let line = -2;
    let words = -1;
    return onFrame(() => {
      const now = roomNow();
      const singing = now.on && now.song?.sample === true;
      const at = singing ? lineAt(lines, player.time) : -1;
      const current = at >= 0 && player.time < lines[at].end + 0.4 ? at : -1;
      const done = current < 0 ? 0 : lines[current].units.filter((_, k) => sung(lines[current], k, player.time) > 0).length;
      if (current === line && done === words) return;
      const items = list.current?.querySelectorAll<HTMLElement>("li");
      if (!items) return;
      for (const [i, item] of items.entries()) {
        item.toggleAttribute("data-now", i === current);
        for (const [k, word] of item.querySelectorAll("[data-unit]").entries()) word.toggleAttribute("data-lit", i === current && k < done);
      }
      line = current;
      words = done;
    });
  }, [lines]);

  /** Jumps to a line. An own song has other words, so the sample comes back for this. */
  const sing = async (at: number) => {
    player.unlock();
    if (own) {
      const back = await sample();
      player.pause();
      seat(back);
    }
    void lightsOn(Math.max(0, at - 0.15));
  };

  return (
    <section className="sing" aria-labelledby="sing">
      <div className="sing-text">
        <h2 id="sing">Your words, on time</h2>
        <p>Paste the text, play the song and tap once for every line. An .lrc or .srt file works too. The words go into the video in one of three ways.</p>
        <ol className="sing-lines" ref={list}>
          {lines.map((line) => (
            <li key={line.at}>
              <button type="button" onClick={() => void sing(line.at)} translate="no">
                <span className="sing-clock">{clock(line.at)}</span>
                <span>
                  {line.units.map((unit, k) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells two equal words apart
                    <span key={k} data-unit="">
                      {line.spaced ? `${unit} ` : unit}
                    </span>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="sing-screen">
        <canvas ref={canvas} {...unseen} />
        <fieldset className="choice">
          <legend className="hidden">How the words look</legend>
          {wordStyles.map((name) => (
            <label key={name}>
              <input type="radio" name="sing-style" value={name} checked={style === name} onChange={() => setStyle(name)} onKeyDown={keepArrows} />
              <span translate="no">{wordStyleName(name)}</span>
            </label>
          ))}
        </fieldset>
        <Link className="button button-dark" href="/editor/?panel=words" prefetch={false} onClick={() => hand({ song, time: player.time })}>
          Add your words in the editor
        </Link>
      </div>
    </section>
  );
}
