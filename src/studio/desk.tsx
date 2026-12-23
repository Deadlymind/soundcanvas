"use client";
// The desk behind the editor: the project with its undo steps, and next to it
// the song, the picture and everything that follows from them.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { type Draft, toast, useDraft, useHistory } from "@/kit";
import { type Beats, paced } from "@/sound/beat";
import { type Heard, type Song, sample, sampleId, sampleIfReady, songFrom, takeOver } from "@/sound/booth";
import { Issue } from "@/sound/issue";
import { player } from "@/sound/player";
import { songSeconds } from "@/sound/score";
import { short } from "@/sound/song-file";
import { blurred } from "@/show/backdrop";
import type { Glow } from "@/show/flash";
import { type Look, looksFrom, type StyleName, styleNames } from "@/show/look";
import { sampleNotes } from "@/show/notes";
import { sampleLines } from "@/show/sample-words";
import { artistOf, sampleMoment, sceneOf, titleOf } from "@/show/scene";
import { drawFilm, type Picture } from "@/show/show";
import { type Cursor, keepLater, keepTimes, type Line, readWords, singingTimes, type SungLine, textOf, timedOf } from "@/show/words";
import { decodeFile } from "@/show/words-file";
import { canvasFonts } from "@/ui/fonts";
import { issueOf, tell } from "@/ui/tell";
import { useLocale } from "@/use-locale";
import { type ShapeName, shapeNames } from "@/video/formats";
import { addPicture, bringPicture, bringSong, coverOf, keepFiles, keepSong, pictureInHand, songInHand } from "./media";
import { type Clip, draftName, draftVersion, firstProject, fitClip, type Project, projectFrom, typedFrom } from "./project";
import { fromShelf, shelveAll } from "./shelf";

export const panelNames = ["show", "words", "beat", "backdrop", "clip"] as const;
export type PanelName = (typeof panelNames)[number];
/** Timing by tapping. It becomes a step of the project when it is done. The draft has every tap at once. */
export type Tapping = {
  lines: Line[];
  cursor: Cursor;
  each: "line" | "word";
  /** The lines as they were before the first tap, and whether the clip was repeated then. */
  begun: readonly Line[];
  loop: boolean;
};
type Change = (now: Project) => Project;

export type Desk = {
  project: Project;
  look: Look;
  set: (change: Change, label?: string) => void;
  setLook: (change: Partial<Look>, label?: string) => void;
  /** Shows a change while a handle is held. `settle` turns it into one undo step, or forgets it. */
  tryOut: (change: Change) => void;
  settle: (keep?: boolean) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  draft: Draft;

  song?: Song;
  /** What the pictures are drawn from: the song, or the notes of the sample while it is being made. */
  heard?: Heard;
  seconds: number;
  /** The song that is being read, and how far it is from 0 to 1. The sample has no name. */
  busy: { name: string; part: number } | null;
  /** Why the song of this project is not here. Everything else stays as it is until it is opened again. */
  missing?: Issue;
  picture?: Picture;
  title: string;
  artist: string;
  lines: readonly Line[];
  sung: readonly SungLine[];
  beats?: Beats;
  clip: Clip;
  /** Draws the picture of the video for a moment of the song. */
  paint: (c: CanvasRenderingContext2D, w: number, h: number, time: number, glow?: Glow) => void;

  panel: PanelName;
  setPanel: (panel: PanelName) => void;
  tapping: Tapping | null;
  setTapping: (tapping: Tapping | null) => void;
  /** The words that are being written, before they are used. */
  typed: string | null;
  setTyped: (typed: string | null) => void;
  openFiles: (files: readonly File[]) => void;
  openSong: (file: File) => Promise<void>;
  openPicture: (file: File) => Promise<void>;
  openWords: (file: File) => Promise<void>;
  openLooks: (file: File) => Promise<void>;
  bringSample: () => void;
  startOver: () => void;
};

