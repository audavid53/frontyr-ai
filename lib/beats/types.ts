// The beat editor's document. A character is seven balls (hips, chest, head, hands, feet); a beat is one
// action by one element, described by the properties a director gives an animator. Beats sit anywhere on
// an endless timeline and may overlap. Shots hold the layout: where everyone stands and where the camera is.
import type { Primitive, Vec3 } from "@/lib/types";

export const BALLS = ["hips", "chest", "head", "handL", "handR", "footL", "footR"] as const;
export type Ball = (typeof BALLS)[number];
export const BALL_LABEL: Record<Ball, string> = { hips: "Hips", chest: "Chest", head: "Head", handL: "Left hand", handR: "Right hand", footL: "Left foot", footR: "Right foot" };
/** The colours of the tracked balls in the lesson this rig is based on. */
export const BALL_COLOR: Record<Ball, string> = { hips: "#0fae7c", chest: "#19d3c5", head: "#c9dd2f", handL: "#23a7ff", handR: "#ff4b34", footL: "#1767ea", footR: "#b32a20" };

export const SPACINGS = ["ease-in-out", "ease-in", "ease-out", "constant", "snap-hold"] as const;
export type Spacing = (typeof SPACINGS)[number];
export const SPACING_LABEL: Record<Spacing, string> = { "ease-in-out": "Ease in and out", "ease-in": "Ease in (speeds up)", "ease-out": "Ease out (slows down)", constant: "Constant", "snap-hold": "Snap, then hold" };

export const PATHS = ["none", "straight", "arc", "curve", "bounce"] as const;
export type PathShape = (typeof PATHS)[number];
export const PATH_LABEL: Record<PathShape, string> = { none: "In place", straight: "Straight line", arc: "Arc (up and over)", curve: "Curve (sideways bend)", bounce: "Bounces" };

export const INTENTS = ["neutral", "confident", "playful", "panicked", "tired", "sad", "angry", "sneaky"] as const;
export type Intent = (typeof INTENTS)[number];

/** What can be regenerated, or locked, on its own. */
export const LAYERS = ["pose", "arcs", "timing", "path", "spacing", "weight", "secondary", "intent"] as const;
export type Layer = (typeof LAYERS)[number];

export interface Attach {
  to: string;
  ball: Ball;
}

export interface Beat {
  id: string;
  /** Element id. */
  el: string;
  /** Move id (lib/beats/moves.ts); "custom" plays `keys`. */
  move: string;
  /** What the director asked for, in words. */
  text: string;
  label: string;
  /** Seconds from the start of the timeline. */
  start: number;
  dur: number;
  antic: { secs: number; text: string };
  action: string;
  settle: { secs: number; text: string; pose?: string };
  /** `to` is the travel in metres from wherever the element stands; `height` lifts an arc; `bend` pushes a curve sideways. */
  path: { shape: PathShape; to: Vec3; height: number; bend: number };
  spacing: Spacing;
  /** 0 light … 1 heavy. */
  weight: number;
  /** The ball that starts the move: the others follow it down the chain. */
  driver: Ball;
  force: string;
  secondary: { amount: number; text: string };
  intent: Intent;
  /** 0…1: how far the intent bends the poses. */
  feeling: number;
  /** The way it faces at the end, in degrees (0 = towards the default camera). Missing = no turn. */
  turn?: number;
  /** Hand-made changes to a key pose: key name → ball → metres moved, in world axes. */
  edits?: Record<string, Partial<Record<Ball, Vec3>>>;
  /** Motion drawn for this beat alone: every ball with its own keys at its own times. It replaces the move's poses. */
  free?: FreeMotion;
  /** 0…1: how far hands, chest and head bow away from the straight line between two key poses. Missing = 0. */
  arc?: number;
  /** Words spoken during the beat, on top of whatever the body does. */
  speech?: { line: string; /** 0 murmured … 1 shouted with the whole body. */ energy: number };
  /** The face it wears; missing parts follow the intent, and the mouth follows the words. */
  face?: { eyes?: string; mouth?: string };
  /** Older AI beats: whole poses in the three phases. */
  keys?: CustomKey[];
  /** Props: who has it when the beat ends. */
  catchBy?: Attach;
  locks?: Layer[];
}

