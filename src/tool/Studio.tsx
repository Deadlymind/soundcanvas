import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import {
  Camera,
  Clapperboard,
  Play,
  Pause,
  Square,
  Download,
} from "lucide-react";
import {
  clamp,
  download,
  downloadFailure,
  MediaIssue,
  message,
  paintPreview,
  timecode,
} from "./media";

const recordingFailure = "Recording failed. Try 720p or another browser.";

function describeIssue(issue: MediaIssue, lang: string) {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(issue.values)) {
    values[key] = value.toLocaleString(lang);
  }
  return t(issue.message, values);
}

function secondsFormat(lang: string) {
  return new Intl.NumberFormat(lang, {
    style: "unit",
    unit: "second",
    unitDisplay: "long",
    maximumFractionDigits: 2,
  });
}

export type Ctx = CanvasRenderingContext2D;
export type Draw = (
  c: Ctx,
  w: number,
  h: number,
  time: number,
  running: boolean,
) => void;
export type Format = "16:9" | "1:1" | "9:16" | "4:5";
export function Formats({
  value,
  set,
}: {
  value: Format;
  set: (v: Format) => void;
}) {
  return (
    <div className="cut-options">
      {(["16:9", "1:1", "9:16", "4:5"] as const).map((f) => (
        <button
          type="button"
          key={f}
          aria-pressed={value === f}
          onClick={() => set(f)}
        >
          {f}
        </button>
      ))}
    </div>
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const lang = useLocale();
  const display =
    unit === "s"
      ? secondsFormat(lang).format(value)
      : unit === "%"
        ? (value / 100).toLocaleString(lang, { style: "percent" })
        : value.toLocaleString(lang) + unit;
  return (
    <div className="cut-slider">
      <span>
        {label}{" "}
        {unit === "s" ? (
          <span>
            <input
              key={value}
              className="cut-number"
              type="number"
              inputMode="decimal"
              aria-label={label}
              defaultValue={value}
              min={min}
              max={max}
              step={step}
              onBlur={(e) => {
                const raw = e.currentTarget.valueAsNumber;
                const next = Number.isFinite(raw)
                  ? clamp(Math.round(raw * 100) / 100, min, max)
                  : value;
                e.currentTarget.value = String(next);
                if (next !== value) onChange(next);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") e.currentTarget.value = String(value);
                if (e.key === "Enter" || e.key === "Escape")
                  e.currentTarget.blur();
              }}
            />{" "}
            {unit}
          </span>
        ) : (
          <output translate="no">{display}</output>
        )}
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={display}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(+e.target.value)}
      />
    </div>
  );
}

type Props = {
  slug: string;
  lang: string;
  title: ReactNode;
  subtitle: string;
  name: string;
  actions: ReactNode;
  controls: ReactNode;
  timeline?: ReactNode;
  badge: string;
  draw: Draw;
  duration: number;
  format: Format;
  audio?: AudioBuffer | null;
  audioStart?: number;
  audioLoop?: boolean;
  error?: MediaIssue;
  dismissError?: () => void;
  seek?: { time: number };
  waiting?: boolean;
  beforePreview?: ReactNode;
  overlay?: ReactNode;
  drag?: (x: number, y: number, dx: number, dy: number) => void;
};

function recordingFormat(hasSound: boolean) {
  const choices = hasSound
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ];
  return typeof MediaRecorder === "undefined"
    ? ""
    : choices.find((v) => MediaRecorder.isTypeSupported(v));
}

