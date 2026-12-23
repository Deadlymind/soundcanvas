"use client";
import { t } from "@/i18n";
import { shapeName } from "@/show/names";
import { choiceKeys } from "@/ui/keys";
import { useLocale } from "@/use-locale";
import { shapeNames, shapes } from "@/video/formats";
import { cutHere, takeBest } from "../cut";
import { useDesk } from "../desk";
import { Group, Slider, TimeField } from "../fields";
import { type Clip, fitClip, shortest } from "../project";

const lengths = [15, 30, 60];

export function ClipPanel() {
  useLocale();
  const desk = useDesk();
  const { project, clip, seconds, song, set } = desk;
  const change = (part: Partial<Clip>, held: "start" | "end" = "end", label?: string) => set((now) => ({ ...now, clip: fitClip({ ...clip, ...part }, seconds, held) }), label);
  const length = clip.end - clip.start;
  const whole = clip.start === 0 && clip.end >= seconds;
  const least = Math.min(shortest, seconds);
  return (
    <>
      <Group title={t("Shape")}>
        <fieldset className="shapes">
          <legend className="hidden" translate="no">
            {t("Shape")}
          </legend>
          {shapeNames.map((shape) => (
            <label key={shape}>
              <input type="radio" name="shape" checked={project.shape === shape} onChange={() => set((now) => ({ ...now, shape }))} onKeyDown={choiceKeys} />
              <i style={{ aspectRatio: `${shapes[shape][0]} / ${shapes[shape][1]}` }} aria-hidden="true" />
              <span translate="no">
                {shapeName(shape)} <bdi>{shapes[shape].join(":")}</bdi>
              </span>
            </label>
          ))}
        </fieldset>
      </Group>
      <Group title={t("Part of the song")}>
        <div className="times">
          <TimeField label={t("Start")} value={clip.start} max={seconds - least} onChange={(start) => change({ start }, "start", "clip-start")} />
          <TimeField label={t("End")} value={clip.end} min={least} max={seconds} onChange={(end) => change({ end }, "end", "clip-end")} />
          <TimeField label={t("Length")} value={length} min={least} max={seconds - clip.start} onChange={(next) => change({ end: clip.start + next }, "end", "clip-length")} />
        </div>
        <div className="buttons">
          <button type="button" className="chip" onClick={() => cutHere(desk, "start")} disabled={!song}>
            {t("Start here")}
          </button>
          <button type="button" className="chip" onClick={() => cutHere(desk, "end")} disabled={!song}>
            {t("End here")}
          </button>
          <button type="button" className="chip" aria-pressed={whole} onClick={() => change({ start: 0, end: seconds })}>
            {t("Whole song")}
          </button>
          {lengths
            .filter((count) => count < seconds - 1)
            .map((count) => (
              <button key={count} type="button" className="chip" disabled={!song} onClick={() => takeBest(desk, count)}>
                {t("Best {count} seconds", { count })}
              </button>
            ))}
        </div>
        <p className="hint">{song && !song.analysis.beats.times.length ? t("The best part is the loudest one.") : t("The best part is the loudest one. It starts on a beat.")}</p>
      </Group>
      <Group title={t("Fades")}>
        <Slider label={t("Fade in")} value={clip.fadeIn} min={0} max={Math.min(10, Math.floor(length * 5) / 10)} step={0.1} unit="s" onChange={(fadeIn) => change({ fadeIn }, "end", "fade-in")} />
        <Slider label={t("Fade out")} value={clip.fadeOut} min={0} max={Math.min(10, Math.floor(length * 5) / 10)} step={0.1} unit="s" onChange={(fadeOut) => change({ fadeOut }, "end", "fade-out")} />
      </Group>
    </>
  );
}
