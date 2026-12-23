"use client";
import { Share2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { readableSize, SendMenu, save, toast } from "@/kit";
import { player } from "@/sound/player";
import { fadeAt } from "@/show/show";
import { clock, fineClock } from "@/ui/time";
import { useLocale } from "@/use-locale";
import { type Format, formatsFor, type Size, sizeOf, weightOf } from "@/video/formats";
import { type Desk, useDesk } from "./desk";
import { clearWork, freshen, markSeen, startWork, stopWork, useWork, type Work } from "./export-job";
import { nameFor, pictureFile, soundFile, type Takeaway, wordsFile } from "./extras";
import { Choice } from "./fields";
import { exportKey } from "./project";

const heights = [720, 1080, 1440, 2160] as const;
type Wish = { format: Format["id"] | null; lines: (typeof heights)[number]; fps: 30 | 60 };
const firstWish: Wish = { format: null, lines: 1080, fps: 30 };

function wishBefore(): Wish {
  try {
    const { format, lines, fps } = JSON.parse(localStorage.getItem(exportKey) ?? "{}") as Partial<Wish>;
    return { format: format === "mp4" || format === "webm" ? format : null, lines: heights.find((one) => one === lines) ?? firstWish.lines, fps: fps === 60 ? 60 : 30 };
  } catch {
    return firstWish;
  }
}

export function ExportDialog({ open, close }: { open: boolean; close: () => void }) {
  useLocale();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const work = useWork();
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) {
      freshen();
      element?.showModal();
    }
    if (!open && element?.open) element.close();
  }, [open]);
  useEffect(() => {
    if (open && (work.state === "done" || work.state === "failed")) markSeen();
  }, [open, work]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog without any help
    <dialog
      ref={dialog}
      className="export"
      aria-labelledby={id}
      onClose={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      {open ? (
        <div className="export-body">
          <header>
            <h2 id={id} translate="no">
              {work.state === "done" ? t("Your video is ready") : work.state === "working" ? t("Making the video") : t("Export video")}
            </h2>
            <button type="button" className="knob" onClick={close} aria-label={t("Close")}>
              <X aria-hidden="true" size={22} />
            </button>
          </header>
          {work.state === "working" ? <Working work={work} /> : work.state === "done" ? <Done work={work} /> : <Choose failed={work.state === "failed"} />}
        </div>
      ) : null}
    </dialog>
  );
}

function Choose({ failed }: { failed: boolean }) {
  const desk = useDesk();
  const { project, clip, song, missing } = desk;
  const [wish, setWish] = useState(wishBefore);
  const size = useMemo(() => ({ ...sizeOf(project.shape, wish.lines), fps: wish.fps }), [project.shape, wish.lines, wish.fps]);
  // What the browser can make. The last answer stays until the next one is there, or the window would jump.
  const [answer, setAnswer] = useState<{ size: Size; formats: readonly Format[] } | null>(null);
  const change = (part: Partial<Wish>) => {
    const next = { ...wish, ...part };
    setWish(next);
    try {
      localStorage.setItem(exportKey, JSON.stringify(next));
    } catch {
      // Then the choice lasts as long as this window.
    }
  };
  useEffect(() => {
    let active = true;
    const keep = (formats: readonly Format[]) => {
      if (active) setAnswer({ size, formats });
    };
    formatsFor(size).then(keep, () => keep([]));
    return () => {
      active = false;
    };
  }, [size]);
  const formats = answer?.formats;
  const format = formats?.find((one) => one.id === wish.format) ?? formats?.[0];
  const seconds = clip.end - clip.start;

  return (
    <>
      {failed ? (
        <p className="problem" role="alert">
          {t("The video could not be made.")} {t("Try a smaller size, or close other tabs to free some memory.")}
        </p>
      ) : null}
      {formats && !formats.length ? (
        <p className="problem" role="alert">
          {wish.lines > 1080 || wish.fps > 30 ? t("This device cannot make videos of this size. Choose a smaller one.") : t("This browser cannot make videos. Use a current Chrome, Edge, Firefox or Safari. Picture, sound and words can be saved here.")}
        </p>
      ) : null}
      {formats && formats.length > 1 ? (
        <Choice
          label={t("File")}
          value={format?.id ?? "mp4"}
          options={formats.map((one) => ({ value: one.id, label: one.ending === "mp4" ? "MP4" : "WebM" }))}
          onChange={(next) => change({ format: next })}
        />
      ) : null}
      {format ? (
        <p className="hint">
          {format.id === "live"
            ? t("This browser films the clip while it plays, so it takes as long as the clip. Keep this tab in front.")
            : format.ending === "webm"
              ? t("Good for web pages and most video sites.")
              : format.everywhere
                ? t("Plays on phones, on video sites and in editing programs.")
                : t("This browser can only add Opus sound to an MP4. Some players stay silent with it, so WebM is the safer choice.")}
        </p>
      ) : null}
      <Choice label={t("Size")} value={wish.lines} options={heights.map((one) => ({ value: one, label: one === 2160 ? "4K" : `${one}p` }))} onChange={(next) => change({ lines: next })} />
      <Choice
        label={t("Pictures a second")}
        value={wish.fps}
        options={[
          { value: 30, label: "30" },
          { value: 60, label: "60" },
        ]}
        onChange={(fps) => change({ fps })}
      />
      <p className="export-sum" translate="no">
        <bdi>
          {size.width} × {size.height}
        </bdi>
        <bdi>{fineClock(seconds)}</bdi>
        <span>{t("up to {size}", { size: readableSize(weightOf(size, seconds)) })}</span>
      </p>
      <button type="button" className="button export-go" disabled={!song || !format || answer?.size !== size} onClick={() => format && void make(desk, format, size)}>
        {song ? t("Export video") : missing ? t("Open the song first") : t("The song is not ready yet")}
      </button>
      <Others lines={wish.lines} />
    </>
  );
}

