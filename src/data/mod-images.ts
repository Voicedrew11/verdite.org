// Mod screenshots, fetched from the modder's repo (pinned to a commit) and
// resized at build time. A picture that can't be fetched is left out rather
// than failing the whole site's build.

import { getImage } from "astro:assets";

export interface ShownImage {
  src: string;
  width: number;
  height: number;
}

const made = new Map<string, Promise<ShownImage | null>>();

export function screenshotImage(url: string, width_px: number): Promise<ShownImage | null> {
  const key = `${width_px}:${url}`;
  let image = made.get(key);
  if (!image) {
    image = make(url, width_px);
    made.set(key, image);
  }
  return image;
}

async function make(url: string, width_px: number): Promise<ShownImage | null> {
  try {
    const image = await getImage({ src: url, inferSize: true, width: width_px, format: "webp" });
    const width = Number(image.attributes.width) || width_px;
    const height = Number(image.attributes.height) || Math.round((width_px * 9) / 16);
    return { src: image.src, width, height };
  } catch (err) {
    console.warn(`[mods] screenshot left out, ${url}: ${String(err)}`);
    return null;
  }
}
