"use client";

import { useEffect, useRef } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { paintPreview } from "../tool/media";
import { demoStyle, drawSpectrum, originalBeat } from "../tool/spectrum";

export function DemoArtwork({ headline }: { headline: string }) {
  const lang = useLocale();
  const ref = useRef<HTMLCanvasElement>(null);
  const title = t("After midnight");

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (lang === "en" || !canvas || !ctx) return;
    // The JPEG has English credits baked in. Render the same visualizer for
    // other languages without opening an audio context or playing any sound.
    const sampleRate = 24000;
    const samples = originalBeat(sampleRate, 1);
    const audio = {
      sampleRate,
      numberOfChannels: 1,
      getChannelData: () => samples,
    };
    return paintPreview(() => {
      ctx.save();
      try {
        drawSpectrum(ctx, canvas.width, canvas.height, audio, 0.625, {
          ...demoStyle,
          title,
        });
      } finally {
        ctx.restore();
      }
    });
  }, [lang, title]);

  if (lang === "en")
    return (
      <img
        src="/example.jpg"
        alt={headline}
        width="1024"
        height="620"
        fetchPriority="high"
      />
    );
  return (
    <canvas
      ref={ref}
      lang={lang}
      translate="no"
      width={1280}
      height={720}
      role="img"
      aria-label={t(headline)}
    >
      {title}
    </canvas>
  );
}
