"use client";
import { t } from "@/i18n";
import { player } from "@/sound/player";
import { strongest } from "@/sound/strongest";
import { keepArrows } from "@/ui/keep-arrows";
import { useLocale } from "@/use-locale";
import { type ShapeName, shapeNames, shapes } from "@/video/formats";
import { useDesk } from "../desk";
import { Group, Slider, TimeField } from "../fields";
import { type Clip, fitClip, shortest } from "../project";

export const shapeLabel = (shape: ShapeName): string => (shape === "wide" ? t("Wide") : shape === "square" ? t("Square") : shape === "tall" ? t("Tall") : t("Portrait"));
const lengths = [15, 30, 60];

export function ClipPanel() {
  useLocale();
  const { project, clip, seconds, song, set } = useDesk();
  const change = (part: Partial<Clip>, held: "start" | "end" = "end", label?: string) => set((now) => ({ ...now, clip: fitClip({ ...clip, ...part }, seconds, held) }), label);
  const length = clip.end - clip.start;
  const whole = clip.start === 0 && clip.end >= seconds;
  const show = (start: number) => {
    if (!player.playing) player.seek(start);
  };
  return (
    <>
      <Group title={t("Shape")}>
        <fieldset className="shapes">
          <legend className="hidden" translate="no">
            {t("Shape")}
          </legend>
          {shapeNames.map((shape) => (
            <label key={shape}>
              <input type="radio" name="shape" checked={project.shape === shape} onChange={() => set((now) => ({ ...now, shape }))} onKeyDown={keepArrows} />
              <i style={{ aspectRatio: `${shapes[shape][0]} / ${shapes[shape][1]}` }} aria-hidden="true" />
              <span translate="no">
                {shapeLabel(shape)} <bdi>{shapes[shape].join(":")}</bdi>
              </span>
            </label>
          ))}
        </fieldset>
      </Group>
      <Group title={t("Part of the song")}>
        <div className="times">
          <TimeField label={t("Start")} value={clip.start} max={seconds - shortest} onChange={(start) => change({ start }, "start", "clip-start")} />
          <TimeField label={t("End")} value={clip.end} min={shortest} max={seconds} onChange={(end) => change({ end }, "end", "clip-end")} />
          <TimeField label={t("Length")} value={length} min={shortest} max={seconds - clip.start} onChange={(next) => change({ end: clip.start + next }, "end", "clip-length")} />
        </div>
        <div className="buttons">
          <button type="button" className="chip" onClick={() => change({ start: player.time }, "start")} disabled={!song}>
            {t("Start here")}
          </button>
          <button type="button" className="chip" onClick={() => change({ end: player.time }, "end")} disabled={!song}>
            {t("End here")}
          </button>
          <button type="button" className="chip" aria-pressed={whole} onClick={() => change({ start: 0, end: seconds })}>
            {t("Whole song")}
          </button>
          {lengths
            .filter((count) => count < seconds - 1)
            .map((count) => (
              <button
                key={count}
                type="button"
                className="chip"
                disabled={!song}
                onClick={() => {
                  if (!song) return;
                  const best = strongest(song.analysis, count);
                  change(best);
                  show(best.start);
                }}
              >
                {t("Best {count} seconds", { count })}
              </button>
            ))}
        </div>
        <p className="hint">{t("The best part is the loudest one. It starts on a beat.")}</p>
      </Group>
      <Group title={t("Fades")}>
        <Slider label={t("Fade in")} value={clip.fadeIn} min={0} max={Math.min(10, Math.floor(length * 5) / 10)} step={0.1} unit="s" onChange={(fadeIn) => change({ fadeIn }, "end", "fade-in")} />
        <Slider label={t("Fade out")} value={clip.fadeOut} min={0} max={Math.min(10, Math.floor(length * 5) / 10)} step={0.1} unit="s" onChange={(fadeOut) => change({ fadeOut }, "end", "fade-out")} />
      </Group>
    </>
  );
}
