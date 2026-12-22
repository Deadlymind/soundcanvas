import type { MetadataRoute } from "next";
import { appManifest } from "@/kit/manifest";
import { product } from "./product";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest(product.id, { description: product.description, themeColor: "#0b1238", backgroundColor: "#0b1238" });
}