export function Studio({
  slug,
  lang,
  title,
  subtitle,
  name,
  actions,
  controls,
  timeline,
  badge,
  draw,
  duration,
  format,
  audio,
  audioStart = 0,
  audioLoop = false,
  error,
  dismissError,
  seek,
  waiting,
  beforePreview,
  overlay,
  drag,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stop = useRef<((abort?: boolean) => void) | null>(null);
  const [mode, setMode] = useState<"ready" | "playing" | "exporting">("ready");
  const [time, setTime] = useState(0);
  const [fault, setFault] = useState<MediaIssue>();
  const [size, setSize] = useState(720);
  const exporting = mode === "exporting";
  const [x, y] = format.split(":").map(Number);
  const w = x > y ? (size * 16) / 9 : size;
  const h = x > y ? size : Math.round((size * y) / x / 2) * 2;
  const displayTime = clamp(time, 0, duration);
  const issue = error ?? fault;
  const seconds = useMemo(() => secondsFormat(lang), [lang]);
  const percent = useMemo(
    () => new Intl.NumberFormat(lang, { style: "percent" }),
    [lang],
  );
  const playLabel = t(
    exporting ? "Cancel export" : mode === "ready" ? "Play" : "Pause",
  );

  useEffect(() => {
    if (mode === "exporting") return;
    const c = ref.current!.getContext("2d")!;
    return paintPreview(() => {
      c.save();
      try {
        draw(c, w, h, displayTime, mode !== "ready");
      } finally {
        c.restore();
      }
    });
  }, [draw, w, h, displayTime, mode, lang]);
  useEffect(() => {
    const cancel = () => {
      if (document.hidden && stop.current) {
        stop.current(true);
        setFault(
          new MediaIssue(
            "Playback stopped. Keep this tab visible while recording.",
          ),
        );
      }
    };
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancel);
      stop.current?.(true);
    };
  }, [duration, seek, audio, audioStart, waiting]);
  useEffect(() => {
    if (!seek) return;
    setTime(seek.time);
    setFault(undefined);
  }, [seek]);

  async function run(record: boolean) {
    if (stop.current) {
      stop.current(true);
      return;
    }
    setFault(undefined);
    dismissError?.();
    let stream: MediaStream | undefined, rec: MediaRecorder | undefined;
    let ctx: AudioContext | undefined;
    let frame = 0,
      ended = false,
      discard = false;
    const chunks: Blob[] = [];
    const startAt = record || displayTime >= duration - 0.005 ? 0 : displayTime;
    function cleanup() {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close();
    }
    function done(abort = false) {
      if (ended) return;
      discard = abort;
      ended = true;
      stop.current = null;
      cancelAnimationFrame(frame);
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          discard = true;
          cleanup();
          setFault(new MediaIssue(recordingFailure));
        }
      } else cleanup();
      if (record) setTime(displayTime);
      setMode("ready");
    }
    stop.current = done;
    try {
      const canvas = ref.current!;
      setMode(record ? "exporting" : "playing");
      setTime(startAt);
      if (record) {
        const mime = recordingFormat(Boolean(audio));
        if (!mime || !canvas.captureStream)
          throw new MediaIssue(
            "To export video, your browser must support canvas recording. Try a recent version of Chrome, Edge, Firefox or Safari.",
          );
        stream = canvas.captureStream(30);
      }
      let src: AudioBufferSourceNode | undefined;
      if (audio) {
        ctx = new AudioContext();
        await ctx.resume();
        if (ended) return;
        src = ctx.createBufferSource();
        src.buffer = audio;
        src.loop = audioLoop;
        if (stream) {
          const destination = ctx.createMediaStreamDestination();
          src.connect(destination);
          destination.stream
            .getAudioTracks()
            .forEach((track) => stream!.addTrack(track));
        } else {
          src.connect(ctx.destination);
        }
      }
      if (record && document.fonts?.status === "loading") {
        await document.fonts.ready;
        if (ended) return;
      }
      const c = canvas.getContext("2d")!;
      function render(t: number) {
        c.save();
        try {
          draw(c, w, h, t, true);
        } finally {
          c.restore();
        }
      }
      render(startAt);
      if (stream) {
        if (
          !stream.getVideoTracks().length ||
          (audio && !stream.getAudioTracks().length)
        )
          throw new MediaIssue(recordingFailure);
        rec = new MediaRecorder(stream, {
          mimeType: recordingFormat(Boolean(audio)),
          videoBitsPerSecond: size === 720 ? 6000000 : 11000000,
        });
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onerror = () => {
          discard = true;
          done(true);
          setFault(new MediaIssue(recordingFailure));
        };
        rec.onstop = () => {
          if (!ended) {
            done(true);
            setFault(new MediaIssue(recordingFailure));
            return;
          }
          cleanup();
          if (discard) return;
          try {
            const mime = rec!.mimeType || chunks[0]?.type || "video/webm";
            download(
              new Blob(chunks, { type: mime }),
              name + (mime.includes("mp4") ? ".mp4" : ".webm"),
            );
          } catch (e) {
            setFault(message(e, downloadFailure));
          }
        };
        rec.start(1000);
      }
      const began = ctx?.currentTime ?? performance.now() / 1000;
      src?.start(began, audioStart + startAt, duration - startAt);
      function tick(now: number) {
        if (ended) return;
        const t =
          startAt + Math.max(0, (ctx?.currentTime ?? now / 1000) - began);
        if (record) {
          try {
            render(Math.min(t, duration));
          } catch {
            done(true);
            setFault(new MediaIssue(recordingFailure));
            return;
          }
        }
        setTime(Math.min(duration, t));
        if (t >= duration) {
          done();
          return;
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    } catch (e) {
      if (ended) return;
      done(true);
      setFault(
        message(
          e,
          record
            ? recordingFailure
            : "Could not play the audio. Try another file or browser.",
        ),
      );
    }
  }

  async function image() {
    setFault(undefined);
    dismissError?.();
    try {
      let canvas = ref.current;
      if (!canvas) return;
      if (document.fonts?.status === "loading") {
        // Playback or the language can change while the font loads. Render
        // the frame requested at click time without touching the live canvas.
        await document.fonts.ready;
        canvas = document.createElement("canvas");
        canvas.lang = lang;
        canvas.width = w;
        canvas.height = h;
        const c = canvas.getContext("2d");
        if (!c) throw new Error();
        draw(c, w, h, displayTime, mode === "playing");
      }
      canvas.toBlob((blob) => {
        if (!blob?.size) {
          setFault(new MediaIssue("Could not capture the image."));
          return;
        }
        try {
          download(blob, name + ".png");
        } catch (e) {
          setFault(message(e, downloadFailure));
        }
      }, "image/png");
    } catch {
      setFault(new MediaIssue("Could not capture the image."));
    }
  }

  return (
    <div className={slug + " cut-studio"}>
      <div className="cut-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <fieldset disabled={exporting || waiting} className="cut-row">
          {actions}
        </fieldset>
      </div>
      {issue && (
        <div className="cut-error" role="alert">
          <span translate="no">{describeIssue(issue, lang)}</span>
          <button
            type="button"
            onClick={() => {
              setFault(undefined);
              dismissError?.();
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      <div className="cut-grid">
        <section className="cut-main">
          <div className="cut-player">
            <div className="cut-bar">
              <span className="cut-badge" translate="no">
                <i />
                {t(exporting ? "Recording" : badge)}
              </span>
              <div className="cut-row">
                <span className="cut-dims">
                  {w} × {h}
                </span>
                <select
                  className="cut-resolution"
                  aria-label="Export resolution"
                  disabled={mode !== "ready"}
                  value={size}
                  onChange={(e) => setSize(+e.target.value)}
                >
                  <option value={720}>720p</option>
                  <option value={1080}>1080p</option>
                </select>
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Save current frame as PNG"
                  title="Save frame as PNG"
                  disabled={exporting || waiting}
                  onClick={image}
                >
                  <Camera size={16} />
                </button>
              </div>
            </div>
            {beforePreview}
            <div className="cut-shell">
              <div
                className="cut-screen"
                style={{ width: "min(100%, " + (w / h) * 59 + "vh)" }}
              >
                <canvas
                  ref={ref}
                  width={w}
                  height={h}
                  lang={lang}
                  translate="no"
                  aria-label={t(name + " video preview")}
                  style={{
                    touchAction: drag ? "none" : "auto",
                    cursor: drag ? "move" : "default",
                  }}
                  onPointerDown={(e) => {
                    if (drag && !exporting)
                      e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (
                      !drag ||
                      exporting ||
                      !e.currentTarget.hasPointerCapture(e.pointerId)
                    )
                      return;
                    const r = e.currentTarget.getBoundingClientRect();
                    drag(
                      (e.clientX - r.left) / r.width,
                      (e.clientY - r.top) / r.height,
                      e.movementX / r.width,
                      e.movementY / r.height,
                    );
                  }}
                />
                {overlay}
              </div>
            </div>
            <div className="cut-transport">
              <button
                type="button"
                className="cut-icon cut-play"
                disabled={waiting}
                translate="no"
                title={playLabel}
                aria-label={playLabel}
                onClick={() => void run(false)}
              >
                {exporting ? (
                  <Square size={16} />
                ) : mode === "ready" ? (
                  <Play size={16} fill="currentColor" />
                ) : (
                  <Pause size={16} fill="currentColor" />
                )}
              </button>
              <span>{timecode(displayTime)}</span>
              <input
                type="range"
                aria-label="Seek preview"
                aria-valuetext={seconds.format(displayTime)}
                min={0}
                max={duration}
                step={0.01}
                value={displayTime}
                disabled={exporting}
                onChange={(e) => {
                  stop.current?.(true);
                  setTime(+e.target.value);
                }}
              />
              <span>{timecode(duration)}</span>
              <button
                type="button"
                className="cut-action cut-save"
                disabled={waiting || mode === "playing"}
                onClick={() => void run(true)}
              >
                {exporting ? (
                  <>
                    <Square size={15} />
                    <span translate="no">
                      {t("Cancel {progress}", {
                        progress: percent.format(
                          Math.floor((100 * displayTime) / duration) / 100,
                        ),
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    Export video
                  </>
                )}
              </button>
            </div>
          </div>
          <p className="cut-hint" role="status">
            <Clapperboard size={14} />{" "}
            <span translate="no">
              {t(
                waiting
                  ? "Reading your file…"
                  : exporting
                    ? "Keep this tab visible until your video downloads."
                    : "Your browser records video in real time as WebM or MP4. Use the camera button to save a frame as PNG.",
              )}
            </span>
          </p>
          {timeline && (
            <fieldset className="cut-timeline" disabled={exporting || waiting}>
              {timeline}
            </fieldset>
          )}
        </section>
        <fieldset className="cut-controls" disabled={exporting || waiting}>
          {controls}
        </fieldset>
      </div>
    </div>
  );
}