const Shared = createContext<Desk | null>(null);
export const DeskProvider = Shared.Provider;
export function useDesk(): Desk {
  const desk = useContext(Shared);
  if (!desk) throw new Error("useDesk belongs inside the editor.");
  return desk;
}

const isStyle = (value: unknown): value is StyleName => styleNames.includes(value as StyleName);
const isShape = (value: unknown): value is ShapeName => shapeNames.includes(value as ShapeName);
const isPanel = (value: unknown): value is PanelName => panelNames.includes(value as PanelName);

/** What a song means for the project: its length, and the words if the file brings some along. */
type Facts = { id: string; name: string; seconds: number; lines: Line[] };
const factsOf = ({ id, name, words, analysis: { seconds } }: Song): Facts => ({ id, name, seconds, lines: words ? readWords(words).lines : [] });

/** The project with another song. The look stays, whatever belonged to the old song goes. */
function withSong(now: Project, { id, name, seconds, lines }: Facts): Project {
  const { title: _, artist: __, ...rest } = now;
  // Words that have not been timed yet were probably waiting for this song.
  const waiting = now.lines?.length && now.lines.every((line) => line.at === null);
  return { ...rest, song: { id, name, seconds }, lines: id === sampleId ? null : waiting ? now.lines : lines, clip: fitClip({ ...now.clip, start: 0, end: seconds }, seconds), pace: 1 };
}
const withSample = (now: Project): Project => withSong(now, { ...firstProject.song, seconds: songSeconds, lines: [] });
/** The song was missing, and here it is again. All that was made for it goes on. */
const withFound = (now: Project, { id, name, seconds, lines }: Facts): Project => ({ ...now, song: { id, name, seconds }, lines: now.lines?.length ? now.lines : lines, clip: fitClip(now.clip, seconds) });

/** How long a song must be at least, going by the work on it. For drafts that do not know it. */
const lengthFrom = ({ clip, lines }: Project): number => Math.max(1, clip.end, ...(lines ?? []).map((line) => (line.end ?? line.words?.at(-1) ?? line.at ?? -2) + 2));