/** The other files. */
function Others({ lines }: { lines: number }) {
  const desk = useDesk();
  const [last, setLast] = useState<Takeaway | null>(null);
  const keep = async (wanted: Takeaway | Promise<Takeaway>) => {
    const it = await wanted;
    if (!("problem" in it)) save(it.blob, it.name, { quiet: true });
    setLast(it);
  };
  return (
    <section className="export-more" aria-label={t("Save something else")}>
      <h3 translate="no">{t("Save something else")}</h3>
      <div className="textbuttons">
        <button type="button" className="textbutton" onClick={() => void keep(pictureFile(desk, lines))} disabled={!desk.song}>
          {t("This picture as PNG")}
        </button>
        <button type="button" className="textbutton" onClick={() => void keep(soundFile(desk))} disabled={!desk.song}>
          {t("The sound as WAV")}
        </button>
        {desk.lines.some((line) => line.at !== null) ? (
          <>
            <button type="button" className="textbutton" onClick={() => void keep(wordsFile(desk, "lrc"))}>
              {t("The words as .lrc")}
            </button>
            <button type="button" className="textbutton" onClick={() => void keep(wordsFile(desk, "srt"))}>
              {t("The words as .srt")}
            </button>
          </>
        ) : null}
      </div>
      <Kept last={last} />
    </section>
  );
}

/** How the last saving went, right beside its buttons. A message at the edge would lie on top of them in a low window. */
function Kept({ last }: { last: Takeaway | null }) {
  const line = useRef<HTMLParagraphElement>(null);
  // On a phone it lies below the edge of the window.
  useEffect(() => {
    if (last) line.current?.scrollIntoView({ block: "nearest" });
  }, [last]);
  return last && "problem" in last ? (
    <p ref={line} className="problem" role="alert" translate="no">
      {last.problem} {last.advice}
    </p>
  ) : (
    <p ref={line} className="export-kept" role="status" translate="no">
      {last ? t("Saved {name}, {size}", { name: last.name, size: readableSize(last.blob.size) }) : null}
    </p>
  );
}

async function make(desk: Desk, format: Format, size: Size): Promise<void> {
  const { song, clip, paint, title } = desk;
  if (!song) return;
  // Packing pictures needs the whole device, and the song would stutter.
  player.pause();
  const end = await startWork(
    { draw: (c, time) => paint(c, size.width, size.height, time), level: (time) => fadeAt(time, clip), sound: song.sound, clip, size, format, title },
    nameFor(desk, format.ending),
  );
  // The window says itself how it went. Without it, a message does.
  const open = document.querySelector<HTMLDialogElement>("dialog.export")?.open;
  if (end instanceof File) save(end, end.name, { quiet: open });
  else if (end === "failed" && !open) toast.error(t("The video could not be made."), { description: t("Try a smaller size, or close other tabs to free some memory.") });
}

function Working({ work }: { work: Extract<Work, { state: "working" }> }) {
  const percent = Math.round(work.part * 100);
  const left = work.left === null ? "" : work.left < 60 ? plural(Math.max(1, Math.ceil(work.left)), "About {count} second left", "About {count} seconds left") : plural(Math.round(work.left / 60), "About {count} minute left", "About {count} minutes left");
  return (
    <>
      <p className="export-percent" translate="no">
        {percent}%
      </p>
      <progress max={100} value={percent} aria-label={t("Making the video")} />
      <p className="hint" role="status">
        {left || t("Getting ready")}
      </p>
      <p>{t("You can close this window and go on. The video is saved when it is done.")}</p>
      <div className="buttons">
        <button type="button" className="button button-quiet" onClick={stopWork}>
          {t("Stop")}
        </button>
      </div>
    </>
  );
}

function Done({ work: { file, address, seconds, width, height } }: { work: Extract<Work, { state: "done" }> }) {
  const [again, setAgain] = useState(false);
  const facts = { size: readableSize(file.size), time: seconds < 59.5 ? t("{count} s", { count: Math.max(1, Math.round(seconds)) }) : clock(seconds) };
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  return (
    <>
      {/* biome-ignore lint/a11y/useMediaCaption: the words are part of the picture */}
      <video src={address} controls playsInline style={{ aspectRatio: `${width} / ${height}` }} />
      <p>
        <strong dir="auto" data-user-content="">
          {file.name}
        </strong>
        <span className="export-facts" role="status" translate="no">
          {again ? t("Saved again. {size}, made in {time}", facts) : t("Saved. {size}, made in {time}", facts)}
        </span>
      </p>
      <div className="buttons">
        <button
          type="button"
          className="button"
          onClick={() => {
            save(file, file.name, { quiet: true });
            setAgain(true);
          }}
        >
          {t("Save again")}
        </button>
        {canShare ? (
          <button type="button" className="button button-quiet" onClick={() => void navigator.share({ files: [file] }).catch(() => undefined)}>
            <Share2 aria-hidden="true" size={18} />
            {t("Share")}
          </button>
        ) : null}
        <SendMenu like={{ name: file.name, type: file.type }} make={() => [file]} className="button button-quiet" />
        <button type="button" className="textbutton" onClick={clearWork}>
          {t("Make another one")}
        </button>
      </div>
    </>
  );
}
