"use client";
// The desk behind the editor: the project with its undo steps, and next to it
// the song, the picture and everything that follows from them.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { type Draft, removeKey, toast, useDraft, useHistory, writeKey } from "@/kit";
import { type Beats, paced } from "@/sound/beat";
import { type Heard, type Song, sample, sampleId, sampleIfReady, songFrom, takeOver } from "@/sound/booth";
import { Issue } from "@/sound/issue";
import { player } from "@/sound/player";
import { songSeconds } from "@/sound/score";
import { blurred } from "@/show/backdrop";
import { type Look, looksFrom, type StyleName, styleNames } from "@/show/look";
import { sampleNotes } from "@/show/notes";
import { sampleLines } from "@/show/sample-words";
import { artistOf, sampleMoment, sceneOf, titleOf } from "@/show/scene";
import { drawFilm, type Picture } from "@/show/show";
import { type Cursor, type Line, readWords, singingTimes, type SungLine, timedOf } from "@/show/words";
import { decodeText } from "@/show/words-file";
import { canvasFonts } from "@/ui/fonts";
import { tell } from "@/ui/tell";
import { useLocale } from "@/use-locale";
import { type ShapeName, shapeNames } from "@/video/formats";
import { addPicture, bringPicture, bringSong, coverOf, keepSong, pictureFile, pictureInHand, songFile, songInHand } from "./media";
import { type Clip, draftName, draftVersion, firstProject, fitClip, pictureKey, type Project, projectFrom, songKey } from "./project";
import { fromShelf, shelveAll } from "./shelf";

export const panelNames = ["show", "words", "beat", "backdrop", "clip"] as const;
export type PanelName = (typeof panelNames)[number];
/** Timing by tapping. Nothing of it is part of the project until it is done. */
export type Tapping = { lines: Line[]; cursor: Cursor; each: "line" | "word" };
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
  picture?: Picture;
  title: string;
  artist: string;
  lines: readonly Line[];
  sung: readonly SungLine[];
  beats?: Beats;
  clip: Clip;
  /** Draws the picture of the video for a moment of the song. */
  paint: (c: CanvasRenderingContext2D, w: number, h: number, time: number) => void;

  panel: PanelName;
  setPanel: (panel: PanelName) => void;
  tapping: Tapping | null;
  setTapping: (tapping: Tapping | null) => void;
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
  return { ...rest, song: { id, name }, lines: id === sampleId ? null : waiting ? now.lines : lines, clip: fitClip({ ...now.clip, start: 0, end: seconds }, seconds), pace: 1 };
}
const withSample = (now: Project): Project => withSong(now, { ...firstProject.song, seconds: songSeconds, lines: [] });

