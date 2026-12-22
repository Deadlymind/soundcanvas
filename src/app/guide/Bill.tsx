"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type Song, hand, sample } from "@/sound/booth";
import { firstLook, type StyleName, styleNames } from "@/show/look";
import { showName, showNote } from "@/show/names";
import { sampleNotes } from "@/show/notes";
import { sceneOf } from "@/show/scene";
import { drawShow } from "@/show/show";
import { canvasFonts, wakeFonts } from "@/ui/fonts";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";

/** The eight shows, each at the same moment of the sample song. */
export function Bill() {
  useLocale();
  const [song, setSong] = useState<Song>();
  useEffect(() => {
    let active = true;
    wakeFonts();
    sample().then(
      (ready) => active && setSong(ready),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  return (
    <ul>
      {styleNames.map((style) => (
        <li key={style}>
          <Act style={style} song={song} />
        </li>
      ))}
    </ul>
  );
}

function Act({ style, song }: { style: StyleName; song?: Song }) {
  const look = useMemo(() => ({ ...firstLook, style, detail: 72, beat: { ...firstLook.beat, effect: "none" as const } }), [style]);
  const canvas = useCanvas((c, w, h) => drawShow(c, w, h, sceneOf(song ?? sampleNotes(), look, { fonts: canvasFonts(), bare: true }), 28.62), { steady: true });
  return (
    <Link href={`/editor/?show=${style}`} prefetch={false} onClick={() => hand({ style })}>
      <canvas ref={canvas} {...unseen} />
      <strong translate="no">{showName(style)}</strong>
      <span translate="no">{showNote(style)}</span>
    </Link>
  );
}
