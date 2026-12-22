"use client";
import Link from "next/link";
import { useMemo } from "react";
import { t } from "@/i18n";
import { hand } from "@/sound/booth";
import { player } from "@/sound/player";
import { palettes } from "@/show/colour";
import { firstLook, type Look, type StyleName } from "@/show/look";
import { sampleLines } from "@/show/sample-words";
import { goodMoment, sceneOf } from "@/show/scene";
import { drawShow } from "@/show/show";
import { singingTimes, timedOf } from "@/show/words";
import { canvasFonts } from "@/ui/fonts";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import type { ShapeName } from "@/video/formats";
import { useRoom } from "./room";

export function shapeLabel(shape: ShapeName): string {
  switch (shape) {
    case "wide":
      return t("Wide, 16:9");
    case "square":
      return t("Square, 1:1");
    case "tall":
      return t("Tall, 9:16");
    case "portrait":
      return t("Portrait, 4:5");
  }
}

const none = { effect: "none", strength: 50, every: 1 } as const;
/** Who lives where: everybody has another taste. */
const rooms: { shape: ShapeName; look: Look }[] = [
  { shape: "wide", look: { ...firstLook, style: "terrain", colours: palettes.Ultraviolet, detail: 72, beat: none, words: { style: "single", size: 80, place: "top" } } },
  { shape: "tall", look: { ...firstLook, style: "orbit", beat: none, words: { style: "single", size: 100, place: "bottom" } } },
  { shape: "square", look: { ...firstLook, style: "record", colours: palettes.Tangerine, beat: none, credits: "hidden" } },
  { shape: "portrait", look: { ...firstLook, style: "letters", colours: palettes.Lagoon, beat: none, credits: "hidden" } },
];

/** The four picture sizes, as four windows of a house at night. */
export function Windows() {
  useLocale();
  return (
    <section className="house" aria-labelledby="house">
      <div className="house-head">
        <h2 id="house">Every window is a stage</h2>
        <p>Wide for screens, square and portrait for feeds, tall for phones. Pick a window to begin in that shape. You can change it at any time.</p>
      </div>
      <div className="house-front">
        {rooms.map(({ shape, look }) => (
          <Pane key={shape} shape={shape} look={look} />
        ))}
        <Link className="house-door" href="/editor/" prefetch={false}>
          Open the editor
        </Link>
      </div>
    </section>
  );
}

function Pane({ shape, look }: { shape: ShapeName; look: Look }) {
  const locale = useLocale();
  const { song, on } = useRoom();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words are translated, so they change with the language
  const lines = useMemo(() => (!song || song.sample ? singingTimes(timedOf(sampleLines())) : []), [song, locale]);
  const canvas = useCanvas(
    (c, w, h) => {
      const time = on && player.loaded ? player.time : song ? goodMoment(song) : 0;
      drawShow(c, w, h, sceneOf(song, look, { fonts: canvasFonts(), lines }), time);
    },
    { fine: 1.5 },
  );
  const style: StyleName = look.style;
  return (
    <Link className={`house-window house-${shape}`} href={`/editor/?show=${style}&shape=${shape}`} prefetch={false} onClick={() => hand({ song, style, shape, time: player.time, playing: player.playing })}>
      <canvas ref={canvas} {...unseen} />
      <span translate="no">{shapeLabel(shape)}</span>
    </Link>
  );
}