/** What a dropped file is. Everything unknown counts as a song, and the decoder says so if it is none. */
function kindOf({ name, type }: File): "picture" | "words" | "looks" | "song" {
  if (/^image\//.test(type) || /\.(jpe?g|png|webp|avif|gif|svg)$/i.test(name)) return "picture";
  if (/^text\//.test(type) || /\.(lrc|srt|vtt|txt)$/i.test(name)) return "words";
  return /json$/.test(type) || /\.json$/i.test(name) ? "looks" : "song";
}

/** Words and looks take a few kilobytes. A book opened by mistake would only block the page. */
async function textIn(file: File): Promise<ArrayBuffer> {
  if (file.size > 2_000_000) throw new Issue("This file is larger than {size} MB.", { size: 2 }, "Choose a smaller text file.");
  return file.arrayBuffer();
}

export function useDeskState(): Desk {
  const locale = useLocale();
  const { value, set, undo, redo, canUndo, canRedo, reset } = useHistory<Project>(firstProject);
  const [trial, setTrial] = useState<Project | null>(null);
  const [over] = useState(takeOver);
  const [song, setSong] = useState<Song>();
  const [picture, setPicture] = useState<{ id: string; image: Picture }>();
  const [busy, setBusy] = useState<Desk["busy"]>({ name: "", part: 0 });
  const [panel, setPanel] = useState<PanelName>("show");
  const [tapping, setTapping] = useState<Tapping | null>(null);
  /** What lies in the storage next to the draft. */
  const kept = useRef({ song: sampleId, picture: "" });
  /** The last file wins when several are opened in a hurry. */
  const turn = useRef(0);
  const opening = useRef(false);
  const project = trial ?? value;
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });

  const touched = value !== firstProject || canUndo || canRedo;
  const draft = useDraft<unknown>(
    draftName,
    touched ? value : null,
    (stored) => {
      const before = projectFrom(stored);
      kept.current = { song: before.song.id, picture: before.picture?.id ?? "" };
      reset(before);
    },
    draftVersion,
  );
  const { ready, refused } = draft;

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
    if (draft.savedAt === null) reset(change(value));
    else set(change);
    // The sample opens at its best picture. An own song begins at its beginning.
    const { song: named, clip } = change(value);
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
        tell(cause, new Issue("The sample song could not be made on this device.", {}, "Choose a song of your own instead."));
        if (wanted !== sampleId) set(withSample);
      });
    return () => {
      active = false;
    };
  }, [wanted, called, ready, set]);
  const now = song?.id === wanted ? song : undefined;
  const heard = now ?? (wanted === sampleId ? sampleNotes() : undefined);
  const seconds = now?.analysis.seconds ?? (wanted === sampleId ? songSeconds : Math.max(project.clip.end, 1));
  const clip = useMemo(() => fitClip(project.clip, seconds), [project.clip, seconds]);

  // The files are kept beside the draft, and only written when they change.
  useEffect(() => {
    if (!ready || refused || kept.current.song === wanted) return;
    kept.current.song = wanted;
    const entry = songFile(wanted);
    if (wanted === sampleId || !entry) void removeKey(songKey).catch(() => undefined);
    else void writeKey(songKey, entry).catch(() => toast.info(t("This song is too large to be kept in this browser."), { description: t("Open it again next time. Everything else is kept.") }));
  }, [wanted, ready, refused]);
  const pictureId = value.picture?.id ?? "";
  useEffect(() => {
    if (!ready || refused || kept.current.picture === pictureId) return;
    kept.current.picture = pictureId;
    const entry = pictureFile(pictureId);
    if (entry) void writeKey(pictureKey, entry).catch(() => undefined);
    else void removeKey(pictureKey).catch(() => undefined);
  }, [pictureId, ready, refused]);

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

  // biome-ignore lint/correctness/useExhaustiveDependencies: the words of the sample are translated, so they change with the language
  const lines = useMemo<readonly Line[]>(() => project.lines ?? (project.song.id === sampleId ? sampleLines() : []), [project.lines, project.song.id, locale]);
  const shown = tapping?.lines ?? lines;
  const sung = useMemo(() => singingTimes(timedOf(shown)), [shown]);
  // A line that is over when the clip begins, or begins when it is over, would only flicker in the video.
  const inClip = useMemo(() => sung.filter((line) => line.end > start + 0.1 && line.at < end - 0.2), [sung, start, end]);
  const beats = useMemo(() => (heard ? paced(heard.analysis.beats, project.pace) : undefined), [heard, project.pace]);
  const title = project.title ?? (heard ? titleOf(heard) : "");
  const artist = project.artist ?? (heard ? artistOf(heard) : "");
  const { look } = project;
  const paint = useCallback<Desk["paint"]>(
    (c, w, h, time) => drawFilm(c, w, h, sceneOf(heard, look, { fonts: canvasFonts(), clip, title, artist, lines: time < start || time > end ? sung : inClip, ...(beats ? { beats } : {}), ...(backdrop ? { picture: backdrop } : {}) }), time, clip),
    [heard, look, clip, start, end, title, artist, sung, inClip, beats, backdrop],
  );

  const setLook = useCallback<Desk["setLook"]>((change, label) => set((project) => ({ ...project, look: { ...project.look, ...change } }), label), [set]);
  const trying = useRef<Project | null>(null);
  const tryOut = useCallback((change: Change) => {
    trying.current = change(trying.current ?? latest.current);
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

  const openSong = useCallback(
    async (file: File) => {
      turn.current += 1;
      const mine = turn.current;
      player.pause();
      setTapping(null);
      opening.current = true;
      try {
        const next = await songFrom(file, file.name, (part) => {
          if (turn.current === mine) setBusy({ name: file.name, part });
        });
        if (turn.current !== mine) return;
        keepSong(next);
        opening.current = false;
        const facts = factsOf(next);
        const before = latest.current;
        const after = withSong(before, facts);
        set((project) => withSong(project, facts));
        setBusy(null);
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
    [set, openPicture],
  );

  const openWords = useCallback(
    async (file: File) => {
      try {
        const sheet = readWords(decodeText(await textIn(file), locale));
        if (!sheet.lines.length) throw new Issue("There are no words in {name}.", { name: file.name }, "It opens .lrc, .srt, .vtt and plain text.");
        const timed = sheet.lines.some((line) => line.at !== null);
        setTapping(null);
        set((project) => ({
          ...project,
          lines: sheet.lines,
          ...(sheet.title && project.title === undefined && project.song.id !== sampleId ? { title: sheet.title.slice(0, 80) } : {}),
          ...(sheet.artist && project.artist === undefined && project.song.id !== sampleId ? { artist: sheet.artist.slice(0, 80) } : {}),
        }));
        setPanel("words");
        toast.success(plural(sheet.lines.length, "Opened {count} line", "Opened {count} lines"), timed ? { id: "opened" } : { id: "opened", description: t("They have no times yet. Tap along to set them.") });
      } catch (cause) {
        tell(cause);
      }
    },
    [set, locale],
  );

  const openLooks = useCallback(
    async (file: File) => {
      try {
        const looks = looksFrom(decodeText(await textIn(file), locale));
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
      const [song, looks, picture, words] = (["song", "looks", "picture", "words"] as const).map((kind) => files.find((file) => kindOf(file) === kind));
      void (async () => {
        if (song) await openSong(song);
        if (looks) await openLooks(looks);
        if (picture) await openPicture(picture);
        if (words) await openWords(words);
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
    setTapping(null);
    set(withSample);
  }, [set]);
  const startOver = useCallback(() => {
    player.pause();
    setTapping(null);
    set({ ...firstProject });
    toast(t("Started over"), { id: "opened", action: { label: t("Undo"), onClick: undo } });
  }, [set, undo]);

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
    openFiles,
    openSong,
    openPicture,
    openWords,
    openLooks,
    bringSample,
    startOver,
  };
}
