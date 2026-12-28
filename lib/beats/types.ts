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
  /** The few whole-body poses this beat is told in. They replace the move's poses; everything between them is worked out. */
  poses?: BodyKey[];
  /** The feeling the poses were drawn with. Choosing another one bends them. */
  drawnFor?: Intent;
  /** 0…1: how strongly contacts, solid things, balance, gravity and follow-through correct the drawn poses. */
  physics?: number;
  /** The beat as one physical action: a wind-up, an action and an end. A spring rig works out everything between. It takes the place of the move's poses. */
  rig?: RigMove;
  /** A new drawing only every this many frames, for this character while the beat plays. Missing = as the style has it. */
  on?: 2 | 3 | 4;
  /** How the direction was understood, in a sentence or two. */
  reading?: string;
  /** Motion drawn ball by ball, each with its own keys. Alone it is the whole beat; with `poses` it replaces just those balls. */
  free?: FreeMotion;
  /** 0…1: how far hands, chest and head bow away from the straight line between two key poses. Missing = 0. */
  arc?: number;
  /** Words spoken during the beat, on top of whatever the body does. */
  speech?: { line: string; /** 0 murmured … 1 shouted with the whole body. */ energy: number; /** What the speaker wants from the listener. It sets the posture under the words. */ aim?: Aim };
  /** The face it wears; missing parts follow the intent, and the mouth follows the words. */
  face?: { eyes?: string; mouth?: string };
  /** Older AI beats: whole poses in the three phases. */
  keys?: CustomKey[];
  /** Props: who has it when the beat ends. */
  catchBy?: Attach;
  locks?: Layer[];
}

export const JOINTS = ["elbowL", "elbowR", "kneeL", "kneeR"] as const;
export type Joint = (typeof JOINTS)[number];
export const JOINT_LABEL: Record<Joint, string> = { elbowL: "Left elbow", elbowR: "Right elbow", kneeL: "Left knee", kneeR: "Right knee" };
export type End = "handL" | "handR" | "footL" | "footR";
export const isEnd = (b: string | null | undefined): b is End => !!b && /^(?:hand|foot)[LR]$/.test(b);
/** A shoulder against its resting place: up and forward, body heights. */
export type Shoulder = [up: number, forward: number];

/** One storytelling pose of a beat. Positions are in body heights from the floor point the character stood on when the beat began: x = its left, y = up, z = the way it faced then. */
export interface BodyKey {
  id: string;
  name: string;
  /** 0…1 through the beat: when the pose is reached. */
  t: number;
  /** How the body travels from the pose before into this one. */
  ease: Spacing;
  /** Seconds it stays before setting off again. It floats a little, it never freezes. */
  hold: number;
  balls: Record<Ball, Vec3>;
  /** Balls that rest on something here. A ball in contact in two poses running does not move between them. */
  contacts?: Ball[];
  shoulders?: { L: Shoulder; R: Shoulder };
  /** −1 squashed … 1 stretched: the whole pose folds or lengthens and keeps its volume. */
  stretch?: number;
  /** Degrees turned from the way it faced when the beat began. */
  turn?: number;
  /** Shoulders turned against the hips, degrees. */
  twist?: number;
  /** Head turned and tipped against the body, degrees. */
  look?: [number, number];
  /** Where an elbow or knee points, as a direction in the body's own axes. Missing = worked out. */
  bends?: Partial<Record<Joint, Vec3>>;
  /** Hands and feet turned, tipped and rolled, degrees. */
  turns?: Partial<Record<End, Vec3>>;
}

