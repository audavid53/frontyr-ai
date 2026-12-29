// Things that are more than one shape.
import type { AnimElement, Part } from "./types";

/** A racket, held along the forearm. */
export const RACKET: Partial<AnimElement> & Pick<AnimElement, "kind" | "name"> = { kind: "prop", name: "Racket", facing: 0, shape: "cylinder", size: [0.05, 0.6, 0.05], grip: "arm", parts: [
  { shape: "cylinder", color: "#2b2f4a", pos: [0, 0.16, 0], size: [0.026, 0.44, 0.026] },
  { shape: "torus", color: "#4a3b8f", pos: [0, 0.52, 0], size: [0.3, 0.36, 0.06] },
  ...[-0.08, -0.04, 0, 0.04, 0.08].flatMap((v): Part[] => [{ shape: "box", color: "#f2efe6", pos: [v, 0.52, 0], size: [0.005, 0.27, 0.004] }, { shape: "box", color: "#f2efe6", pos: [0, 0.52 + v * 1.3, 0], size: [0.22, 0.005, 0.004] }]),
] };
