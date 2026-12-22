import type { Metadata } from "next";
import { product } from "./product";

const card = { url: "/social/en.png", width: 1200, height: 630, alt: "SoundCanvas: turn your music into animated videos" };

/** Title, description and social card of one page. */
export function pageMetadata(path: string, title: string, description: string = product.description): Metadata {
  const full = path === "/" ? `${product.name}: ${title}` : `${title} · ${product.name}`;
  return {
    title: full,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: product.name, url: path, title: full, description, images: [card] },
    twitter: { card: "summary_large_image", title: full, description, images: [card] },
  };
}
