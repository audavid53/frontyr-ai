// Types and a door to the Momentum rig's solver. engine.js is the rig's own file (README.md has the two changes): it puts itself on the
// global object, so it is imported for that and read back from there.
// Units: metres, kilograms, seconds, joules. Body axes: x forward, y up, z to the right. Yaw in radians.
import "./engine.js";

export interface V3 {
  x: number;
  y: number;
  z: number;
}
export type Joint = "hips" | "head" | "hL" | "hR" | "fL" | "fR";
export type Limb = "hL" | "hR" | "fL" | "fR";
export type MPose = Record<Joint, V3> & { yaw: number };
export interface MMove {
  rig: "body";
  m: { hips: number; chest: number; head: number; hand: number; foot: number };
  k: { leg: number; torso: number; neck: number; arm: number };
  carry: number;
  damp: number;
  loft: number;
  lag: number;
  slow: number;
  soft: number;
  refMass: number;
  grounded: boolean;
  box: { on: boolean; x: number; z: number; w: number; d: number; h: number; m: number };
  A: MPose;
  B: MPose & { step?: boolean; turned?: boolean };
  /** The strongest pose of a move that stays on the ground. */
  X: MPose | null;
  C: MPose;
  /** What was changed about the pose at the top of a jump, seen from the hips. */
  R: Partial<Record<"head" | "fL" | "fR", V3> & Record<"hL" | "hR", { a: number; l: number; z: number }>> | null;
  /** Below 0 lingers and then snaps, above 0 snaps and then eases. */
  fav: number;
  holdA: number;
  holdB: number;
  holdP: number;
  time: Record<string, number>;
  flow: number;
  blend: number;
  speed: number;
  landOn: string;
  rise: number;
  limp: number;
  flip: "" | "front" | "back" | "side" | "double";
  fall: boolean;
  throwIt: boolean;
  late: number;
  start: "hL" | "hR" | "floor";
  ball0: V3;
  touch: { kind: "none" | "hit" | "push" | "catch"; limb: Limb | "both"; obj: "ball" | "box"; speed: number };
}
export interface MSample extends Record<Joint | "chest" | "c", V3> {
  t: number;
  yaw: number;
  flip?: { ax: V3; a: number } | null;
  loose?: number;
  ground: boolean;
  ball: V3 | null;
  box: V3;
  held: string | null;
  E: { spring: number; motion: number; height: number };
}
export interface MPart {
  times: { load: number; push: number; off: number; top: number; land: number; dip: number; settle: number };
  segs: { n: string; d: number; l: number }[];
  sol: { fly: boolean; act: boolean; short: number; M: number; info: { E: number; impact: number; rise: number; air: number }; release: Record<string, unknown> };
  events: { hit?: { t: number; what: string; speed: number }; toss?: { t: number; speed: number }; grab?: { t: number }; miss?: number; moved?: number };
}
export interface Performance {
  samples: MSample[];
  end: number;
  parts: MPart[];
}
interface Engine {
  perform(moves: MMove[], world?: unknown): Performance;
  sampleAt(s: { samples: MSample[] }, t: number): MSample;
  com(s: MMove, p: MPose): V3;
  spine(head: V3): V3;
  toSwing(v: V3): { a: number; l: number; z: number };
  ballR(s: { carry: number }): number;
  rot(v: V3, yaw: number): V3;
  unrot(v: V3, yaw: number): V3;
}
export const Momentum = (globalThis as unknown as { Momentum: Engine }).Momentum;
