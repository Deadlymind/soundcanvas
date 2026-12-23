"use client";
import { Trash2, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { player } from "@/sound/player";
import { limits, type Look, places, wordStyles } from "@/show/look";
import { wordStyleName } from "@/show/names";
import { keepTimes, type Line, moveLine, readWords, shifted, textOf, unitsOf } from "@/show/words";
import { pickFile, wordKinds } from "@/ui/pick-file";
import { onFrame } from "@/ui/ticker";
import { exactClock } from "@/ui/time";
import { usePlayer } from "@/ui/use-player";
import { useLocale } from "@/use-locale";
import { useDesk } from "../desk";
import { take, wordsFile } from "../extras";
import { Choice, Group, Slider, TimeField } from "../fields";
import { cancelTapping, finish, startTapping, tapBack, tapNow } from "../tapping";

const placeLabel = (place: Look["words"]["place"]) => (place === "top" ? t("Top") : place === "middle" ? t("Middle") : t("Bottom"));

export function WordsPanel() {
  useLocale();
  const desk = useDesk();
  const { lines, look, setLook, typed } = desk;
  if (!lines.length || typed !== null) return <Write />;
  return (
    <>
      <Times />
      <Group title={t("How the words look")}>
        <Choice
          label={t("Style")}
          hideLabel
          value={look.words.style}
          options={wordStyles.map((style) => ({ value: style, label: wordStyleName(style) }))}
          onChange={(style) => setLook({ words: { ...look.words, style } })}
        />
        <Slider label={t("Size")} value={look.words.size} min={limits.size[0]} max={limits.size[1]} unit="%" onChange={(size) => setLook({ words: { ...look.words, size } }, "word-size")} />
        <Choice label={t("Place")} value={look.words.place} options={places.map((place) => ({ value: place, label: placeLabel(place) }))} onChange={(place) => setLook({ words: { ...look.words, place } })} />
        {look.style === "letters" ? <p className="hint">{t("The show Letters sings the words itself, so it ignores style and place.")}</p> : null}
      </Group>
      <Group title={t("Words as a file")}>
        <div className="textbuttons">
          <button type="button" className="textbutton" onClick={() => void take(wordsFile(desk, "lrc"))}>
            {t("Save as .lrc")}
          </button>
          <button type="button" className="textbutton" onClick={() => void take(wordsFile(desk, "srt"))}>
            {t("Save as .srt")}
          </button>
          <OpenWords />
        </div>
      </Group>
    </>
  );
}

function OpenWords() {
  const { openWords } = useDesk();
  return (
    <button type="button" className="textbutton" onClick={() => pickFile(wordKinds, (file) => void openWords(file))}>
      {t("Open .lrc, .srt or .vtt")}
    </button>
  );
}

/** Where the keyboard goes on when the part of the page it was in is gone. */
const goOn = (id: string): void => {
  if (document.activeElement === document.body) document.getElementById(id)?.focus({ preventScroll: true });
};

/** Pasting and changing the text. Lines that stay the same keep their time. */
function Write() {
  const { lines, set, project, typed, setTyped } = useDesk();
  const id = useId();
  const text = typed ?? "";
  useEffect(() => () => goOn("tap-along"), []);
  const use = () => {
    const sheet = readWords(text);
    set((now) => ({ ...now, lines: keepTimes(lines, sheet.lines) }));
    setTyped(null);
  };
  return (
    <Group title={lines.length ? t("Change the words") : t("Words in time")} note={lines.length ? t("Lines that stay the same keep their time.") : t("Paste the words, one row for each line. Then play the song and tap along.")}>
      <label className="hidden" htmlFor={id} translate="no">
        {t("Words of the song")}
      </label>
      <textarea id={id} className="write" dir="auto" rows={11} value={text} placeholder={t("Paste the words here")} data-user-content="" onChange={(event) => setTyped(event.currentTarget.value)} />
      <div className="buttons">
        <button type="button" className="button" onClick={use} disabled={!text.trim() && !lines.length}>
          {t("Use these words")}
        </button>
        {lines.length ? (
          <button type="button" className="button button-quiet" onClick={() => setTyped(null)}>
            {t("Cancel")}
          </button>
        ) : null}
      </div>
      <div className="textbuttons">
        <OpenWords />
        {project.lines && !lines.length && project.song.name === "" ? (
          <button type="button" className="textbutton" onClick={() => set((now) => ({ ...now, lines: null }))}>
            {t("Bring back the words of the sample song")}
          </button>
        ) : null}
      </div>
    </Group>
  );
}

function Times() {
  const desk = useDesk();
  const { lines, sung, set, seconds, song, setTyped } = desk;
  const list = useRef<HTMLOListElement>(null);
  const [chosen, setChosen] = useState(-1);
  const open = lines.filter((line) => line.at === null).length;
  const change = (make: (lines: readonly Line[]) => readonly Line[], label?: string) => set((now) => ({ ...now, lines: [...make(now.lines ?? lines)] }), label);

  // The line that is being sung lights up.
  useEffect(() => {
    let last = -2;
    return onFrame(() => {
      const { time } = player;
      const at = sung.findLast((line) => line.at <= time && time < line.end + 0.3)?.at;
      const now = at === undefined ? -1 : lines.findIndex((line) => line.at === at);
      if (now === last) return;
      last = now;
      for (const [i, item] of list.current?.querySelectorAll("li").entries() ?? []) item.toggleAttribute("data-now", i === now);
    });
  }, [sung, lines]);

  return (
    <Group title={t("Words in time")} note={open ? plural(open, "{count} line has no time yet.", "{count} lines have no time yet.") : undefined}>
      <div className="buttons">
        <button type="button" id="tap-along" className="button" onClick={() => startTapping(desk, "line")} disabled={!song}>
          {t("Tap along")}
        </button>
        <button type="button" className="button button-quiet" onClick={() => setTyped(textOf(lines))}>
          {t("Change the words")}
        </button>
      </div>
      <ol className="lines" ref={list}>
        {lines.map((line, i) => (
          // Two lines may read the same, so their place in the song tells them apart.
          // biome-ignore lint/suspicious/noArrayIndexKey: the place is the name
          <li key={i} data-chosen={i === chosen ? "" : undefined}>
            <button
              type="button"
              className="lines-text"
              aria-expanded={i === chosen}
              onClick={() => {
                setChosen(i === chosen ? -1 : i);
                if (line.at !== null) player.seek(line.at);
              }}
            >
              <span className="lines-time" translate="no">
                {line.at === null ? "–:–" : exactClock(line.at)}
              </span>
              <span dir="auto" data-user-content="">
                {line.text}
              </span>
            </button>
            {i === chosen ? (
              <div className="lines-tools">
                <TimeField label={t("Starts at")} value={line.at ?? 0} max={seconds} onChange={(at) => change((all) => all.map((one, k) => (k === i ? moveLine(one, at) : one)), `line-${i}`)} />
                <button type="button" className="button button-quiet" onClick={() => change((all) => all.map((one, k) => (k === i ? moveLine(one, player.time) : one)))}>
                  {t("Set to now")}
                </button>
                <button type="button" className="textbutton" onClick={() => startTapping(desk, "line", i)}>
                  {t("Tap from here")}
                </button>
                <button
                  type="button"
                  className="knob"
                  aria-label={t("Remove this line")}
                  onClick={() => {
                    setChosen(-1);
                    change((all) => all.filter((_, k) => k !== i));
                  }}
                >
                  <Trash2 aria-hidden="true" size={18} />
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <fieldset className="shift">
        <legend translate="no">{t("Move all times")}</legend>
        {[-0.5, -0.1, 0.1, 0.5].map((by) => (
          <button key={by} type="button" className="chip" dir="ltr" onClick={() => change((all) => shifted(all, by))}>
            {t("{count} s", { count: `${by < 0 ? "−" : "+"}${Math.abs(by)}` })}
          </button>
        ))}
      </fieldset>
    </Group>
  );
}

/** Takes the place of the panel while the words are timed. */
export function TapPad() {
  useLocale();
  const desk = useDesk();
  const { tapping, setTapping, clip } = desk;
  const { playing } = usePlayer();
  const pad = useRef<HTMLButtonElement>(null);
  const begun = useRef(false);
  // When the song is over, there is nothing left to tap to. What has been tapped counts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the song stops, with whatever is there then
  useEffect(() => {
    if (playing) begun.current = true;
    else if (begun.current && tapping?.cursor.line && player.time >= clip.end - 0.05) finish(desk);
  }, [playing]);
  useEffect(() => {
    pad.current?.focus({ preventScroll: true });
    // On a phone the whole pad has to be under the thumb.
    pad.current?.closest(".studio")?.scrollIntoView({ block: "end" });
    // Not to a button: one more tap out of habit would press it.
    return () => goOn("panel");
  }, []);
  if (!tapping) return null;
  const { lines, cursor, each } = tapping;
  const now = lines[cursor.line];
  const units = unitsOf(now?.text ?? "");
  return (
    <section className="tap" aria-label={t("Tap along")}>
      <p className="tap-count" translate="no">
        {t("Line {count} of {total}", { count: cursor.line + 1, total: lines.length })}
      </p>
      <div className="tap-words" data-user-content="" aria-live="polite">
        <p className="tap-now" dir="auto">
          {each === "word" && units.length
            ? units.map((unit, k) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells two equal words apart
                <span key={k} data-lit={k < cursor.word ? "" : undefined}>
                  {unit}{" "}
                </span>
              ))
            : now?.text}
        </p>
        <p className="tap-next" dir="auto">
          {lines[cursor.line + 1]?.text ?? ""}
        </p>
      </div>
      <button
        ref={pad}
        type="button"
        className="tap-pad"
        onPointerDown={(event) => {
          if (event.button === 0) tapNow(desk);
        }}
        onKeyDown={(event) => {
          if (event.key !== " " && event.key !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) tapNow(desk);
        }}
        onClick={(event) => {
          // Only screen readers and the like click without a pointer or a key.
          if (event.detail === 0) tapNow(desk);
        }}
      >
        {t("Tap")}
      </button>
      <p className="tap-hint" translate="no">
        {each === "line" ? t("Tap when the line above starts. The space bar taps, too.") : t("Tap when the next word starts. The space bar taps, too.")}
      </p>
      <Choice
        label={t("One tap for")}
        value={each}
        options={[
          { value: "line", label: t("Each line") },
          { value: "word", label: t("Each word") },
        ]}
        onChange={(next) => setTapping({ ...tapping, each: next, cursor: { line: cursor.line, word: 0 } })}
      />
      <div className="buttons">
        <button
          type="button"
          className="button button-quiet"
          onClick={() => {
            tapBack(desk);
            // The next press of the space bar is a tap again.
            pad.current?.focus({ preventScroll: true });
          }}
          disabled={!cursor.line && !cursor.word}
        >
          <Undo2 aria-hidden="true" size={18} className="turns" />
          {t("One line back")}
        </button>
        <button type="button" className="button button-quiet" onClick={() => finish(desk)} disabled={!cursor.line}>
          {t("Finish here")}
        </button>
        <button type="button" className="textbutton" onClick={() => cancelTapping(desk)}>
          {t("Cancel")}
        </button>
      </div>
    </section>
  );
}
