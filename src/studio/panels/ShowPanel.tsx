"use client";
import { Trash2 } from "lucide-react";
import { type FormEvent, useId, useMemo, useState } from "react";
import { t } from "@/i18n";
import { save, toast } from "@/kit";
import { coloursFrom } from "@/show/backdrop";
import { type Colours, contrast, paletteNames, palettes } from "@/show/colour";
import { creditPlaces, limits, type Look, looksFile, type NamedLook, paletteOf, readyLooks, sameLook } from "@/show/look";
import { showNote } from "@/show/names";
import { goodMoment, sceneOf } from "@/show/scene";
import { drawShow } from "@/show/show";
import { canvasFonts } from "@/ui/fonts";
import { keepArrows } from "@/ui/keep-arrows";
import { lookKinds, pickFile } from "@/ui/pick-file";
import { unseen, useCanvas } from "@/ui/use-canvas";
import { useLocale } from "@/use-locale";
import { useDesk } from "../desk";
import { Choice, Group, Slider, Switch, TextField } from "../fields";
import { shelve, unshelve, useShelf } from "../shelf";

const paletteLabel = (name: keyof typeof palettes): string =>
  ({ Midnight: t("Midnight"), Ultraviolet: t("Ultraviolet"), Tangerine: t("Tangerine"), Lagoon: t("Lagoon"), Mono: t("Mono"), Matinee: t("Matinee") })[name];
const colourLabels = () => [t("Background"), t("Main colour"), t("Second colour"), t("Light")];

export function ShowPanel() {
  useLocale();
  const { project, look, set, setLook, title, artist, picture } = useDesk();
  const own = !paletteOf(look.colours);
  const faint = contrast(look.colours[1], look.colours[0]) < 1.7;
  return (
    <>
      <p className="note" translate="no">
        {showNote(look.style)}
      </p>
      <Group title={t("Colours")}>
        <fieldset className="swatches">
          <legend className="hidden" translate="no">
            {t("Palette")}
          </legend>
          {paletteNames.map((name) => (
            <label key={name} title={paletteLabel(name)}>
              <input type="radio" name="palette" checked={paletteOf(look.colours) === name} onChange={() => setLook({ colours: palettes[name] })} onKeyDown={keepArrows} />
              <Swatch colours={palettes[name]} />
              <span className="hidden" translate="no">
                {paletteLabel(name)}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="colours">
          {colourLabels().map((label, i) => (
            <ColourField
              key={label}
              label={label}
              value={look.colours[i]}
              onChange={(colour) => setLook({ colours: look.colours.map((old, k) => (k === i ? colour : old)) as unknown as Colours }, `colour-${i}`)}
            />
          ))}
        </div>
        {faint ? <p className="hint">{t("The main colour is close to the background, so the show is hard to see.")}</p> : null}
        {picture ? (
          <button type="button" className="textbutton" onClick={() => setLook({ colours: coloursFrom(picture) })}>
            {t("Take the colours from your picture")}
          </button>
        ) : null}
        {own ? (
          <button type="button" className="textbutton" onClick={() => setLook({ colours: palettes.Midnight })}>
            {t("Back to Midnight")}
          </button>
        ) : null}
      </Group>
      <Group title={t("Movement")}>
        <Slider label={t("Sensitivity")} value={look.gain} min={limits.gain[0]} max={limits.gain[1]} unit="%" onChange={(gain) => setLook({ gain }, "gain")} />
        <Slider label={t("Detail")} value={look.detail} min={limits.detail[0]} max={limits.detail[1]} onChange={(detail) => setLook({ detail }, "detail")} />
        <Switch label={t("Drifting particles")} checked={look.dust} onChange={(dust) => setLook({ dust })} />
      </Group>
      <Group title={t("Title")}>
        <TextField label={t("Song title")} value={title} most={80} onChange={(next) => set((now) => ({ ...now, title: next }), "title")} />
        <TextField label={t("Artist")} value={artist} most={80} onChange={(next) => set((now) => ({ ...now, artist: next }), "artist")} />
        <Choice
          label={t("Where the title stands")}
          value={look.credits}
          options={creditPlaces.map((place) => ({ value: place, label: place === "corner" ? t("Corner") : place === "centre" ? t("Centre") : t("Hidden") }))}
          onChange={(credits) => setLook({ credits })}
        />
        {project.title !== undefined || project.artist !== undefined ? (
          <button type="button" className="textbutton" onClick={() => set(({ title: _, artist: __, ...rest }) => rest)}>
            {t("Use the names from the song")}
          </button>
        ) : null}
      </Group>
      <Looks />
    </>
  );
}

function Swatch({ colours: [ground, ...lamps] }: { colours: Colours }) {
  return (
    <span className="swatch" style={{ background: ground }} aria-hidden="true">
      {lamps.map((lamp) => (
        <i key={lamp} style={{ background: lamp }} />
      ))}
    </span>
  );
}

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (colour: string) => void }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="colour">
      <input id={id} type="color" value={value} onChange={(event) => onChange(event.currentTarget.value)} />
      <label htmlFor={id} translate="no">
        {label}
      </label>
      <input
        type="text"
        dir="ltr"
        aria-label={t("{name} as a hex value", { name: label })}
        spellCheck={false}
        autoComplete="off"
        maxLength={12}
        value={text ?? value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          const raw = event.currentTarget.value.trim();
          setText(raw);
          const hex = /^#?([0-9a-f]{6})$/i.exec(raw)?.[1];
          if (hex) onChange(`#${hex.toLowerCase()}`);
        }}
        onBlur={() => {
          // "#fa0" is short for "#ffaa00".
          const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text ?? "");
          if (short) onChange(`#${short.slice(1).map((one) => one + one).join("").toLowerCase()}`);
          setText(null);
        }}
      />
    </div>
  );
}

