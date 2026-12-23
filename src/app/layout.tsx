import type { Metadata, Viewport } from "next";
import { Albert_Sans, Unbounded } from "next/font/google";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { LanguageRuntime } from "./language";
import { pageMetadata } from "./meta";
import { product } from "./product";
import { Shell } from "./shell";
import "./globals.css";

// The stand-ins of Next.js would also catch Arabic and Cyrillic letters, so globals.css brings its own.
const show = Unbounded({ subsets: ["latin"], variable: "--font-show", display: "swap", adjustFontFallback: false });
const text = Albert_Sans({ subsets: ["latin"], variable: "--font-text", display: "swap", adjustFontFallback: false });

export const metadata: Metadata = {
  ...pageMetadata("/", product.title),
  metadataBase: new URL(product.url),
  applicationName: product.name,
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
};
export const viewport: Viewport = { themeColor: "#0b1238", colorScheme: "light dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${show.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
