// The visitor's own picture behind the show.
import { Issue } from "@/sound/issue";
import { type Colours, coloursOf } from "./colour";
import type { Picture } from "./show";

const finest = 2560;

export async function readPicture(file: Blob): Promise<Picture> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    // Drawings without a size of their own get one.
    const width = image.naturalWidth || 1600;
    const height = image.naturalHeight || 900;
    // Copied to a canvas of a sensible size, so that a photo from a camera does not slow down every frame.
    const scale = Math.min(1, finest / Math.max(width, height));
    const canvas = sheet(width * scale, height * scale);
    canvas.c.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { image: canvas.image, width: canvas.width, height: canvas.height };
  } catch {
    throw new Issue("This browser cannot read that picture.", {}, "Save it as JPG, PNG or WebP and try again.");
  } finally {
    URL.revokeObjectURL(address);
  }
}

function sheet(width: number, height: number): { image: HTMLCanvasElement; c: CanvasRenderingContext2D; width: number; height: number } {
  const image = document.createElement("canvas");
  image.width = Math.max(1, Math.round(width));
  image.height = Math.max(1, Math.round(height));
  const c = image.getContext("2d");
  if (!c) throw new Error("This browser gives no canvas.");
  c.imageSmoothingQuality = "high";
  return { image, c, width: image.width, height: image.height };
}

/** Blurs by making the picture small in steps and large again. That works the same in every browser. */
export function blurred(picture: Picture, blur: number): Picture {
  if (blur <= 0) return picture;
  const most = Math.min(1280, picture.width);
  const times = 1 + (blur / 100) * 5.4;
  const target = { width: Math.max(4, most / 2 ** times), ratio: picture.height / picture.width };
  let now: Picture = picture;
  const step = (width: number) => {
    const next = sheet(width, width * target.ratio);
    next.c.drawImage(now.image, 0, 0, next.width, next.height);
    now = { image: next.image, width: next.width, height: next.height };
  };
  for (let width = Math.min(picture.width / 2, most); width > target.width; width /= 2) step(width);
  step(target.width);
  for (let width = target.width * 2; width < most; width *= 2) step(width);
  step(most);
  return now;
}

/** Four colours for the show, taken from the picture. */
export function coloursFrom(picture: Picture): Colours {
  const { c, width, height } = sheet(96, 96);
  c.drawImage(picture.image, 0, 0, width, height);
  return coloursOf(c.getImageData(0, 0, width, height).data);
}
