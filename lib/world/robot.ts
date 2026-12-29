// A giant machine to stand up to: a barrel of a body with a furnace in it, an open cockpit on top, six arms and what was
// welded on. In metres, its middle on the floor, its front towards z. The cockpit is measured from its own middle.
import type { Part } from "../beats/types";
import type { Vec3 } from "../types";

const DARK = "#2f2c31";
const INK = "#1c1a1d";
const BONE = "#ded2b6";
const GLOW = "#ffb52e";
export const ROBOT_HEIGHT = 7.9;
/** Where the middle of the cockpit is, and where the feet of whoever drives it are. */
export const COCKPIT_AT: Vec3 = [0, 5.3, 0.45];
export const DRIVER_AT: Vec3 = [0, 4.12, 0.4];

export const ROBOT_PARTS: Part[] = (() => {
  const p: Part[] = [];
  const add = (shape: Part["shape"], color: string, pos: Vec3, size: Vec3, rot?: Vec3, glow?: boolean) => p.push({ shape, color, pos, size, ...(rot ? { rot } : {}), ...(glow ? { glow } : {}) });
  add("sphere", DARK, [0, 3.7, 0], [2.9, 2.7, 2.3]);
  add("sphere", GLOW, [0, 3.35, 0.75], [1.5, 1.5, 1.1], undefined, true);
  for (const r of [0, 60, 120]) add("torus", INK, [0, 3.35, 0.8], [2, 2, 0.5], [0, 0, r]);
  for (const v of [-0.4, 0, 0.4]) { add("box", INK, [v, 3.35, 1.3], [0.07, 1.5, 0.08]); add("box", INK, [0, 3.35 + v, 1.3], [1.5, 0.07, 0.08]); }
  add("torus", "#4a4038", [0, 4.72, 0.1], [2.15, 2.15, 0.6], [90, 0, 0]);
  for (const x of [-1, 1]) {
    add("sphere", BONE, [x * 1.75, 4.85, 0], [1.5, 1.3, 1.5]);
    add("cylinder", DARK, [x * 2.3, 3.9, 0.2], [0.55, 1.4, 0.55], [0, 0, x * 14]);
    add("sphere", BONE, [x * 2.5, 3.1, 0.35], [1, 1.35, 1]);
    add("cylinder", DARK, [x * 2.55, 2.2, 0.6], [0.6, 1.2, 0.6], [14, 0, 0]);
    for (const f of [-0.22, 0, 0.22]) add("cone", INK, [x * 2.55 + f, 1.45, 0.75], [0.2, 0.7, 0.2], [180, 0, 0]);
    // Pots welded to the shoulders.
    add("cylinder", "#8d8a86", [x * 2.65, 5.1, 0.55], [0.95, 0.7, 0.95], [0, 0, x * -24]);
    // The upper arms curl over like tails.
    for (const [i, [ax, ay, s]] of [[1.45, 5.9, 0.62], [1.7, 6.6, 0.56], [1.75, 7.25, 0.5], [1.4, 7.7, 0.44]].entries()) add("sphere", i % 2 ? BONE : DARK, [x * ax, ay, -0.4], [s, s * 1.2, s]);
    add("torus", INK, [x * 1.05, 7.75, -0.4], [0.75, 0.75, 0.6], [0, 0, x * 30]);
    for (const [i, [ax, ay, s]] of [[2.7, 5.7, 0.5], [3.2, 6.2, 0.46], [3.35, 6.8, 0.4]].entries()) add("sphere", i % 2 ? BONE : DARK, [x * ax, ay, -0.2], [s, s * 1.2, s]);
    add("torus", INK, [x * 3.05, 7.1, -0.2], [0.6, 0.6, 0.5], [0, 0, x * 40]);
    // Legs.
    add("cylinder", DARK, [x * 0.95, 2.15, 0], [0.75, 1.5, 0.75], [0, 0, x * -12]);
    add("sphere", BONE, [x * 1.15, 1.4, 0.15], [0.95, 0.9, 0.95]);
    add("cylinder", DARK, [x * 1.2, 0.75, 0.05], [0.6, 1.1, 0.6]);
    add("box", "#3b373c", [x * 1.25, 0.2, 0.25], [1.1, 0.4, 1.5]);
    // What drips from it.
    for (const d of [0.4, 0.9]) add("capsule", BONE, [x * (d + 0.55), 4.15 - d * 0.35, 1.02 - d * 0.35], [0.22, 0.75, 0.2]);
  }
  return p;
})();

/** The cockpit is only its frame, so whoever sits in it can be seen. */
export const COCKPIT_PARTS: Part[] = [
  { shape: "torus", color: "#5b5148", pos: [0, 0, 0.25], size: [2.35, 2.35, 0.7] },
  { shape: "torus", color: "#a7793a", pos: [0, 0, 0.36], size: [2.14, 2.14, 0.3] },
  { shape: "sphere", color: "#8d8078", pos: [0, -0.05, -0.75], size: [2.1, 2.1, 0.5] },
  { shape: "box", color: "#4a4340", pos: [0, -0.9, 0.35], size: [1.5, 0.25, 0.5] },
  ...[-0.55, 0.55].flatMap((x): Part[] => [{ shape: "cylinder", color: INK, pos: [x, -0.5, 0.45], size: [0.06, 0.4, 0.06] }, { shape: "sphere", color: "#26242a", pos: [x, -0.28, 0.45], size: [0.13, 0.16, 0.13] }]),
  { shape: "box", color: GLOW, pos: [0, -0.62, 0.62], size: [0.4, 0.16, 0.04], glow: true },
];