const readyName = (name: string): string =>
  ({
    "Night show": t("Night show"),
    "New Year on the roof": t("New Year on the roof"),
    "Night drive": t("Night drive"),
    "Neon sign": t("Neon sign"),
    "Slow record": t("Slow record"),
    Matinee: t("Matinee"),
    "Heat haze": t("Heat haze"),
    "Test lab": t("Test lab"),
  })[name] ?? name;

function Looks() {
  useLocale();
  const shelf = useShelf();
  const { look } = useDesk();
  const [name, setName] = useState("");
  const id = useId();
  const keep = (event: FormEvent) => {
    event.preventDefault();
    const wanted = name.trim().slice(0, 60) || t("My look");
    shelve(wanted, look);
    setName("");
    toast.success(t("Kept the look {name}", { name: wanted }), { id: "look" });
  };
  return (
    <Group title={t("Looks")} note={t("A look is everything about the show except the song, the words and the picture.")}>
      <ul className="looks">
        {shelf.map((one) => (
          <li key={`own-${one.name}`}>
            <LookButton one={one} label={one.name} own />
            <button
              type="button"
              className="knob looks-remove"
              aria-label={t("Delete the look {name}", { name: one.name })}
              onClick={() => {
                const back = unshelve(one.name);
                toast(t("Deleted the look {name}", { name: one.name }), { id: "look", action: { label: t("Undo"), onClick: back } });
              }}
            >
              <Trash2 aria-hidden="true" size={18} />
            </button>
          </li>
        ))}
        {readyLooks.map((one) => (
          <li key={one.name}>
            <LookButton one={one} label={readyName(one.name)} />
          </li>
        ))}
      </ul>
      <form className="keep" onSubmit={keep}>
        <label htmlFor={id} translate="no">
          {t("Keep this look as")}
        </label>
        <input id={id} type="text" dir="auto" maxLength={60} value={name} placeholder={t("My look")} data-user-content="" onChange={(event) => setName(event.currentTarget.value)} />
        <button type="submit" className="button button-quiet">
          {t("Keep")}
        </button>
      </form>
      <div className="textbuttons">
        <button type="button" className="textbutton" onClick={() => save(new Blob([looksFile(shelf.length ? shelf : [{ name: t("My look"), look }])], { type: "application/json" }), "soundcanvas-looks.json")}>
          {shelf.length ? t("Save my looks as a file") : t("Save this look as a file")}
        </button>
        <OpenLooks />
      </div>
    </Group>
  );
}

function OpenLooks() {
  const { openLooks } = useDesk();
  return (
    <button type="button" className="textbutton" onClick={() => pickFile(lookKinds, (file) => void openLooks(file))}>
      {t("Open a file with looks")}
    </button>
  );
}

function LookButton({ one, label, own = false }: { one: NamedLook; label: string; own?: boolean }) {
  const { look, setLook, heard, title } = useDesk();
  const still = useMemo<Look>(() => ({ ...one.look, detail: Math.min(48, one.look.detail), beat: { ...one.look.beat, effect: "none" } }), [one]);
  // It stands still while the song plays: eight more moving pictures would be too much for eye and device.
  const canvas = useCanvas((c, w, h) => drawShow(c, w, h, sceneOf(heard, still, { fonts: canvasFonts(), bare: true, title }), heard ? goodMoment(heard) : 0), { fine: 1.5, turn: -1 });
  return (
    <button type="button" className="look" aria-pressed={sameLook(look, one.look)} onClick={() => setLook(one.look)}>
      <canvas ref={canvas} {...unseen} />
      <span translate="no" data-user-content={own ? "" : undefined} dir={own ? "auto" : undefined}>
        {label}
      </span>
    </button>
  );
}
