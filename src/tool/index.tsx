"use client";
import { useEffect, useRef, useState } from "react";
import { AudioLines, Music2, RotateCcw } from "lucide-react";
import { Studio, Formats, Slider, type Format } from "./Studio";
import { message, timecode } from "./media";
import { decode } from "./decode";
import {
  drawSpectrum,
  originalBeat,
  palettes,
  modes,
  type Look,
} from "./spectrum";
import "./studio.css";

const initial: Look = {
  theme: "Ultraviolet",
  mode: "Orbit",
  title: "After midnight",
  artist: "SoundCanvas",
  particles: true,
  amount: 113,
  detail: 96,
};
function example() {
  const a = new AudioBuffer({
    sampleRate: 24000,
    length: 24000 * 16,
    numberOfChannels: 1,
  });
  a.getChannelData(0).set(originalBeat(24000, 16));
  return a;
}
const tenths = (t: number) => Math.floor(t * 10) / 10;

export default function SoundCanvas() {
  const audioInput = useRef<HTMLInputElement>(null);
  const [audio, setAudio] = useState<AudioBuffer | null>(null);
  const [look, setLook] = useState(initial);
  const [format, setFormat] = useState<Format>("16:9");
  const [name, setName] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState(0);
  const [len, setLen] = useState(16);
  const [seek, setSeek] = useState({ time: 0 });

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        setAudio(example());
      } catch {
        setError("Audio previews require Web Audio. Try a modern browser.");
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const total = tenths(audio?.duration || 16);
  const maxLen = tenths(Math.min(180, Math.round((total - start) * 10) / 10));
  function update(opts: Partial<Look>) {
    setLook({ ...look, ...opts });
  }
  function clip(s: number, l: number) {
    setStart(s);
    setLen(Math.min(l, Math.round((total - s) * 10) / 10));
    setSeek({ time: 0 });
  }
  async function load(file?: File) {
    if (!file) return;
    setWaiting(true);
    setError("");
    try {
      const next = await decode(file, 600);
      setAudio(next);
      setName(file.name);
      update({
        title: file.name.replace(/\.[^.]+$/, "").slice(0, 52),
        artist: "",
      });
      setLen(Math.min(30, tenths(next.duration)));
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
    setLook(initial);
    setStart(0);
    setLen(16);
    setFormat("16:9");
    setSeek({ time: 0 });
    setError("");
  }
  return (
    <Studio
      slug="soundcanvas"
      title="Music visualizer"
      subtitle="Turn your sound into moving artwork. Export a clip with its original audio."
      name="soundcanvas"
      badge={name ? "Your track" : "Original demo"}
      duration={len}
      error={error}
      waiting={waiting || !audio}
      format={format}
      audio={audio}
      audioStart={start}
      seek={seek}
      draw={(c, w, h, t) => {
        if (audio) drawSpectrum(c, w, h, audio, start + t, look);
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
            <strong style={{ overflowWrap: "anywhere" }}>
              {name || "After midnight · Demo"}
            </strong>
            <span className="cut-mono">{timecode(total)}</span>
          </div>
          <div className="cut-pair">
            <Slider
              label="Start"
              value={start}
              max={Math.max(0, Math.round((total - 0.1) * 10) / 10)}
              step={0.1}
              unit="s"
              onChange={(v) => clip(v, len)}
            />
            <Slider
              label="Clip length"
              unit="s"
              min={0.1}
              value={len}
              max={maxLen}
              step={0.1}
              onChange={(v) => clip(start, v)}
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
              {(Object.keys(palettes) as Look["theme"][]).map((theme) => (
                <button
                  type="button"
                  key={theme}
                  title={theme}
                  aria-label={theme}
                  aria-pressed={theme === look.theme}
                  style={{
                    background:
                      "linear-gradient(135deg," +
                      palettes[theme].slice(1).join(",") +
                      ")",
                  }}
                  onClick={() => update({ theme })}
                />
              ))}
              <span className="cut-small">{look.theme}</span>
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
                maxLength={52}
                value={look.title}
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            <label className="cut-label">
              Artist
              <input
                className="cut-input"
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