export interface ArcKey {
  /** 0…1 through the whole beat. */
  t: number;
  /** Body heights from the floor point the character stood on when the beat began: x = its left, y = up, z = the way it faced. */
  p: Vec3;
}
export interface FreeMotion {
  balls: Partial<Record<Ball, ArcKey[]>>;
  /** Where the head turns and tips, in degrees against the body. */
  look?: { t: number; yaw: number; pitch: number }[];
}

export interface CustomKey {
  phase: "antic" | "action" | "settle";
  /** 0…1 through the phase. */
  at: number;
  /** Body heights, x = its left, y = up, z = forward, from the point on the floor between its feet. */
  balls: Partial<Record<Ball, Vec3>>;
}

export interface AnimElement {
  id: string;
  kind: "character" | "prop";
  name: string;
  color: string;
  accent: string;
  /** Metres. */
  height: number;
  build: "slim" | "average" | "stocky";
  hair: "none" | "tuft" | "long";
  cloth: "none" | "outfit" | "skirt" | "cape";
  /** Props. */
  shape: Primitive | "tree";
  size: Vec3;
  pos: Vec3;
  facing: number;
  pose?: string;
  /** Expression sprites, or plain dots for eyes. Missing = sprites. */
  face?: "sprites" | "dots";
  /** Props: carried from the start. */
  attach?: Attach;
  /** The project character this stands for. */
  refId?: string;
}

export const COMPOSITIONS = ["thirds", "centre", "lead", "hero", "small", "diagonal", "two-shot", "over-shoulder", "free"] as const;
export type Composition = (typeof COMPOSITIONS)[number];
export const SIZES = ["wide", "full", "medium", "close"] as const;
export type Size = (typeof SIZES)[number];

export interface CameraSetup {
  pos: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fov: number;
}

export interface Shot {
  id: string;
  name: string;
  start: number;
  dur: number;
  rule: Composition;
  size: Size;
  /** Who the shot is about; the second one is who they play against. */
  on: string[];
  camera: CameraSetup;
  /** The camera ends here (a move across the shot). */
  cameraEnd?: CameraSetup;
  /** Ride along with the main subject, 0…1. */
  follow: number;
  /** Where elements are placed when the shot opens. Elements without a mark carry on from the shot before. */
  marks: Record<string, { pos: Vec3; facing: number; pose?: string }>;
}

export const STYLES = {
  feature: { label: "Feature cartoon", blurb: "Clear wind-ups, deep landings, soft overlap. Measured from the palm tree lesson.", squash: 1, exaggerate: 1, overlap: 1, steps: 0 },
  snappy: { label: "Snappy TV", blurb: "Bigger poses, quicker changes, strong stretch.", squash: 1.5, exaggerate: 1.2, overlap: 0.7, steps: 0 },
  anime: { label: "Action on twos", blurb: "Held drawings, 12 poses a second, hips and chest split apart.", squash: 0.5, exaggerate: 1.12, overlap: 1.5, steps: 12 },
  natural: { label: "Natural", blurb: "Smaller poses and almost no squash, for believable bodies.", squash: 0.2, exaggerate: 0.85, overlap: 0.8, steps: 0 },
} as const;
export type StyleId = keyof typeof STYLES;

export interface AnimDoc {
  v: 1;
  style: StyleId;
  elements: AnimElement[];
  beats: Beat[];
  shots: Shot[];
  /** The World place used as the set. */
  envId?: string;
  sky: string;
  floor: string;
}

export const emptyDoc = (): AnimDoc => ({ v: 1, style: "feature", elements: [], beats: [], shots: [], sky: "#dbe9ef", floor: "#cddcae" });

/** Where the content ends. The timeline itself has no end. */
export const docEnd = (d: Pick<AnimDoc, "beats" | "shots">) => Math.max(0, ...d.beats.map((b) => b.start + b.dur), ...d.shots.map((s) => s.start + s.dur));

export const LIMITS = { beat: [0.1, 60], phase: [0, 30], travel: 60, elements: 60, beats: 5000 } as const;
