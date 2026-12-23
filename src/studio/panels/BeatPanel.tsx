"use client";
import { t } from "@/i18n";
import { player } from "@/sound/player";
import { mix, palettes } from "@/show/colour";
import { flashesOf, heldBack } from "@/show/flash";
import { effects, everies, limits, type Look } from "@/show/look";
import { type Beats, firstOf } from "@/sound/beat";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import { useDesk } from "../desk";
import { Choice, Group, Slider } from "../fields";

const effectLabel = (effect: Look["beat"]["effect"]) => (effect === "none" ? t("Off") : effect === "zoom" ? t("Zoom") : effect === "flash" ? t("Flash") : t("Zoom and flash"));
const everyLabel = (every: Look["beat"]["every"]) => ({ 1: t("Every beat"), 2: t("Every second beat"), 3: t("Every third beat"), 4: t("Every fourth beat") })[every];

function tempoLabel(beats?: Beats): string {
  if (!beats?.tempo) return t("Listening for the beat");
  return beats.range ? t("From {low} to {high} beats a minute", { low: beats.range[0], high: beats.range[1] }) : t("{count} beats a minute", { count: Math.round(beats.tempo) });
}

export function BeatPanel() {
  useLocale();
  const { project, look, song, beats, clip, set, setLook } = useDesk();
  const { beat } = look;
  const change = (part: Partial<Look["beat"]>, label?: string) => setLook({ beat: { ...beat, ...part } }, label);
  const off = beat.effect === "none";
  const heard = song?.analysis.beats.tempo ?? 0;
  const flashes = beat.effect === "flash" || beat.effect === "both";
  const calmed = flashes && beats ? heldBack(beats, beat.every, clip) : false;
  return (
    <>
      <Group title={t("The beat")}>
        {song && !heard ? (
          <p className="note">{t("There is no steady beat in this song. The show still moves with its tones and its loudness.")}</p>
        ) : (
          <>
            <Lamps />
            <p className="tempo" translate="no">
              {tempoLabel(beats)}
            </p>
            <Choice
              label={t("If you would tap slower or faster")}
              value={project.pace}
              options={[
                { value: 0.5, label: t("Half") },
                { value: 1, label: t("As heard") },
                { value: 2, label: t("Double") },
              ]}
              onChange={(pace) => set((now) => ({ ...now, pace }))}
            />
          </>
        )}
      </Group>
      <Group title={t("What the beat does")}>
        <Choice label={t("Effect")} hideLabel value={beat.effect} options={effects.map((effect) => ({ value: effect, label: effectLabel(effect) }))} onChange={(effect) => change({ effect })} />
        <Slider label={t("Strength")} value={beat.strength} min={limits.strength[0]} max={limits.strength[1]} unit="%" disabled={off} onChange={(strength) => change({ strength }, "strength")} />
        {off ? <p className="hint">{t("Choose zoom or flash to set how strong it is.")}</p> : <Choice label={t("How often")} value={beat.every} options={everies.map((every) => ({ value: every, label: everyLabel(every) }))} onChange={(every) => change({ every })} />}
        {flashes ? <p className="hint">{calmed ? t("The beats are so close that not all of them flash: more than two flashes a second can harm people with epilepsy.") : t("This flash never comes more than twice a second, because faster ones can harm people with epilepsy.")}</p> : null}
      </Group>
    </>
  );
}

const [, main, second, light] = palettes.Midnight;
const ground = "#070c27";

/** The next beats walk past a line. Those that will do something are larger and brighter. */
function Lamps() {
  const { beats, look, clip } = useDesk();
  const { effect, every } = look.beat;
  const canvas = useCanvas((c, w, h) => {
    const first = beats ? firstOf(beats, every) : 0;
    const flashing = beats && (effect === "flash" || effect === "both") ? flashesOf(beats, every, clip).beats : undefined;
    const zooms = effect === "zoom" || effect === "both";
    const now = player.time;
    const span = 5;
    const place = w * 0.3;
    const each = w / span;
    const unit = h / 64;
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    c.fillStyle = mix(ground, main, 0.3);
    c.fillRect(0, h / 2 - unit, w, 2 * unit);
    for (const [i, at] of beats?.times.entries() ?? []) {
      const x = place + (at - now) * each;
      if (x < -30 * unit || x > w + 30 * unit) continue;
      const acts = (zooms && i >= first && (i - first) % every === 0) || Boolean(flashing?.has(i));
      const since = now - at;
      const r = (4 + (beats?.force[i] ?? 0) * 6 + (acts ? 5 : 0)) * unit;
      c.fillStyle = acts ? (since < 0 ? mix(ground, second, 0.62) : second) : mix(ground, main, since < 0 ? 0.42 : 0.6);
      c.beginPath();
      c.arc(x, h / 2, r, 0, Math.PI * 2);
      c.fill();
      if (acts && since >= 0 && since < 0.24) {
        c.fillStyle = light;
        c.beginPath();
        c.arc(x, h / 2, r * (1.3 - since * 2), 0, Math.PI * 2);
        c.fill();
      }
    }
    c.fillStyle = "#ffffff";
    c.fillRect(place - unit, 0, 2 * unit, h);
  });
  return <canvas ref={canvas} className="lamps" {...unseen} />;
}
