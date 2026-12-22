"use client";
import { useMemo } from "react";
import { t } from "@/i18n";
import { player } from "@/sound/player";
import { type StyleName, styleNames } from "@/show/look";
import { showName } from "@/show/names";
import { goodMoment, sceneOf } from "@/show/scene";
import { drawShow } from "@/show/show";
import { canvasFonts } from "@/ui/fonts";
import { keepArrows } from "@/ui/keep-arrows";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import { useDesk } from "./desk";

/** The eight shows, small but real: all of them move with the song in the colours of the project. */
export function Shows() {
  useLocale();
  return (
    <fieldset className="shows">
      <legend className="hidden" translate="no">
        {t("Show")}
      </legend>
      {styleNames.map((style, i) => (
        <Show key={style} style={style} turn={i} />
      ))}
    </fieldset>
  );
}

function Show({ style, turn }: { style: StyleName; turn: number }) {
  const { look, setLook, heard, title } = useDesk();
  const small = useMemo(() => ({ ...look, style, detail: Math.min(48, look.detail), dust: false, beat: { ...look.beat, effect: "none" as const } }), [look, style]);
  const canvas = useCanvas(
    (c, w, h) => {
      // Before the song has started, all of them show its best moment.
      const time = player.playing || player.time > 0 || !heard ? player.time : goodMoment(heard);
      drawShow(c, w, h, sceneOf(heard, small, { fonts: canvasFonts(), bare: true, title }), time);
    },
    { fine: 1.5, turn },
  );
  return (
    <label className="shows-one">
      <input type="radio" name="show" value={style} checked={look.style === style} onChange={() => setLook({ style })} onKeyDown={keepArrows} />
      <canvas ref={canvas} {...unseen} />
      <span translate="no">{showName(style)}</span>
    </label>
  );
}
