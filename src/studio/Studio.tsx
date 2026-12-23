"use client";
import { Captions, Drum, FolderOpen, Image, Redo2, Scissors, SlidersHorizontal, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { toast, useCommands, useIntake } from "@/kit";
import { player } from "@/sound/player";
import { styleNames } from "@/show/look";
import { showName } from "@/show/names";
import { wakeFonts } from "@/ui/fonts";
import { lookKinds, pickFile, pictureKinds, songKinds, wordKinds } from "@/ui/pick-file";
import { usePlayer } from "@/ui/use-player";
import { useLocale } from "@/use-locale";
import { cutHere } from "./cut";
import { DeskProvider, type PanelName, panelNames, useDesk, useDeskState } from "./desk";
import { ExportDialog } from "./ExportDialog";
import { useWork } from "./export-job";
import { pictureFile, soundFile, take } from "./extras";
import { BackdropPanel } from "./panels/BackdropPanel";
import { BeatPanel } from "./panels/BeatPanel";
import { ClipPanel } from "./panels/ClipPanel";
import { ShowPanel } from "./panels/ShowPanel";
import { TapPad, WordsPanel } from "./panels/WordsPanel";
import { Shows } from "./Shows";
import { startTapping, tapNow } from "./tapping";
import { Timeline } from "./Timeline";
import type { Zoom } from "./use-street";
import { playOrPause, Transport, View } from "./View";
import "./studio.css";
import "./panels.css";
import "./export.css";
import "./small.css";

const everything = [songKinds, wordKinds, pictureKinds, lookKinds].join(",");

/** The messages of the editor. In the export window they would lie over its buttons, and speak of the page behind it. */
const messages = ["opened", "left-out", "tapped", "tapping", "issue", "refused"] as const;

export function Studio() {
  useLocale();
  const desk = useDeskState();
  const { song, heard, tapping, undo, redo, canUndo, canRedo, setLook } = desk;
  const { playing } = usePlayer();
  const frame = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const zoomer = useRef<Zoom>(null);
  const [exporting, setExporting] = useState(false);
  const intake = useIntake({ accept: everything, multiple: true, onFiles: desk.openFiles, dropText: t("Drop a song, its words or a picture") });
  const choose = () => pickFile(songKinds, (file) => void desk.openSong(file));
  const openExport = () => {
    for (const id of messages) toast.dismiss(id);
    setExporting(true);
  };

  useEffect(() => {
    wakeFonts();
    player.setLoop(true);
    return () => player.pause();
  }, []);

  const ready = Boolean(song);
  const calm = ready && !tapping;
  // Moving through the song works before it can be heard.
  const visible = Boolean(heard) && !tapping;
  const jump = (by: number) => player.seek(player.time + by);
  useCommands([
    { id: "play", title: playing ? t("Pause") : t("Play"), group: t("Play"), keys: "space", run: playOrPause, when: calm },
    { id: "back", title: t("Back one second"), group: t("Play"), keys: "left", run: () => jump(-1), when: visible },
    { id: "ahead", title: t("Ahead one second"), group: t("Play"), keys: "right", run: () => jump(1), when: visible },
    { id: "far-back", title: t("Back five seconds"), group: t("Play"), keys: "shift+left", run: () => jump(-5), when: visible },
    { id: "far-ahead", title: t("Ahead five seconds"), group: t("Play"), keys: "shift+right", run: () => jump(5), when: visible },
    { id: "undo", title: t("Undo"), group: t("Edit"), keys: "mod+z", run: undo, when: canUndo && !tapping },
    { id: "redo", title: t("Redo"), group: t("Edit"), keys: ["mod+shift+z", "mod+y"], run: redo, when: canRedo && !tapping },
    { id: "nudge", title: t("Move the line or handle in focus"), group: t("Edit"), keys: ["left", "right"] },
    { id: "nudge-far", title: t("Move it by a whole second"), group: t("Edit"), keys: ["shift+left", "shift+right"] },
    { id: "start-here", title: t("Start the clip here"), group: t("Edit"), run: () => cutHere(desk, "start"), when: calm },
    { id: "end-here", title: t("End the clip here"), group: t("Edit"), run: () => cutHere(desk, "end"), when: calm },
    { id: "over", title: t("Start over"), group: t("Edit"), also: "new reset", run: desk.startOver, when: canUndo || desk.draft.savedAt !== null },
    { id: "tap", title: t("Tap"), group: t("Words"), keys: "space", run: () => tapNow(desk), when: Boolean(tapping), onlyKeys: true },
    { id: "tapping", title: t("Tap along"), group: t("Words"), also: "lyrics timing sync", run: () => startTapping(desk, "line"), when: calm && desk.lines.length > 0 },
    { id: "words", title: t("Open .lrc, .srt or .vtt"), group: t("Words"), also: "lyrics subtitles", run: () => pickFile(wordKinds, (file) => void desk.openWords(file)) },
    { id: "open", title: t("Open a song"), group: t("File"), keys: "mod+o", also: "music audio mp3", run: choose },
    { id: "sample", title: t("Use the sample song"), group: t("File"), run: desk.bringSample, when: desk.project.song.name !== "" },
    { id: "picture", title: t("Choose a picture"), group: t("File"), also: "background photo cover", run: () => pickFile(pictureKinds, (file) => void desk.openPicture(file)) },
    // The keys stay taken while words are tapped, or the browser would save the page.
    { id: "export", title: t("Export video"), group: t("File"), keys: "mod+s", also: "save mp4 webm download", run: () => (tapping ? toast.info(t("First finish the tapping"), { id: "tapping" }) : openExport()) },
    { id: "png", title: t("Save this picture"), group: t("File"), also: "png image", run: () => void take(pictureFile(desk)), when: ready },
    { id: "wav", title: t("Save the sound as WAV"), group: t("File"), run: () => void take(soundFile(desk)), when: ready },
    ...styleNames.map((style) => ({ id: `show-${style}`, title: t("Show: {name}", { name: showName(style) }), group: t("Show"), run: () => setLook({ style }), when: desk.look.style !== style })),
  ]);

  return (
    <DeskProvider value={desk}>
      <h1 className="hidden">Music video editor</h1>
      <div className="studio" data-tapping={tapping ? "" : undefined}>
        {intake.field}
        <Bar choose={choose} openExport={openExport} />
        <Shows />
        <section className="hall" aria-label={t("Stage")}>
          <div className="hall-top" ref={top}>
            <View frame={frame} />
            <Transport frame={frame}>
              <button type="button" className="knob transport-zoom" onClick={() => zoomer.current?.by(0.5)} aria-label={t("Show more of the song")}>
                <ZoomOut aria-hidden="true" size={20} />
              </button>
              <button type="button" className="knob transport-zoom" onClick={() => zoomer.current?.by(2)} aria-label={t("Look closer at the song")}>
                <ZoomIn aria-hidden="true" size={20} />
              </button>
            </Transport>
          </div>
          <Timeline zoomer={zoomer} />
        </section>
        {tapping ? <TapPad /> : <Panels stage={top} />}
        <ExportDialog open={exporting} close={() => setExporting(false)} />
      </div>
    </DeskProvider>
  );
}

function Bar({ choose, openExport }: { choose: () => void; openExport: () => void }) {
  const { song, project, undo, redo, canUndo, canRedo, tapping, draft, bringSample } = useDesk();
  const work = useWork();
  return (
    <div className="bar">
      <button type="button" className="button button-quiet bar-open" onClick={choose}>
        <FolderOpen aria-hidden="true" size={18} />
        <span translate="no">{t("Open a song")}</span>
      </button>
      <p className="bar-song">
        {song?.sample || !project.song.name ? (
          <span translate="no">{t("Sample song: {title}", { title: t("After midnight") })}</span>
        ) : (
          <>
            <span dir="auto" data-user-content="">
              {project.song.name}
            </span>
            <button type="button" className="textbutton" onClick={bringSample}>
              {t("Use the sample song")}
            </button>
          </>
        )}
      </p>
      {draft.refused ? (
        <p className="bar-saved" data-refused="" translate="no">
          {t("This browser does not keep drafts")}
        </p>
      ) : draft.pending || draft.savedAt ? (
        <p className="bar-saved" translate="no">
          {draft.pending ? t("Saving") : t("Kept on this device")}
        </p>
      ) : null}
      <div className="bar-steps">
        <button type="button" className="knob" onClick={undo} disabled={!canUndo || Boolean(tapping)} aria-label={t("Undo")}>
          <Undo2 aria-hidden="true" size={21} className="turns" />
        </button>
        <button type="button" className="knob" onClick={redo} disabled={!canRedo || Boolean(tapping)} aria-label={t("Redo")}>
          <Redo2 aria-hidden="true" size={21} className="turns" />
        </button>
      </div>
      <button type="button" className="button bar-export" onClick={openExport} disabled={Boolean(tapping)} title={tapping ? t("First finish the tapping") : undefined}>
        {work.state === "working" ? (
          <>
            <span className="bar-making">{t("Making the video, {count}%", { count: Math.round(work.part * 100) })}</span>
            <span className="bar-part" style={{ "--part": `${Math.round(work.part * 100)}%` } as React.CSSProperties} aria-hidden="true">
              {Math.round(work.part * 100)}%
            </span>
          </>
        ) : (
          t("Export video")
        )}
      </button>
    </div>
  );
}

const icons = { show: SlidersHorizontal, words: Captions, beat: Drum, backdrop: Image, clip: Scissors } as const;
const label = (panel: PanelName): string => ({ show: t("Show"), words: t("Words"), beat: t("Beat"), backdrop: t("Backdrop"), clip: t("Clip") })[panel];
const contents = { show: ShowPanel, words: WordsPanel, beat: BeatPanel, backdrop: BackdropPanel, clip: ClipPanel } as const;

function Panels({ stage }: { stage: RefObject<HTMLDivElement | null> }) {
  const { panel, setPanel, lines, typed } = useDesk();
  const body = useRef<HTMLDivElement>(null);
  const Content = contents[panel];
  // Writing the words and timing them are two steps in the same panel.
  const writing = panel === "words" && (typed !== null || !lines.length);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another panel, and the next step, start at the top
  useEffect(() => {
    if (!body.current) return;
    body.current.scrollTop = 0;
    // On a phone the page scrolls instead, below a stage that stays where it is.
    const hidden = (stage.current?.getBoundingClientRect().bottom ?? 0) - body.current.getBoundingClientRect().top;
    if (hidden > 0) window.scrollBy({ top: -hidden, behavior: "instant" });
  }, [panel, writing]);
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    const turn = getComputedStyle(event.currentTarget).direction === "rtl" && event.key !== "ArrowDown" && event.key !== "ArrowUp" ? -way : way;
    const next = panelNames[(panelNames.indexOf(panel) + turn + panelNames.length) % panelNames.length];
    setPanel(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <aside className="panel" aria-label={t("Settings")}>
      <div className="tabs" role="tablist" aria-label={t("Settings")} onKeyDown={walk}>
        {panelNames.map((name) => {
          const Icon = icons[name];
          return (
            <button key={name} id={`tab-${name}`} type="button" role="tab" aria-selected={panel === name} aria-controls="panel" tabIndex={panel === name ? 0 : -1} onClick={() => setPanel(name)}>
              <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
              <span translate="no">{label(name)}</span>
            </button>
          );
        })}
      </div>
      <div className="panel-body" id="panel" role="tabpanel" aria-labelledby={`tab-${panel}`} ref={body} tabIndex={-1}>
        <Content />
      </div>
    </aside>
  );
}
