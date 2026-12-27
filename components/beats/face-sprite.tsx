"use client";
// Expression sprites worn on the head ball: each one is a small curved patch cut from the sheet, so it bends
// with the ball and squashes with it.
import { BufferGeometry, Float32BufferAttribute, PlaneGeometry, SRGBColorSpace, Texture, TextureLoader } from "three";
import { EYES, FACE_SHEET, MOUTHS, type Box, type EyesId, type MouthId } from "@/lib/beats/faces";
import { cn } from "@/lib/utils";

let sheet: Texture | null = null;
const waiting = new Set<() => void>();
/** The sheet, shared by every head. `ready` is called once when the picture has arrived. */
export function faceTexture(ready: () => void): Texture {
  if (!sheet) {
    sheet = new TextureLoader().load(FACE_SHEET.url, () => {
      waiting.forEach((f) => f());
      waiting.clear();
    });
    sheet.colorSpace = SRGBColorSpace;
    sheet.anisotropy = 8;
  }
  if (!sheet.image) waiting.add(ready);
  return sheet;
}

const cache = new Map<string, BufferGeometry>();
/** A patch of a ball of radius 1, facing +z, with its middle at (0, y). */
function patch(key: string, [x, y, w, h]: Box, unit: number, up: number): BufferGeometry {
  const have = cache.get(key);
  if (have) return have;
  const g = new PlaneGeometry(w * unit, h * unit, 14, 10);
  const p = g.attributes.position;
  const uv: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const [px, py] = [p.getX(i), p.getY(i)];
    uv.push((x + (px / (w * unit) + 0.5) * w) / FACE_SHEET.w, 1 - (y + (0.5 - py / (h * unit)) * h) / FACE_SHEET.h);
    const Y = py + up;
    p.setXYZ(i, px, Y, 1.025 * Math.sqrt(Math.max(0.03, 1 - px * px - Y * Y)));
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  cache.set(key, g);
  return g;
}
export const eyesPatch = (id: EyesId) => patch(`e-${id}`, EYES[id].box, 0.0152, 0.2);
export const mouthPatch = (id: MouthId) => (id === "cry" ? patch("m-cry", MOUTHS.cry.box, 0.0145, -0.06) : patch(`m-${id}`, MOUTHS[id].box, 0.0118, id === "dog" ? -0.34 : -0.44));

/** One sprite as a picture in the panel. */
export function Sprite({ box: [x, y, w, h], size = 44, className }: { box: Box; size?: number; className?: string }) {
  const k = Math.min((size - 6) / w, (size - 14) / h);
  return <span aria-hidden className={cn("block bg-no-repeat", className)} style={{ width: w * k, height: h * k, backgroundImage: `url(${FACE_SHEET.url})`, backgroundSize: `${FACE_SHEET.w * k}px ${FACE_SHEET.h * k}px`, backgroundPosition: `${-x * k}px ${-y * k}px` }} />;
}