/** What the rig is pulled by. The chest, elbows and knees follow from these. */
export const RIG_BALLS = ["hips", "head", "handL", "handR", "footL", "footR"] as const;
export type RigBall = (typeof RIG_BALLS)[number];
/** Body heights from the floor point the character stood on when the beat began (x = its left, y = up, z = the way it faced), and degrees turned from there. */
export type RigPose = Record<RigBall, Vec3> & { turn: number };
export const RIG_STAGES = ["windup", "action", "end"] as const;
export type RigStage = (typeof RIG_STAGES)[number];
export const FLIPS = ["front", "back", "side", "double"] as const;
export type Flip = (typeof FLIPS)[number];
export const TOUCHES = ["hit", "push", "throw", "catch", "pick"] as const;
export interface RigTouch {
  kind: (typeof TOUCHES)[number];
  limb: End | "both";
  /** The object it touches. */
  with: string;
}
/** One physical action. Where it starts is wherever the character is, so beats join by themselves. */
export interface RigMove {
  windup: RigPose;
  /** On the ground: the strongest moment, such as the fist at the end of a punch. */
  action?: RigPose;
  /** In the air: parts of the highest pose that were changed by hand, seen from the hips in the body's own axes. The rest is predicted. */
  top?: Partial<Record<Exclude<RigBall, "hips">, Vec3>>;
  end: RigPose;
  air: boolean;
  /** Body heights it rises in the air. Missing = whatever the wind-up is good for. */
  rise?: number;
  flip?: Flip;
  /** From the action on, only weight, bones and the floor decide. */
  fall?: boolean;
  /** −1 lingers in the wind-up and then goes, 0 as physics has it, 1 is there at once and eases in. */
  snap: number;
  /** 0.3…2: strength of the springs. */
  power: number;
  /** The action takes this many times as long as physics gives it. Missing = 1. */
  pace?: number;
  /** Frames held at 24 a second. */
  holds?: { start?: number; windup?: number; action?: number };
  touch?: RigTouch;
}

export const AIMS = ["explain", "persuade", "confide", "tease", "refuse", "admit"] as const;
export type Aim = (typeof AIMS)[number];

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
  /** How this character goes about things (lib/beats/acting.ts). */
  manner?: string;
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
  /** Tilt to the side, degrees. */
  roll?: number;
}

export const CAMERA_MOVES = ["push-in", "pull-back", "close-up", "side-tracking", "backward-tracking", "vertical-arc", "arc-180", "arc-360", "pendulum", "crane-down", "drone", "fpv", "pov", "selfie"] as const;
export type CameraMoveId = (typeof CAMERA_MOVES)[number];
export interface CameraMove {
  id: CameraMoveId;
  /** 0.25…2: how far it goes, 1 = as named. */
  amount: number;
  /** Play it from its end to its start. */
  reverse?: boolean;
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
  /** A ready-made camera move, starting from `camera`. It takes the place of `cameraEnd`. */
  move?: CameraMove;
  /** How the camera's travel is shared out over the shot. Missing = ease in and out. */
  spacing?: Spacing;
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
  /** Numbers measured from beats that worked, kept so new beats can learn from them (lib/beats/library.ts). */
  references?: Reference[];
}

/** What was measured in a piece of motion: how it is built, never the motion itself. */
export interface Reference {
  id: string;
  name: string;
  /** Words that call it up. */
  tags: string[];
  /** Seconds: getting ready, the main move, coming to rest. */
  secs: { ready: number; move: number; rest: number };
  /** Number of storytelling poses. */
  poses: number;
  /** The ball that leads, and how many frames (24 a second) the others follow it by. */
  lead: Ball;
  late: Partial<Record<Ball, number>>;
  /** Share of the main move at which the leading ball is fastest: under .4 it bursts out, over .6 it falls in. */
  peak: number;
  /** How far the head strays from a straight line, as a share of the distance. */
  arc: number;
  lesson: string;
}

export const emptyDoc = (): AnimDoc => ({ v: 1, style: "feature", elements: [], beats: [], shots: [], sky: "#dbe9ef", floor: "#cddcae" });

/** Where the content ends. The timeline itself has no end. */
export const docEnd = (d: Pick<AnimDoc, "beats" | "shots">) => Math.max(0, ...d.beats.map((b) => b.start + b.dur), ...d.shots.map((s) => s.start + s.dur));

export const LIMITS = { beat: [0.1, 60], phase: [0, 30], travel: 60, elements: 60, beats: 5000 } as const;