const kinds = ["song", "looks", "picture", "words"] as const;
/** What a dropped file is. Everything unknown counts as a song, and the decoder says so if it is none. */
function kindOf({ name, type }: File): (typeof kinds)[number] {
  if (/^image\//.test(type) || /\.(jpe?g|png|webp|avif|gif|svg)$/i.test(name)) return "picture";
  if (/^text\//.test(type) || /\.(lrc|srt|vtt|txt)$/i.test(name)) return "words";
  return /json$/.test(type) || /\.json$/i.test(name) ? "looks" : "song";
}
const isSound = ({ name, type }: File): boolean => /^(audio|video)\//.test(type) || /\.(mp3|m4a|wav|ogg|flac|aac|opus|mp4|webm|mov)$/i.test(name);

/** Words and looks take a few kilobytes. A book opened by mistake would only block the page. */
async function textIn(file: File): Promise<ArrayBuffer> {
  if (file.size > 2_000_000) throw new Issue("This file is larger than {size} MB.", { size: 2 }, "Choose a smaller text file.");
  return file.arrayBuffer();
}

export function useDeskState(): Desk {
  const locale = useLocale();
  const { value, set, amend, undo, redo, canUndo, canRedo, reset } = useHistory<Project>(firstProject);
  const [trial, setTrial] = useState<Project | null>(null);
  const [over] = useState(takeOver);
  const [song, setSong] = useState<Song>();
  const [picture, setPicture] = useState<{ id: string; image: Picture }>();
  const [busy, setBusy] = useState<Desk["busy"]>({ name: "", part: 0 });
  const [panel, setPanel] = useState<PanelName>("show");
  const [tapping, setTapping] = useState<Tapping | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  /** The song that is not on this device any more. */
  const [lost, setLost] = useState<{ id: string; why: Issue }>();
  /** The last file wins when several are opened in a hurry. */
  const turn = useRef(0);
  const opening = useRef(false);
  const project = trial ?? value;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words of the sample are translated, so they change with the language
  const lines = useMemo<readonly Line[]>(() => project.lines ?? (project.song.id === sampleId ? sampleLines() : []), [project.lines, project.song.id, locale]);

  // Taps and typed words become a step of the project when they are done. The draft has them from the first one on.
  const tapped = useMemo(() => (tapping && tapping.lines !== tapping.begun ? keepLater(tapping.lines, lines) : undefined), [tapping, lines]);
  const written = typed !== null && typed !== textOf(lines) ? typed : null;
  const work = useMemo(() => (tapped || written !== null ? { ...value, ...(tapped ? { lines: tapped } : {}), ...(written !== null ? { typed: written } : {}) } : value), [value, tapped, written]);
  const missing = lost?.id === value.song.id && song?.id !== lost.id ? lost.why : undefined;
  const latest = useRef({ value, lines, tapping, tapped, written, missing });
  useEffect(() => {
    latest.current = { value, lines, tapping, tapped, written, missing };
  });

  // Once there was something to keep, the draft follows every step, also the ones back to the beginning.
  const [begun, setBegun] = useState(false);
  const touched = begun || work !== firstProject || canUndo || canRedo;
  useEffect(() => {
    if (touched) setBegun(true);
  }, [touched]);
  const draft = useDraft<unknown>(
    draftName,
    touched ? work : null,
    (stored) => {
      // It may also be the draft of another tab, in the middle of the work.
      if (latest.current.tapping) player.setLoop(latest.current.tapping.loop);
      setTapping(null);
      setTyped(typedFrom(stored));
      reset(projectFrom(stored));
    },
    draftVersion,
  );
  const { ready, refused, savedAt } = draft;
  useEffect(() => {
    if (!refused || !touched) return;
    // The line in the bar has no room on a small screen, and whoever closes the page should know.
    toast.info(t("This browser does not keep drafts"), { id: "refused", duration: 20_000, description: t("Save the video and the words before you close this page.") });
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [refused, touched]);

  // Once, after the draft: what the first page hands over, or what the address asks for.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the draft has been read
  useEffect(() => {
    if (!ready) return;
    const address = new URL(location.href);
    const wish = (name: string) => {
      const wanted = address.searchParams.get(name);
      address.searchParams.delete(name);
      return wanted;
    };
    const style = over?.style ?? wish("show");
    const shape = over?.shape ?? wish("shape");
    const tab = wish("panel");
    wish("show");
    wish("shape");
    if (address.href !== location.href) window.history.replaceState(window.history.state, "", address);
    if (isPanel(tab)) setPanel(tab);
    const own = over?.song && !over.song.sample ? over.song : undefined;
    if (own) keepSong(own);
    const change: Change = (now) => {
      let next = now;
      if (own && own.id !== now.song.id) next = withSong(next, factsOf(own));
      if (isStyle(style) && style !== next.look.style) next = { ...next, look: { ...next.look, style } };
      if (isShape(shape) && shape !== next.shape) next = { ...next, shape };
      return next;
    };
    // Only a draft can be brought back with undo. Without one there is nothing to go back to.
    const next = change(value);
    if (draft.savedAt === null) reset(next);
    else {
      set(change);
      if (own && next.song.id !== value.song.id)
        toast.success(t("Opened {name}", { name: own.title || own.name }), {
          id: "opened",
          ...(value.lines?.some((line) => line.at !== null) && next.lines !== value.lines ? { description: t("The words belonged to the song before, so they are gone.") } : {}),
          action: { label: t("Undo"), onClick: undo },
        });
    }
    // The sample opens at its best picture. An own song begins at its beginning.
    const { song: named, clip } = next;
    if (!player.time) player.seek(named.id === sampleId && clip.start <= sampleMoment && sampleMoment < clip.end ? sampleMoment : clip.start);
  }, [ready]);

  // Fetches the song the project names: it may be new, come from the draft, or come back by undo.
  const wanted = value.song.id;
  const called = value.song.name;
  useEffect(() => {
    if (!ready) return;
    // While a file is being opened, only that one says how far it is.
    const show = (now: Desk["busy"]) => {
      if (!opening.current) setBusy(now);
    };
    const known = wanted === sampleId ? sampleIfReady() : songInHand(wanted);
    if (known) {
      setSong(known);
      show(null);
      return;
    }
    // Until it is here, the old one does not go on.
    player.pause();
    let active = true;
    const report = (part: number) => {
      if (active) show({ name: called, part });
    };
    report(0);
    (wanted === sampleId ? sample(report) : bringSong(wanted, report))
      .then((next) => {
        if (!active) return;
        setSong(next);
        show(null);
      })
      .catch((cause) => {
        if (!active) return;
        show(null);
        // The work on a song that is gone stays as it is. The stage says what is missing.
        if (wanted === sampleId) tell(cause, new Issue("The sample song could not be made on this device.", {}, "Choose a song of your own instead."));
        else setLost({ id: wanted, why: issueOf(cause) });
      });
    return () => {
      active = false;
    };
  }, [wanted, called, ready]);
  const now = song?.id === wanted ? song : undefined;
  const heard = now ?? (wanted === sampleId ? sampleNotes() : undefined);
  const seconds = now?.analysis.seconds ?? (wanted === sampleId ? songSeconds : (project.song.seconds ?? lengthFrom(project)));
  const clip = useMemo(() => fitClip(project.clip, seconds), [project.clip, seconds]);

  // The files are kept beside the draft, because they are big and seldom change.
  const pictureId = value.picture?.id ?? "";
  /** The song this device has no room for. */
  const [unkept, setUnkept] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: with every draft that is written, because another tab may have cleared them away
  useEffect(() => {
    if (ready && !refused)
      keepFiles(wanted, pictureId).then(
        (room) => setUnkept(room ? "" : wanted),
        () => undefined,
      );
  }, [wanted, now, pictureId, ready, refused, savedAt]);
  useEffect(() => {
    if (unkept) toast.info(t("This song is too large to be kept in this browser."), { description: t("Open it again next time. Everything else is kept.") });
  }, [unkept]);

  useEffect(() => {
    if (!pictureId) return;
    let active = true;
    bringPicture(pictureId)
      .then((image) => {
        if (active) setPicture({ id: pictureId, image });
      })
      .catch((cause) => {
        if (!active) return;
        tell(cause);
        set((project) => ({ ...project, picture: null }));
      });
    return () => {
      active = false;
    };
  }, [pictureId, set]);
  const { blur } = project.look.backdrop;
  const sharp = pictureId ? (picture?.id === pictureId ? picture.image : pictureInHand(pictureId)) : undefined;
  const backdrop = useMemo(() => (sharp ? blurred(sharp, blur) : undefined), [sharp, blur]);

  // The player gets the song, and later the part of it that is the clip.
  // A song that came along from the first page simply goes on.
  const { start, end } = clip;
  useEffect(() => {
    if (now) player.load(now.buffer, { start: 0, end: now.analysis.seconds }, now.sample);
  }, [now]);
  const held = trial !== null;
  useEffect(() => {
    // While a handle is held, a new region at every step would only make the sound stutter.
    if (now && !(held && player.playing)) player.setRegion({ start, end });
  }, [now, start, end, held]);

  const shown = tapping?.lines ?? lines;
  const sung = useMemo(() => singingTimes(timedOf(shown)), [shown]);
  // A line that is over when the clip begins, or begins when it is over, would only flicker in the video.
  const inClip = useMemo(() => sung.filter((line) => line.end > start + 0.1 && line.at < end - 0.2), [sung, start, end]);
  const beats = useMemo(() => (heard ? paced(heard.analysis.beats, project.pace) : undefined), [heard, project.pace]);
  const title = project.title ?? (heard ? titleOf(heard) : "");
  const artist = project.artist ?? (heard ? artistOf(heard) : "");
  const { look } = project;
  const paint = useCallback<Desk["paint"]>(
    (c, w, h, time, glow) => drawFilm(c, w, h, sceneOf(heard, look, { fonts: canvasFonts(), clip, title, artist, lines: time < start || time > end ? sung : inClip, glow, ...(beats ? { beats } : {}), ...(backdrop ? { picture: backdrop } : {}) }), time, clip),
    [heard, look, clip, start, end, title, artist, sung, inClip, beats, backdrop],
  );

  const setLook = useCallback<Desk["setLook"]>((change, label) => set((project) => ({ ...project, look: { ...project.look, ...change } }), label), [set]);
  const trying = useRef<Project | null>(null);
  const tryOut = useCallback((change: Change) => {
    trying.current = change(trying.current ?? latest.current.value);
    setTrial(trying.current);
  }, []);
  const settle = useCallback(
    (keep = true) => {
      const { current } = trying;
      trying.current = null;
      setTrial(null);
      if (current && keep) set(current);
    },
    [set],
  );

  const openPicture = useCallback(
    async (file: File) => {
      try {
        const next = await addPicture(file, file.name);
        set((project) => ({ ...project, picture: next }));
        setPanel("backdrop");
      } catch (cause) {
        tell(cause);
      }
    },
    [set],
  );

  /** Ends the tapping when something else begins. What has been tapped so far counts. */
  const putTaps = useCallback(() => {
    const { tapping, tapped } = latest.current;
    if (!tapping) return;
    setTapping(null);
    player.setLoop(tapping.loop);
    if (tapped) set((project) => ({ ...project, lines: tapped }));
  }, [set]);
  /** The same for words that were typed and not used yet: they are one step back. */
  const putWords = useCallback(() => {
    putTaps();
    const { written, lines } = latest.current;
    setTyped(null);
    if (written?.trim()) set((project) => ({ ...project, lines: keepTimes(project.lines ?? lines, readWords(written).lines) }));
  }, [putTaps, set]);

  const openSong = useCallback(
    async (file: File) => {
      turn.current += 1;
      const mine = turn.current;
      player.pause();
      putTaps();
      opening.current = true;
      try {
        const read = await songFrom(file, file.name, (part) => {
          if (turn.current === mine) setBusy({ name: file.name, part });
        });
        if (turn.current !== mine) return;
        opening.current = false;
        setBusy(null);
        const { value: before, missing } = latest.current;
        if (missing) {
          // It takes the place of the one that was gone, so every step of the work goes on with it.
          const found = { ...read, id: before.song.id };
          const facts = factsOf(found);
          keepSong(found);
          setSong(found);
          setLost(undefined);
          amend((project) => withFound(project, facts));
          toast.success(t("Opened {name}", { name: found.title || file.name }), {
            id: "opened",
            description: t("The words, the clip and the title are as they were."),
            ...(file.name === before.song.name ? {} : { action: { label: t("This is another song"), onClick: () => set((project) => withSong(project, facts)) } }),
          });
          return;
        }
        const next = read;
        keepSong(next);
        const facts = factsOf(next);
        const after = withSong(before, facts);
        set((project) => withSong(project, facts));
        const cover = before.picture ? undefined : coverOf(next);
        const useCover = cover ? { action: { label: t("Use its cover"), onClick: () => void openPicture(cover) } } : {};
        const about = after.lines === facts.lines && facts.lines.length
          ? { description: facts.lines.some((line) => line.at !== null) ? t("Its words came along, with their times.") : t("Its words came along. Tap along to give them times."), ...useCover }
          : before.song.id !== next.id && before.lines?.some((line) => line.at !== null)
            ? { description: t("The words belonged to the song before, so they are gone."), action: { label: t("Keep the words"), onClick: () => set((project) => ({ ...project, lines: before.lines })) } }
            : useCover;
        toast.success(t("Opened {name}", { name: next.title || file.name }), { id: "opened", ...about });
      } catch (cause) {
        if (turn.current !== mine) return;
        opening.current = false;
        setBusy(null);
        tell(cause);
      }
    },
    [set, amend, putTaps, openPicture],
  );

  const openWords = useCallback(
    async (file: File) => {
      try {
        const sheet = readWords(decodeFile(await textIn(file), locale));
        if (!sheet.lines.length) throw new Issue("There are no words in {name}.", { name: file.name }, "It opens .lrc, .srt, .vtt and plain text.");
        const timed = sheet.lines.some((line) => line.at !== null);
        putWords();
        set((project) => ({
          ...project,
          lines: sheet.lines,
          ...(sheet.title && project.title === undefined && project.song.id !== sampleId ? { title: short(sheet.title) } : {}),
          ...(sheet.artist && project.artist === undefined && project.song.id !== sampleId ? { artist: short(sheet.artist) } : {}),
        }));
        setPanel("words");
        toast.success(plural(sheet.lines.length, "Opened {count} line", "Opened {count} lines"), timed ? { id: "opened" } : { id: "opened", description: t("They have no times yet. Tap along to set them.") });
      } catch (cause) {
        tell(cause);
      }
    },
    [set, putWords, locale],
  );

  const openLooks = useCallback(
    async (file: File) => {
      try {
        const looks = looksFrom(decodeFile(await textIn(file), locale));
        if (!looks.length) throw new Issue("There are no looks in {name}.", { name: file.name }, "Choose a file that was saved with SoundCanvas.");
        await fromShelf();
        const count = shelveAll(looks);
        setLook(looks[0].look);
        setPanel("show");
        toast.success(count ? plural(count, "Added {count} look", "Added {count} looks") : t("You have these looks already"), { id: "opened" });
      } catch (cause) {
        tell(cause);
      }
    },
    [setLook, locale],
  );

  /** Takes whatever is dropped on the page: a song, its words, a picture, or all of them at once. */
  const waiting = useRef<readonly File[]>([]);
  const openFiles = useCallback(
    (files: readonly File[]) => {
      if (!ready) {
        // Files from another app may arrive before the draft has been read.
        waiting.current = files;
        return;
      }
      // A folder may bring along files that are none of these. They count as songs, so a real sound goes first.
      const [songs, looks, pictures, words] = kinds.map((kind) => files.filter((file) => kindOf(file) === kind));
      const song = songs.find(isSound) ?? songs.at(0);
      const left = [songs, pictures, words].reduce((sum, some) => sum + Math.max(0, some.length - 1), 0);
      void (async () => {
        if (song) await openSong(song);
        for (const file of looks) await openLooks(file);
        if (pictures[0]) await openPicture(pictures[0]);
        if (words[0]) await openWords(words[0]);
        if (left) toast.info(plural(left, "{count} file was left out", "{count} files were left out"), { id: "left-out", description: t("A video takes one song, one picture and one file with words.") });
      })();
    },
    [ready, openSong, openLooks, openPicture, openWords],
  );
  useEffect(() => {
    if (!ready || !waiting.current.length) return;
    const files = waiting.current;
    waiting.current = [];
    openFiles(files);
  }, [ready, openFiles]);

  const bringSample = useCallback(() => {
    player.pause();
    putWords();
    set(withSample);
    toast.success(t("Opened {name}", { name: t("After midnight") }), { id: "opened", action: { label: t("Undo"), onClick: undo } });
  }, [set, putWords, undo]);
  const startOver = useCallback(() => {
    player.pause();
    putWords();
    set({ ...firstProject });
    toast(t("Started over"), { id: "opened", action: { label: t("Undo"), onClick: undo } });
  }, [set, putWords, undo]);

  return {
    project,
    look,
    set,
    setLook,
    tryOut,
    settle,
    undo,
    redo,
    canUndo,
    canRedo,
    draft,
    song: now,
    heard,
    seconds,
    busy,
    missing,
    picture: backdrop,
    title,
    artist,
    lines,
    sung,
    beats,
    clip,
    paint,
    panel,
    setPanel,
    tapping,
    setTapping,
    typed,
    setTyped,
    openFiles,
    openSong,
    openPicture,
    openWords,
    openLooks,
    bringSample,
    startOver,
  };
}
