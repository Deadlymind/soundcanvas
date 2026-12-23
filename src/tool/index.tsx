"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Download, Music2, RotateCcw } from "lucide-react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Studio, Formats, Slider, type Format } from "./Studio";
import {
  download,
  downloadFailure,
  MediaIssue,
  message,
  timecode,
} from "./media";
import { decode } from "./decode";
import { overview, waveFile } from "./clip";
import {
  demoStyle,
  drawSpectrum,
  originalBeat,
  palettes,
  modes,
  type Settings,
} from "./spectrum";
import "./studio.css";

function example() {
  const a = new AudioBuffer({
    sampleRate: 24000,
    length: 24000 * 16,
    numberOfChannels: 1,
  });
  a.getChannelData(0).set(originalBeat(24000, 16));
  return a;
}
const hundredths = (t: number) => Math.round(t * 100) / 100;

export default function SoundCanvas() {
  const lang = useLocale();
  const audioInput = useRef<HTMLInputElement>(null);
  const [audio, setAudio] = useState<AudioBuffer | null>(null);
  const [settings, setSettings] = useState(demoStyle);
  const look = { ...settings, title: settings.title ?? t("After midnight") };
  const [format, setFormat] = useState<Format>("16:9");
  const [name, setName] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<MediaIssue>();
  const [start, setStart] = useState(0);
  const [len, setLen] = useState(16);
  const [seek, setSeek] = useState({ time: 0 });

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        setAudio(example());
      } catch {
        setError(
          new MediaIssue("Audio previews require Web Audio. Try a modern browser."),
        );
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const total = audio?.duration || 16;
  const maxLen = Math.min(180, total - start);
  const selected = Math.min(len, maxLen);
  const colors = look.colors ?? palettes[look.theme];
  const wave = useMemo(
    () =>
      audio &&
      overview(audio)
        .map((v, i) => {
          const h = Math.max(1, Math.round(46 * Math.sqrt(v)));
          return "M" + (i * 4 + 2) + " " + (48 - h) + "v" + 2 * h;
        })
        .join(""),
    [audio],
  );
  function update(opts: Partial<Settings>) {
    setSettings((prior) => ({ ...prior, ...opts }));
  }
  function clip(s: number, l: number) {
    setStart(s);
    setLen(l);
    setSeek({ time: 0 });
  }
  async function load(file?: File) {
    if (!file) return;
    setWaiting(true);
    setError(undefined);
    try {
      const next = await decode(file, 600);
      setAudio(next);
      setName(file.name);
      update({
        title: Array.from(file.name.replace(/\.[^.]+$/, ""))
          .slice(0, 52)
          .join(""),
        artist: "",
      });
      setLen(Math.min(30, next.duration));
      setStart(0);
      setSeek({ time: 0 });
    } catch (e) {
      setError(message(e));
    } finally {
      setWaiting(false);
    }
  }
  function reset() {
    setAudio(example());
    setName("");
    setSettings(demoStyle);
    setStart(0);
    setLen(16);
    setFormat("16:9");
    setSeek({ time: 0 });
    setError(undefined);
  }
  function saveAudio() {
    if (!audio) return;
    setError(undefined);
    try {
      download(waveFile(audio, start, selected), "soundcanvas.wav");
    } catch (e) {
      setError(message(e, downloadFailure));
    }
  }
  return (
    <Studio
      slug="soundcanvas"
      lang={lang}
      title="Music visualizer"
      subtitle="Turn your sound into moving artwork. Export a clip with its original audio."
      name="soundcanvas"
      badge={name ? "Your track" : "Original demo"}
      duration={selected}
      error={error}
      dismissError={() => setError(undefined)}
      waiting={waiting || !audio}
      format={format}
      audio={audio}
      audioStart={start}
      seek={seek}
      draw={(c, w, h, time) => {
        if (audio) drawSpectrum(c, w, h, audio, start + time, look);
      }}
      actions={
        <>
          <input
            hidden
            type="file"
            ref={audioInput}
            accept="audio/*"
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button type="button" className="cut-action" onClick={reset}>
            <RotateCcw size={16} />
            Sample beat
          </button>
          <button
            type="button"
            className="cut-action cut-save"
            onClick={() => audioInput.current?.click()}
          >
            <Music2 size={16} />
            Choose audio
          </button>
        </>
      }
      timeline={
        <div className="cut-group">
          <div className="cut-row">
            <AudioLines size={19} />
            <strong
              dir="auto"
              translate="no"
              data-user-content={name ? "" : undefined}
              style={{ overflowWrap: "anywhere" }}
            >
              {name || t("After midnight · Demo")}
            </strong>
            <span className="cut-mono">{timecode(total)}</span>
          </div>
          <svg
            className="cut-wave"
            aria-hidden="true"
            width="100%"
            height="48"
            viewBox="0 0 1024 96"
            preserveAspectRatio="none"
          >
            <path
              d={wave || ""}
              stroke="currentColor"
              strokeWidth="2.5"
              opacity="0.58"
            />
            <rect
              x={(1024 * start) / total}
              width={Math.max(1, (1024 * selected) / total)}
              y="1"
              height="94"
              fill="var(--accent)"
              fillOpacity=".19"
              stroke="var(--accent)"
              strokeWidth="2"
            />
          </svg>
          <div className="cut-pair">
            <Slider
              label="Start"
              value={start}
              max={Math.max(0, Math.floor(total * 100 + 1e-6) - 10) / 100}
              step={0.01}
              unit="s"
              onChange={(v) => clip(v, len)}
            />
            <Slider
              label="Clip length"
              unit="s"
              min={0.1}
              value={hundredths(selected)}
              max={hundredths(maxLen)}
              step={0.01}
              onChange={(v) =>
                clip(start, v === hundredths(maxLen) ? maxLen : v)
              }
            />
          </div>
          <div className="cut-row">
            <button
              type="button"
              className="cut-action"
              onClick={() => clip(0, Math.min(180, total))}
            >
              {total > 180 ? "First 3 minutes" : "Use full track"}
            </button>
            <button type="button" className="cut-action" onClick={saveAudio}>
              <Download size={16} />
              <span translate="no">{t("Download WAV")}</span>
            </button>
            <span className="cut-small">
              Audio up to 65 MB and 10 minutes. Export clips up to 3 minutes.
            </span>
          </div>
        </div>
      }
      controls={
        <>
          <section>
            <h2>Visualizer</h2>
            <div className="cut-options">
              {modes.map((mode) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => update({ mode })}
                  aria-pressed={mode === look.mode}
                >
                  {mode}
                </button>
              ))}
            </div>
            <div className="cut-swatches">
              {(Object.keys(palettes) as Settings["theme"][]).map((theme) => (
                <button
                  type="button"
                  key={theme}
                  title={theme}
                  aria-label={theme}
                  aria-pressed={!look.colors && theme === look.theme}
                  style={{
                    background:
                      "linear-gradient(135deg," +
                      palettes[theme].slice(1).join(",") +
                      ")",
                  }}
                  onClick={() => update({ theme, colors: undefined })}
                />
              ))}
              <span className="cut-small" translate="no">
                {t(look.theme)}
                {look.colors ? " *" : ""}
              </span>
            </div>
            <div className="cut-swatches">
              {colors.map((color, i) => (
                <input
                  key={i}
                  type="color"
                  value={color}
                  aria-label={"RGB " + (i + 1)}
                  title={color}
                  onChange={(e) => {
                    const next = colors.slice();
                    next[i] = e.currentTarget.value;
                    update({ colors: next });
                  }}
                />
              ))}
              <span className="cut-small">RGB</span>
            </div>
            <Slider
              label="Sensitivity"
              min={20}
              max={200}
              unit="%"
              value={look.amount}
              onChange={(amount) => update({ amount })}
            />
            <Slider
              label="Detail"
              min={24}
              max={168}
              step={12}
              value={look.detail}
              onChange={(detail) => update({ detail })}
            />
            <label className="cut-check">
              <input
                type="checkbox"
                checked={look.particles}
                onChange={(e) => update({ particles: e.target.checked })}
              />
              Drifting particles
            </label>
          </section>
          <section>
            <h2>Credits</h2>
            <label className="cut-label">
              Track title
              <input
                className="cut-input"
                dir="auto"
                maxLength={52}
                value={look.title}
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            <label className="cut-label">
              Artist
              <input
                className="cut-input"
                dir="auto"
                maxLength={48}
                value={look.artist}
                onChange={(e) => update({ artist: e.target.value })}
              />
            </label>
          </section>
          <section>
            <h2>Canvas shape</h2>
            <Formats value={format} set={setFormat} />
          </section>
        </>
      }
    />
  );
}
