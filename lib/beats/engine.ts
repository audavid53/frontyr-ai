// Turns beats into motion. Pure: the same document and time always give the same picture, so scrubbing,
// playing, exporting and testing agree.
//
// How it works, following the "everything is a bouncing ball" idea:
//   1. Each beat places key poses in its anticipation, action and settle, and moves a floor point (the
//      root) along its path with its spacing.
//   2. Every ball runs through its own keys on a smooth curve, so each one draws its own arc.
//   3. The balls are then pulled apart in time: the driver leads and the others arrive later, link by link.
//   4. Speed stretches a ball along its travel, a hit squashes it, and its volume stays the same.
import type { Vec3 } from "@/lib/types";
import { BALLS, RIG_BALLS, STYLES, type AnimDoc, type AnimElement, type Attach, type Ball, type Beat, type BodyKey, type End, type FreeMotion, type Intent, type Joint, type RigBall, type RigPose, type Shoulder, type Spacing, type Touch, JOINTS } from "./types";
import { mirror, mix, mixShoulder, poseOf, POSES, type Pose } from "./poses";
import { moveOf, type Move, type Phase } from "./moves";
import { arcThrough, bow, bowSpans } from "./arcs";
import { clean, type Solid } from "./physics";
import { AIM_POSTURE } from "./aims";
import { FACE_OF, isEyes, isMouth, isWhole, type EyesId, type MouthId } from "./faces";
import { solveRig, startOf, withWindup, type RigThing, type Solved } from "./rig";
import { mouthAt, speechGesture, speechPlan, type SpeechPlan } from "./speech";

const RAD = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Character axes (x = its left, z = forward) to world axes, for a facing in degrees. */
export const rotY = (v: Vec3, deg: number): Vec3 => {
  const s = Math.sin(deg * RAD);
  const c = Math.cos(deg * RAD);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
};
/** The same direction written as the closest turn from `from`. */
const nearest = (deg: number, from: number) => from + ((((deg - from) % 360) + 540) % 360) - 180;

/* ───────────── spacing and paths ───────────── */

const SNAP = 0.35;
export function spacingAt(kind: Spacing, u: number): number {
  const x = clamp(u, 0, 1);
  if (kind === "constant") return x;
  if (kind === "ease-in") return x * x;
  if (kind === "ease-out") return 1 - (1 - x) * (1 - x);
  if (kind === "snap-hold") return 1 - (1 - Math.min(1, x / SNAP)) ** 3;
  return smooth(x);
}
/** The moment (0…1) at which that spacing has covered `p` of the way. */
export function spacingTime(kind: Spacing, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let a = 0;
  let b = 1;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (spacingAt(kind, m) < p) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/**
 * A swing between two keys already starts and ends at rest. This pulls it towards one side, so that Spacing shows on
 * moves whose keys all sit outside the action, such as a crouch.
 */
function pull(kind: Spacing, u: number, even: boolean): number {
  if (u <= 0 || u >= 1) return u;
  if (kind === "ease-in") return u ** 1.7;
  if (kind === "ease-out") return 1 - (1 - u) ** 1.7;
  if (kind === "snap-hold") return 1 - (1 - Math.min(1, u / 0.6)) ** 2;
  // Undo the rest at both ends: the same distance every frame.
  return kind === "constant" && even ? 0.5 - Math.sin(Math.asin(1 - 2 * u) / 3) : u;
}
/** The time to read a move's keys at, once its spacing has pulled at every swing that touches the action. */
function pulled(b: Beat, m: Move, ts: number[]): (t: number) => number {
  const ph = phases(b);
  const even = m.spacing !== "constant";
  if (b.spacing === "ease-in-out" || (b.spacing === "constant" && !even)) return (t) => t;
  return (t) => {
    const i = ts.findIndex((x, n) => t >= x && t < (ts[n + 1] ?? -1));
    if (i < 0) return t;
    const [a, z] = [ts[i], ts[i + 1]];
    if (z <= ph.antic + 0.001 || a >= ph.antic + ph.action - 0.001) return t;
    return a + (z - a) * pull(b.spacing, (t - a) / (z - a), even);
  };
}

/** Heights of a ball let go at 1, at `u` of its bounces (0…1), each hop keeping 55% of the height. */
export function bounceAt(u: number, hops = 4): number {
  const keep = 0.55;
  const T = Array.from({ length: hops }, (_, i) => (i === 0 ? 1 : 2 * Math.sqrt(keep ** i)));
  let t = clamp(u, 0, 1) * T.reduce((a, b) => a + b, 0);
  for (let i = 0; i < hops; i++) {
    if (t <= T[i] || i === hops - 1) {
      if (i === 0) return Math.max(0, 1 - t * t);
      const x = clamp(t / T[i], 0, 1);
      return 4 * keep ** i * x * (1 - x);
    }
    t -= T[i];
  }
  return 0;
}

/** Offset from the start after `p` of the path. */
export function pathAt(path: Beat["path"], p: number): Vec3 {
  if (path.shape === "none") return [0, 0, 0];
  const v: Vec3 = [path.to[0] * p, path.to[1] * p, path.to[2] * p];
  if (path.shape === "arc") v[1] += 4 * path.height * p * (1 - p);
  if (path.shape === "bounce") v[1] += path.height * bounceAt(p);
  if (path.shape === "curve") {
    const L = Math.hypot(path.to[0], path.to[2]) || 1;
    const side = path.bend * Math.sin(Math.PI * p);
    v[0] += (path.to[2] / L) * side;
    v[2] += (-path.to[0] / L) * side;
  }
  return v;
}

/** Seconds of each phase; anticipation and settle shrink when the beat is too short for them. */
export function phases(b: Pick<Beat, "dur" | "antic" | "settle">) {
  const dur = Math.max(0.05, b.dur);
  const k = Math.min(1, (dur * 0.9) / Math.max(1e-6, b.antic.secs + b.settle.secs));
  const antic = b.antic.secs * k;
  const settle = b.settle.secs * k;
  return { antic, action: dur - antic - settle, settle, dur };
}

/* ───────────── curves ───────────── */

/** Monotone cubic through (ts, xs): smooth, and never swings past a key that nobody drew. */
export function curve(ts: number[], xs: number[]): (t: number) => number {
  const n = ts.length;
  if (n === 1) return () => xs[0];
  const h = Array.from({ length: n - 1 }, (_, i) => Math.max(1e-6, ts[i + 1] - ts[i]));
  const d = h.map((w, i) => (xs[i + 1] - xs[i]) / w);
  const m = xs.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    if (d[i - 1] * d[i] <= 0) return 0;
    const w1 = 2 * h[i] + h[i - 1];
    const w2 = h[i] + 2 * h[i - 1];
    return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  });
  return (t) => {
    if (t <= ts[0]) return xs[0];
    if (t >= ts[n - 1]) return xs[n - 1];
    let i = 0;
    while (t > ts[i + 1]) i++;
    const u = (t - ts[i]) / h[i];
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * xs[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (-2 * u3 + 3 * u2) * xs[i + 1] + (u3 - u2) * h[i] * m[i + 1];
  };
}
const curve3 = (ts: number[], xs: Vec3[]) => {
  const f = [0, 1, 2].map((i) => curve(ts, xs.map((v) => v[i])));
  return (t: number): Vec3 => [f[0](t), f[1](t), f[2](t)];
};

/* ───────────── intent ───────────── */

/** What a feeling does to every pose (body heights, character axes) and to the way the body moves. */
const FEEL: Record<Intent, { hips?: Vec3; chest?: Vec3; head?: Vec3; hands?: Vec3; shoulders?: Shoulder; shake?: number; bounce?: number }> = {
  neutral: {},
  confident: { shoulders: [-0.012, -0.02], chest: [0, 0.02, -0.015], head: [0, 0.03, -0.01], hands: [0.03, 0, 0] },
  playful: { shoulders: [0.008, 0], hips: [0.02, 0, 0], head: [-0.03, 0.01, 0], hands: [0.04, 0.05, 0], bounce: 0.018 },
  panicked: { shoulders: [0.045, 0], chest: [0, 0.02, -0.03], head: [0, 0.01, -0.04], hands: [0.07, 0.17, 0.03], shake: 0.014 },
  tired: { shoulders: [-0.02, 0.03], hips: [0, -0.03, 0], chest: [0, -0.06, 0.05], head: [0, -0.1, 0.1], hands: [-0.02, -0.07, 0.04] },
  sad: { shoulders: [-0.012, 0.035], hips: [0, -0.01, 0], chest: [0, -0.04, 0.03], head: [0, -0.08, 0.08], hands: [-0.05, -0.04, 0.03] },
  angry: { shoulders: [0.03, 0.02], hips: [0, -0.03, 0], chest: [0, -0.01, 0.06], head: [0, -0.03, 0.1], hands: [0.05, 0.03, 0.02], shake: 0.004 },
  sneaky: { shoulders: [0.035, 0.03], hips: [0, -0.08, -0.02], chest: [0, -0.1, 0.05], head: [0, -0.12, 0.1], hands: [-0.05, 0.16, 0.12] },
};
/** How a feeling changes the pace: timing suggestions use it (lib/beats/direct.ts). */
export const TEMPO: Record<Intent, number> = { neutral: 1, confident: 1.05, playful: 0.95, panicked: 0.72, tired: 1.45, sad: 1.35, angry: 0.85, sneaky: 1.3 };

function feel(p: Pose, intent: Intent, k: number): Pose {
  const f = FEEL[intent];
  if (!k || intent === "neutral") return p;
  const b = p.balls;
  const h = f.hands ?? [0, 0, 0];
  return {
    ...p,
    balls: { ...b, hips: add(b.hips, f.hips ?? [0, 0, 0], k), chest: add(b.chest, f.chest ?? [0, 0, 0], k), head: add(b.head, f.head ?? [0, 0, 0], k), handL: add(b.handL, h, k), handR: add(b.handR, [-h[0], h[1], h[2]], k) },
  };
}

/* ───────────── compile ───────────── */

/** Everything about a character at one moment, before the balls are pulled apart in time. */
interface Raw {
  root: Vec3;
  yaw: number;
  twist: number;
  look: [number, number];
  /** World metres, relative to the root. */
  off: Record<Ball, Vec3>;
  rig?: Rig;
  /** The whole body turned over: a world axis and radians. */
  over?: Over;
}
export interface Over {
  ax: Vec3;
  a: number;
}
/** A direction or offset turned over with the body. */
export function overturn(v: Vec3, o?: Over): Vec3 {
  if (!o || Math.abs(o.a) < 1e-4) return v;
  const [c, s] = [Math.cos(o.a), Math.sin(o.a)];
  const k = o.ax;
  const d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d];
}
/** The parts of a pose that are not balls. */
export interface Rig {
  L: Shoulder;
  R: Shoulder;
  /** −1 squashed … 1 stretched. */
  stretch: number;
  /** Where each elbow and knee points (body axes), and how much that counts against the worked-out bend. */
  bends: Record<Joint, { v: Vec3; k: number }>;
  turns: Record<End, Vec3>;
}
const ENDS = ["handL", "handR", "footL", "footR"] as const;
const NO_RIG: Rig = { L: [0, 0], R: [0, 0], stretch: 0, bends: Object.fromEntries(JOINTS.map((j) => [j, { v: [0, 0, 1], k: 0 }])) as Rig["bends"], turns: Object.fromEntries(ENDS.map((e) => [e, [0, 0, 0]])) as unknown as Rig["turns"] };
function mixRig(a: Rig, b: Rig, t: number): Rig {
  if (t <= 0 || a === b) return a;
  if (t >= 1) return b;
  return {
    L: mixShoulder(a.L, b.L, t),
    R: mixShoulder(a.R, b.R, t),
    stretch: a.stretch + (b.stretch - a.stretch) * t,
    bends: Object.fromEntries(JOINTS.map((j) => {
      const [p, q] = [a.bends[j], b.bends[j]];
      // A side that leaves the bend to the rig takes the direction of the other, so it only fades.
      return [j, { v: lerp3(p.k ? p.v : q.v, q.k ? q.v : p.v, t), k: p.k + (q.k - p.k) * t }];
    })) as Rig["bends"],
    turns: Object.fromEntries(ENDS.map((e) => [e, lerp3(a.turns[e], b.turns[e], t)])) as unknown as Rig["turns"],
  };
}
const rigOfPose = (p: Pose): Rig => (p.shoulders ? { ...NO_RIG, L: p.shoulders.L, R: p.shoulders.R } : NO_RIG);
interface Segment {
  t0: number;
  t1: number;
  beat?: Beat;
  at: (local: number) => Raw;
  lag: Record<Ball, number>;
}
interface Overlay {
  t0: number;
  t1: number;
  beat: Beat;
  region: "arms" | "head";
  /** Offsets from the chest in body heights, character axes. */
  at: (local: number) => { balls: Partial<Record<Ball, Vec3>>; look: [number, number]; rig: Rig };
  weight: (local: number) => number;
}
/** Motion laid over whatever the body does, added to it: speech, and free motion during another beat. */
interface Added {
  t0: number;
  t1: number;
  beat: Beat;
  balls: Partial<Record<Ball, (local: number) => Vec3>>;
  look: (local: number) => [number, number];
  shoulders?: (local: number) => { L: Shoulder; R: Shoulder };
  weight: (local: number) => number;
  speech?: { plan: SpeechPlan; from: number };
}
export interface KeyPose {
  name: string;
  /** Seconds from the start of the beat. */
  t: number;
  phase: Phase | "end";
}
interface CharTrack {
  kind: "character";
  el: AnimElement;
  segs: Segment[];
  overlays: Overlay[];
  added: Added[];
  impacts: { t: number; strength: number }[];
}
interface PropSegment {
  t0: number;
  t1: number;
  beat?: Beat;
  attach?: Attach;
  /** Free position and spin (radians about the travel axis). */
  at?: (local: number) => { p: Vec3; spin: number };
  /** When it was thrown or struck: nobody can catch it before. */
  loose?: number;
  /** Set while somebody has it and it still has a path of its own (contacts). */
  held?: Attach;
}
interface PropTrack {
  kind: "prop";
  el: AnimElement;
  segs: PropSegment[];
  impacts: { t: number; strength: number }[];
}
export interface Compiled {
  doc: AnimDoc;
  tracks: Map<string, CharTrack | PropTrack>;
  keys: Map<string, KeyPose[]>;
  /** What the physics made of the beats that have a rig. */
  rigs: Map<string, Solved>;
}

const NO_LAG = Object.fromEntries(BALLS.map((b) => [b, 0])) as Record<Ball, number>;
/** Which ball hangs on which. */
const LINK: Record<Ball, Ball | null> = { hips: null, chest: "hips", head: "chest", handL: "chest", handR: "chest", footL: "hips", footR: "hips" };

function steps(from: Ball, to: Ball): number {
  const up = (b: Ball): Ball[] => (LINK[b] ? [b, ...up(LINK[b]!)] : [b]);
  const a = up(from);
  const c = up(to);
  const shared = a.find((x) => c.includes(x))!;
  return a.indexOf(shared) + c.indexOf(shared);
}

/** How late each ball runs, in seconds. Feet carry the weight, so they are nearly on time. */
export function lags(b: Beat, overlap: number): Record<Ball, number> {
  const link = 0.045 * overlap * b.secondary.amount * (0.7 + 0.6 * b.weight);
  const out = { ...NO_LAG };
  for (const x of BALLS) out[x] = steps(b.driver, x) * link * (x === "footL" || x === "footR" ? 0.15 : 1);
  return out;
}

const toWorld = (p: Pose, H: number, yaw: number): Record<Ball, Vec3> => {
  const off = {} as Record<Ball, Vec3>;
  for (const b of BALLS) {
    const v = rotY(p.balls[b], yaw);
    off[b] = [v[0] * H, v[1] * H, v[2] * H];
  }
  return off;
};

interface NamedPose extends KeyPose {
  pose: Pose;
}

/** The beat's key poses in time order, in character axes. */
function keyPoses(b: Beat, m: Move, exaggerate: number, side: 1 | -1): NamedPose[] {
  const ph = phases(b);
  const when = (phase: Phase, at: number) =>
    phase === "antic" ? at * ph.antic : phase === "settle" ? ph.antic + ph.action + at * ph.settle : ph.antic + ph.action * (at >= 1 ? 1 : spacingTime(b.spacing, at));
  const fit = (p: Pose) => (m.sided && side < 0 ? mirror(p) : p);
  const list: NamedPose[] = [];
  if (b.keys?.length) {
    b.keys.forEach((c, i) => list.push({ name: `c${i}`, phase: c.phase, t: when(c.phase, c.at), pose: { ...POSES.stand, balls: { ...POSES.stand.balls, ...c.balls } } }));
  } else {
    m.keys.forEach((c, i) => {
      if (c.phase === "antic" && ph.antic < 0.03) return;
      const amount = (c.amount ?? 1) * (c.byWeight ? 0.58 + 0.6 * b.weight : 1) * exaggerate;
      list.push({ name: `k${i}`, phase: c.phase, t: when(c.phase, c.at), pose: mix(POSES.stand, fit(POSES[c.pose]), amount) });
    });
  }
  if (!b.keys?.length || b.settle.pose) list.push({ name: "end", phase: "end", t: ph.dur, pose: fit(poseOf(b.settle.pose ?? m.end)) });
  else list.push({ ...list.reduce((a, c) => (c.t >= a.t ? c : a)), name: "end", phase: "end", t: ph.dur });
  list.sort((a, c) => a.t - c.t);
  for (let i = 0; i < list.length; i++) {
    list[i].t = Math.max(list[i].t, (i ? list[i - 1].t : 0) + 0.015);
    const p = feel(list[i].pose, b.intent, b.feeling);
    // A foot can lift but never sink into the ground.
    if (p.balls.footL[1] < -0.02 || p.balls.footR[1] < -0.02) p.balls = { ...p.balls, footL: [p.balls.footL[0], Math.max(-0.02, p.balls.footL[1]), p.balls.footL[2]], footR: [p.balls.footR[0], Math.max(-0.02, p.balls.footR[1]), p.balls.footR[2]] };
    list[i].pose = p;
  }
  return list;
}

const GAIT = {
  walk: { step: 0.42, stance: 0.5, lift: 0.07, hips: 0.455, bob: -0.018, lean: 0.02, swing: 0.17, hand: 0.42, beat: 0.5 },
  run: { step: 0.78, stance: 0.24, lift: 0.2, hips: 0.44, bob: 0.035, lean: 0.12, swing: 0.24, hand: 0.58, beat: 0.32 },
  sneak: { step: 0.3, stance: 0.55, lift: 0.13, hips: 0.35, bob: -0.02, lean: 0.12, swing: 0.05, hand: 0.55, beat: 0.8 },
} as const;

function gaitSegment(b: Beat, m: Move, from: Raw, H: number, end: Pose, endYaw: number, extra: NamedPose[]): (t: number) => Raw {
  const g = GAIT[m.gait!];
  const ph = phases(b);
  const L = Math.hypot(b.path.to[0], b.path.to[2]);
  const n = Math.max(2, Math.round(L > 0.15 ? L / (g.step * H) : ph.action / g.beat));
  const root = (s: number) => add(from.root, pathAt(b.path, clamp(s, 0, 1)));
  const headingAt = (s: number) => {
    if (L < 0.15) return from.yaw;
    const a = root(clamp(s - 0.02, 0, 1));
    const c = root(clamp(s + 0.02, 0, 1));
    return nearest(Math.atan2(c[0] - a[0], c[2] - a[2]) / RAD, from.yaw);
  };
  const wind = extra.find((k) => k.phase === "antic");
  const windOff = wind && toWorld(wind.pose, H, headingAt(0));
  const endOff = toWorld(end, H, endYaw);
  const turnIn = Math.max(0.12, ph.antic);
  return (t) => {
    const s = b.rig ? massAt(b, (t - ph.antic) / ph.action) : spacingAt(b.spacing, (t - ph.antic) / ph.action);
    const phi = s * n;
    const heading = headingAt(s);
    const out = clamp((t - ph.antic - ph.action) / Math.max(0.05, ph.settle), 0, 1);
    const yaw = from.yaw + (heading - from.yaw) * smooth(t / turnIn) + (endYaw - heading) * smooth(out);
    const r = root(s);
    const ahead = Math.cos(Math.PI * phi);
    // The last pose is reached as a weight on a spring reaches it: past it, back, and still.
    const past = Math.max(0, t - ph.antic - ph.action) / Math.max(0.05, ph.settle);
    const land = b.rig ? smooth(past * 1.7) + 0.16 * (1.2 - b.weight * 0.6) * Math.exp(-past * 3.2) * Math.sin(past * 9.5) * (1 - smooth((past - 0.75) / 0.25)) : smooth(out);
    const energy = smooth(t < ph.antic ? 0 : Math.min(1, phi * 1.5, (n - phi) * 1.5));
    const walk: Pose = feel(
      {
        balls: {
          hips: [0, g.hips - g.bob * -Math.cos(2 * Math.PI * phi) * energy, 0],
          chest: [0, g.hips + 0.21, g.lean * (0.4 + 0.6 * energy)],
          head: [0, g.hips + 0.42 - Math.abs(g.lean) * 0.2, g.lean * 1.5 * (0.4 + 0.6 * energy)],
          handL: [0.21, g.hand, 0.04 + g.lean - g.swing * ahead * energy],
          handR: [-0.21, g.hand, 0.04 + g.lean + g.swing * ahead * energy],
          footL: [0, 0, 0],
          footR: [0, 0, 0],
        },
        twist: -12 * ahead * energy,
        look: [0, 0],
      },
      b.intent,
      b.feeling,
    );
    const off = toWorld(walk, H, yaw);
    for (const [foot, first, x] of [["footL", 0, 0.075], ["footR", 1, -0.075]] as const) {
      // Planted for a stretch around the moment the body passes over it, then swung to the next print.
      const j = Math.floor((phi - first - 0.5 + g.stance) / 2) * 2 + first;
      const leave = j + 0.5 + g.stance;
      const w = clamp((phi - leave) / (2 - 2 * g.stance), 0, 1);
      const a = clamp(j + 0.5, 0, n);
      const c = clamp(j + 2.5, 0, n);
      const at = L > 0.15 ? sub(root((a + (c - a) * smooth(w)) / n), r) : ([0, 0, 0] as Vec3);
      const lift = g.lift * H * Math.sin(Math.PI * w) * (L > 0.15 ? Math.min(1, (c - a) / 2 + 0.15) : 1);
      off[foot] = add(add(at, rotY([x * H, 0, 0], yaw)), [0, 0.03 * H + lift, 0]);
    }
    // In from the pose before, out into the pose after.
    const k = smooth(t / Math.max(0.14, ph.antic + 0.06));
    for (const x of BALLS) {
      let v = off[x];
      if (windOff && t < ph.antic + 0.25) v = lerp3(v, windOff[x], 0.9 * smooth(t / (ph.antic * 0.8)) * (1 - smooth((t - ph.antic * 0.8) / (ph.antic * 0.2 + 0.25))));
      off[x] = lerp3(lerp3(from.off[x], v, k), endOff[x], x.startsWith("foot") || x === "hips" ? smooth(out) : land);
    }
    // A stop carries on through the chest, then rocks back.
    if (out > 0) {
      const push = Math.sin(Math.PI * Math.min(1, out * 1.6)) * (m.gait === "run" ? 0.1 : 0.03) * H * (1 - out);
      const f = rotY([0, 0, push], heading);
      off.chest = add(off.chest, f);
      off.head = add(off.head, f, 1.4);
    }
    return { root: r, yaw, twist: walk.twist * (1 - out) + end.twist * out, look: [0, 0], off };
  };
}

/** A ball's line through its keys, bent into an arc by the beat's `arc`. Feet and hips keep the drawn line: they carry the weight. */
function bowed(ball: Ball, ts: number[], ps: Vec3[], chest: Vec3[], arc = 0): (t: number) => Vec3 {
  const line = curve3(ts, ps);
  if (!arc || ball === "hips" || ball === "footL" || ball === "footR") return line;
  const out = bow(ts, ps, ball === "handL" || ball === "handR" ? chest : null, arc);
  return (t) => add(line(t), out(t));
}

/** The time inside the beat after its spacing has pulled at the action. */
const paced = (b: Beat, t: number) => {
  const p = phases(b);
  if (b.spacing === "constant" || t <= p.antic || t >= p.antic + p.action) return t;
  return p.antic + p.action * spacingAt(b.spacing, (t - p.antic) / p.action);
};
const noteFreeKeys = (b: Beat, keysOut: Map<string, KeyPose[]>) => {
  const p = phases(b);
  const all = [...new Set(Object.values(b.free!.balls).flatMap((l) => l.map((x) => Math.round(clamp(x.t, 0, 1) * 200) / 200)))].sort((a, c) => a - c);
  keysOut.set(b.id, all.map((u, i) => ({ name: `f${i}`, t: u * p.dur, phase: u * p.dur < p.antic ? "antic" : u * p.dur > p.antic + p.action ? "settle" : "action" })));
};
/** Each drawn ball's line in body heights, starting from where the ball is (`start`, same axes). */
function freeLines(b: Beat, start: Record<Ball, Vec3>): Partial<Record<Ball, (t: number) => Vec3>> {
  const dur = phases(b).dur;
  return Object.fromEntries(
    BALLS.flatMap((x) => {
      const list = [...(b.free!.balls[x] ?? [])].sort((a, c) => a.t - c.t).filter((k) => k.t > 0.004);
      if (!list.length) return [];
      const ts = [0];
      for (const k of list) ts.push(Math.max(ts.at(-1)! + 0.01, clamp(k.t, 0, 1) * dur));
      return [[x, arcThrough(ts, [start[x], ...list.map((k) => k.p)])]];
    }),
  );
}
const freeLook = (b: Beat, from: [number, number]) => {
  const list = [...(b.free?.look ?? [])].sort((a, c) => a.t - c.t).filter((k) => k.t > 0.004);
  const f = arcThrough([0, ...list.map((k) => k.t * phases(b).dur)], [[...from, 0], ...list.map((k): Vec3 => [k.yaw, k.pitch, 0])]);
  return (t: number): [number, number] => {
    const v = f(t);
    return [v[0], v[1]];
  };
};
/** Balls as the character's own axes and heights see them, from the point it stands on. */
const toLocal = (r: Raw, H: number) => Object.fromEntries(BALLS.map((x) => [x, rotY(r.off[x], -r.yaw).map((v) => v / H)])) as Record<Ball, Vec3>;

/** Motion with no move behind it: every ball follows its own drawn line, and what is not drawn hangs from what is. */
function freeSegment(b: Beat, from: Raw, el: AnimElement, keysOut: Map<string, KeyPose[]>): (t: number) => Raw {
  const H = el.height;
  const p = phases(b);
  const start = toLocal(from, H);
  const lines = freeLines(b, start);
  noteFreeKeys(b, keysOut);
  const endYaw = b.turn === undefined ? from.yaw : nearest(b.turn, from.yaw);
  const look = freeLook(b, from.look);
  const at = (x: Ball, t: number): Vec3 => {
    const f = lines[x];
    if (f) return f(t);
    const up = LINK[x];
    // Feet stay where they stand; the rest is carried by the ball it hangs on.
    return !up || x === "footL" || x === "footR" ? start[x] : add(start[x], sub(at(up, t), start[up]));
  };
  return (raw) => {
    const t = paced(b, raw);
    const v = Object.fromEntries(BALLS.map((x) => [x, at(x, t)])) as Record<Ball, Vec3>;
    for (const x of ["footL", "footR"] as const) v[x] = [v[x][0], Math.max(0, v[x][1]), v[x][2]];
    // It stands under its hips, on whatever its lower foot is on.
    const stand: Vec3 = [v.hips[0] - start.hips[0], Math.max(0, Math.min(v.footL[1], v.footR[1]) - 0.06), v.hips[2] - start.hips[2]];
    const s = clamp((t - p.antic) / p.action, 0, 1);
    const off = Object.fromEntries(BALLS.map((x) => [x, rotY(sub(v[x], stand).map((n) => n * H) as Vec3, from.yaw)])) as Record<Ball, Vec3>;
    return { root: add(add(from.root, pathAt(b.path, s)), rotY(stand, from.yaw), H), yaw: from.yaw + (endYaw - from.yaw) * smooth(s / 0.8), twist: from.twist * (1 - s), look: look(t), off };
  };
}

/* ───────────── the physics rig ───────────── */

/** Beat time to the solver's own time: a phase that was made longer or shorter on the timeline is played slower or quicker. */
export const rigTime = (b: Beat, s: Solved["secs"]) => {
  const p = phases(b);
  return (t: number) => (t < p.antic ? (t / Math.max(1e-6, p.antic)) * s.antic : t < p.antic + p.action ? s.antic + ((t - p.antic) / p.action) * s.action : s.antic + s.action + ((t - p.antic - p.action) / Math.max(1e-6, p.settle)) * s.settle);
};
/** And back. */
export const rigMoment = (b: Beat, s: Solved["secs"], t: number) => {
  const p = phases(b);
  return t < s.antic ? (t / s.antic) * p.antic : t < s.antic + s.action ? p.antic + ((t - s.antic) / s.action) * p.action : Math.min(p.dur, p.antic + p.action + ((t - s.antic - s.action) / s.settle) * p.settle);
};

/** Whether the poses of this beat are drawn in place and carried along its path: steps, a slide, a flight. */
const RIDES = new Set(["walk", "run", "sneak", "slide", "soar", "glide", "hero-land", "dunk"]);
export const carried = (b: Pick<Beat, "rig" | "path" | "move">) => !!b.rig && RIDES.has(b.move) && b.path.shape !== "none" && Math.hypot(...b.path.to) > 0.01;

/** How far along the path a mass is: it has to be got going and it has to be stopped, and the heavier, the longer both take. */
export function massAt(b: Beat, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const m = moveOf(b.move);
  const drops = b.path.to[1] < -0.3;
  // Nothing holds back what falls.
  if (drops && m.id === "hero-land") return u * u;
  // In the air nothing pushes: the speed it left with is the speed it keeps.
  if (m.airborne) return u;
  const snap = b.rig?.snap ?? 0;
  const go = clamp((m.gait ? 0.14 : 0.2) + 0.2 * b.weight - 0.12 * snap, 0.05, 0.5);
  const stop = drops ? 0.04 : clamp((m.gait === "run" ? 0.2 : 0.12) + 0.14 * b.weight + 0.1 * snap, 0.05, 0.45);
  const top = 1 / (1 - go / 2 - stop / 2);
  if (u < go) return (top * u * u) / (2 * go);
  if (u > 1 - stop) return 1 - (top * (1 - u) ** 2) / (2 * stop);
  return top * (u - go / 2);
}

/** Where the head looks through the beat: a weight on a spring, pulled from one target to the next. Null when nobody said. */
function lookLine(b: Beat, from: [number, number], peak: number): ((t: number) => [number, number]) | null {
  const r = b.rig!;
  if (!r.windup.look && !r.action?.look && !r.end.look) return null;
  const p = phases(b);
  const end = r.end.look ?? r.action?.look ?? [0, 0];
  const mid = r.action?.look ?? end;
  // The eyes are there before the body is.
  const want = (t: number) => (t < p.antic * 0.85 ? (r.windup.look ?? from) : t < peak + 0.08 ? mid : end);
  const DT = 1 / 60;
  const x = [...from] as [number, number];
  const v = [0, 0];
  const w = 13;
  const line = Array.from({ length: Math.ceil(p.dur / DT) + 2 }, (_, i) => {
    const now: [number, number] = [x[0], x[1]];
    const g = want(i * DT);
    for (const k of [0, 1] as const) {
      v[k] += (w * w * (g[k] - x[k]) - 2 * 0.8 * w * v[k]) * DT;
      x[k] += v[k] * DT;
    }
    return now;
  });
  return (t) => {
    const i = clamp(t / DT, 0, line.length - 1.001);
    const n = Math.floor(i);
    return [0, 1].map((k) => line[n][k] + (line[n + 1][k] - line[n][k]) * (i - n)) as [number, number];
  };
}

/** The object a beat touches, as it is when the beat begins, seen by who touches it. */
function thingFor(before: Compiled | null, b: Beat, from: Raw, H: number): RigThing | undefined {
  const id = b.rig?.touch?.with;
  const el = id ? before?.doc.elements.find((e) => e.id === id && e.kind === "prop") : undefined;
  if (!before || !el) return undefined;
  const tr = before.tracks.get(el.id) as PropTrack;
  const seg = tr.segs.filter((s) => s.t0 <= b.start - 1e-4).at(-1) ?? tr.segs[0];
  const p = propAt(before, el.id, b.start - 1e-4).p;
  const quarter = Math.abs(Math.sin((el.facing - from.yaw) * RAD)) > 0.7;
  const [w, h, d] = el.size.map((v) => v / H);
  return {
    p: rotY(sub(p, from.root), -from.yaw).map((v) => v / H) as Vec3,
    size: quarter ? [d, h, w] : [w, h, d],
    round: el.shape === "sphere",
    ...(seg.attach?.to === b.el && (seg.attach.ball === "handL" || seg.attach.ball === "handR") ? { held: seg.attach.ball } : {}),
  };
}

/** The rig's six balls with a chest between hips and head. */
function withChest(p: RigPose, like: Record<Ball, Vec3>): Record<Ball, Vec3> {
  const share = clamp(dist(like.hips, like.chest) / Math.max(0.05, dist(like.hips, like.head)), 0.42, 0.62);
  return { ...(Object.fromEntries(RIG_BALLS.map((x) => [x, p[x]])) as Record<RigBall, Vec3>), chest: lerp3(p.hips, p.head, share) };
}
/** A gesture of the arms or the head while the body is busy with something else: solved standing, then worn on top. */
function rigOverlay(b: Beat, m: Move, el: AnimElement, style: AnimDoc["style"], c: Compiled): Overlay {
  const ph = phases(b);
  const stand = POSES.stand.balls;
  const rig = withWindup(b.rig!, startOf(stand), b.weight);
  const solved = solveRig(rig, b, startOf(rig.start ? withChest(rig.start, stand) : stand), el.height, { style, loose: el.loose });
  c.rigs.set(b.id, solved);
  c.keys.set(b.id, [{ name: "windup", t: rigMoment(b, solved.secs, solved.secs.antic), phase: "antic" }, { name: "action", t: rigMoment(b, solved.secs, solved.peak), phase: "action" }, { name: "end", t: ph.dur, phase: "end" }]);
  const time = rigTime(b, solved.secs);
  const drawn = [rig.windup, ...(rig.action ? [rig.action] : []), rig.end];
  const used = m.region === "head" ? (["head"] as const) : (["handL", "handR"] as const).filter((x) => drawn.some((p) => dist(sub(p[x], p.hips), sub(stand[x], stand.hips)) > 0.09));
  const look = lookLine(b, [0, 0], rigMoment(b, solved.secs, solved.peak));
  const [fadeIn, fadeOut] = [clamp(ph.antic, 0.08, 0.25), clamp(ph.settle, 0.1, 0.35)];
  return {
    t0: b.start, t1: b.start + ph.dur, beat: b, region: m.region === "head" ? "head" : "arms",
    at: (t) => {
      const f = solved.at(time(t));
      return { balls: Object.fromEntries(used.map((x) => [x, rotY(sub(f.balls[x], f.balls.chest), -f.turn)])), look: look?.(t) ?? [0, 0], rig: NO_RIG };
    },
    weight: (t) => Math.min(smooth(t / fadeIn), smooth((ph.dur - t) / fadeOut)),
  };
}

function rigSegment(doc: AnimDoc, before: Compiled | null, b: Beat, segs: Segment[], el: AnimElement, last: { beat: Beat; solved: Solved } | undefined, keysOut: Map<string, KeyPose[]>): { at: (t: number) => Raw; solved: Solved } {
  const H = el.height;
  const { raw: from, index } = rawAt(segs, b.start);
  const prev = segs[index];
  const here = toLocal(from, H);
  const m = moveOf(b.move);
  const goes = carried(b);
  // A first pose that was drawn is where the action comes from.
  const first = b.rig!.start;
  const start = first ? withChest(first, here) : here;
  if (first && !prev.beat) {
    // Nothing happened before it: the character has been standing like that all along.
    const was = { ...from, off: Object.fromEntries(BALLS.map((x) => [x, rotY(start[x], from.yaw).map((v) => v * H)])) as Record<Ball, Vec3> };
    segs[index] = { ...prev, at: () => was };
  }
  const rig = withWindup(b.rig!, startOf(start), b.weight);
  const f = FEEL[b.intent];
  const k = b.feeling;
  const by = (v: Vec3 | undefined, more?: Vec3): Vec3 => add([0, 0, 0], add(v ?? [0, 0, 0], more ?? [0, 0, 0]), k);
  const hand = f.hands ?? [0, 0, 0];
  const feel: Partial<Record<RigBall, Vec3>> | undefined = b.intent === "neutral" || !k ? undefined : { hips: by(f.hips), head: by(f.head), handL: by(hand), handR: by([-hand[0], hand[1], hand[2]]) };
  const thing = thingFor(before, b, from, H);
  // Landing on something: the end stands higher than the ground, over a block that reaches up to there.
  const up = Math.min(rig.end.footL[1], rig.end.footR[1]) - 0.03;
  const mid = lerp3(rig.end.footL, rig.end.footR, 0.5);
  const solids = solidsFor(doc, b, from, H);
  // What it ends up sitting on carries it: the hips sink onto it, never into it.
  const seat = goes ? undefined : solids.find((s) => Math.abs(s.centre[0] - rig.end.hips[0]) < s.half[0] + 0.04 && Math.abs(s.centre[2] - rig.end.hips[2]) < s.half[2] + 0.04 && s.centre[1] + s.half[1] > 0.06 && rig.end.hips[1] - s.centre[1] - s.half[1] > -0.02 && rig.end.hips[1] - s.centre[1] - s.half[1] < 0.16);
  const seatTop = seat ? Math.min(seat.centre[1] + seat.half[1] + 0.07, rig.end.hips[1]) : 0;
  const under = up > 0.03 && !goes ? solids.find((s) => Math.abs(s.centre[0] - mid[0]) < s.half[0] + 0.05 && Math.abs(s.centre[2] - mid[2]) < s.half[2] + 0.05 && Math.abs(s.centre[1] + s.half[1] - up) < 0.12) : undefined;
  // A beat that begins inside the settle of the last one takes some of its landing along.
  const p0 = last && phases(last.beat);
  const landed = last && p0 ? last.beat.start + p0.antic + p0.action : 0;
  const left = last && p0 && b.start >= landed - 0.05 && b.start < last.beat.start + p0.dur - 0.02 ? 1 - Math.max(0, b.start - landed) / Math.max(0.05, p0.settle) : 0;
  const solved = solveRig(rig, b, startOf(start), H, {
    style: doc.style, feel, loose: el.loose, tempo: 1 + (TEMPO[b.intent] ** k - 1) * 0.8, touch: thing,
    under: under && { p: under.centre, size: under.half.map((v) => v * 2) as Vec3, round: false },
    boost: left * 0.3 * (last?.solved.impact ?? 0),
  });
  const time = rigTime(b, solved.secs);
  const s = solved.secs;
  const marks: [string, number, Phase | "end"][] = [["windup", s.antic, "antic"], ["action", solved.peak, "action"], ["end", s.antic + s.action + s.settle, "end"]];
  keysOut.set(b.id, marks.map(([name, t, phase]) => ({ name, t: rigMoment(b, s, t), phase })));
  const p = phases(b);
  const look = lookLine(b, from.look, rigMoment(b, s, solved.peak));
  const across = (v: Vec3) => !!seat && Math.abs(v[0] - seat.centre[0]) < seat.half[0] && Math.abs(v[2] - seat.centre[2]) < seat.half[2];
  const at = (t: number): Raw => {
    const q = solved.at(time(t));
    const v = q.balls;
    if (across(v.hips) && v.hips[1] < seatTop) {
      const by = seatTop - v.hips[1];
      // Down on it the chest gives instead of the hips.
      v.hips = add(v.hips, [0, by, 0]);
      for (const x of ["chest", "head"] as const) v[x] = add(v[x], [0, by * (x === "chest" ? 0.45 : 0.2), 0]);
    }
    const ground = (under || up < -0.03) && !goes ? up * smooth((t - p.antic) / Math.max(0.05, p.action)) : 0;
    const stand: Vec3 = [v.hips[0] - start.hips[0], ground, v.hips[2] - start.hips[2]];
    // The hand that is further forward brings its shoulder along.
    const d = rotY(sub(v.handR, v.handL), -q.turn);
    const twist = clamp(d[2] / (Math.hypot(...d) + 0.14), -0.44, 0.44) / RAD * 0.8;
    let raw: Raw = {
      root: add(add(from.root, rotY(stand, from.yaw), H), goes && !m.gait ? pathAt(b.path, massAt(b, (t - p.antic) / p.action)) : [0, 0, 0]),
      yaw: from.yaw + q.turn,
      twist: q.over ? 0 : twist,
      look: look?.(t) ?? [clamp(-twist * 0.6, -18, 18), 0],
      off: Object.fromEntries(BALLS.map((x) => [x, rotY(sub(v[x], stand).map((n) => n * H) as Vec3, from.yaw)])) as Record<Ball, Vec3>,
      over: q.over ? { ax: rotY(q.over.ax, from.yaw), a: q.over.a } : undefined,
    };
    // Nothing goes into the ground, on a deep reach either.
    for (const x of ["handL", "handR", "head", "hips"] as const) raw.off[x][1] = Math.max((x.startsWith("hand") ? 0.04 : 0.09) * H - raw.root[1], raw.off[x][1]);
    // Out of whatever it was doing, which carries on underneath for a moment.
    const u = first && !prev.beat ? 1 : smooth(t / Math.min(0.3, Math.max(0.12, p.antic)));
    if (u < 1) {
      const was = prev.at(clamp(b.start + t - prev.t0, 0, prev.t1 - prev.t0));
      raw = mixRaw(was, raw, u);
    }
    return raw;
  };
  if (m.gait) {
    // The wind-up and the push are the springs', the steps carry the body, and the stop is a spring again.
    const own = withChest({ ...rig.end, turn: 0 }, here);
    const far = Math.hypot(b.path.to[0], b.path.to[2]);
    const late = pathAt(b.path, 0.98);
    const heading = far > 0.15 ? Math.atan2(b.path.to[0] - late[0], b.path.to[2] - late[2]) / RAD : from.yaw;
    const steps = gaitSegment(b, m, from, H, { balls: own, twist: 0, look: rig.end.look ?? [0, 0] }, nearest(b.turn ?? heading, from.yaw), []);
    return {
      at: (t) => {
        const u = smooth((t - p.antic * 0.7) / (p.antic * 0.3 + 0.28));
        const walk = u > 0 ? steps(t) : null;
        if (walk && look) walk.look = look(t);
        return !walk ? at(t) : u < 1 ? mixRaw(at(t), walk, u) : walk;
      },
      solved,
    };
  }
  return { at, solved };
}
function mixRaw(a: Raw, b: Raw, u: number): Raw {
  const root = lerp3(a.root, b.root, u);
  return {
    root,
    yaw: a.yaw + (nearest(b.yaw, a.yaw) - a.yaw) * u + (b.yaw - nearest(b.yaw, a.yaw)),
    twist: a.twist + (b.twist - a.twist) * u,
    look: [a.look[0] + (b.look[0] - a.look[0]) * u, a.look[1] + (b.look[1] - a.look[1]) * u],
    off: Object.fromEntries(BALLS.map((x) => [x, sub(lerp3(add(a.root, a.off[x]), add(b.root, b.off[x]), u), root)])) as Record<Ball, Vec3>,
    rig: mixRig(a.rig ?? NO_RIG, b.rig ?? NO_RIG, u),
    over: a.over ? { ax: a.over.ax, a: a.over.a * (1 - u) } : b.over && { ax: b.over.ax, a: b.over.a * u },
  };
}

/* ───────────── key poses ───────────── */

/** Beat time of every pose, in seconds, in order and with room between them. */
export function poseTimes(b: Pick<Beat, "poses" | "dur" | "antic" | "settle">): { t: number; hold: number }[] {
  const dur = phases(b).dur;
  const ts = (b.poses ?? []).map((k) => clamp(k.t, 0, 1) * dur);
  for (let i = 0; i < ts.length; i++) ts[i] = Math.max(ts[i], (i ? ts[i - 1] : 0) + 0.02);
  // Most of a gap may be held, but some of it has to be travel.
  return ts.map((t, i) => ({ t, hold: clamp(b.poses![i].hold, 0, ((ts[i + 1] ?? Infinity) - t) * 0.85) }));
}

/** Blocks standing on the stage as this beat begins, in the beat's own axes. */
export function solidsFor(doc: AnimDoc, b: Pick<Beat, "start">, from: { root: Vec3; yaw: number }, H: number): Solid[] {
  return doc.elements.flatMap((o) => {
    if (o.kind !== "prop" || o.attach || (o.shape !== "box" && o.shape !== "cylinder")) return [];
    const mark = marksOf(doc, o.id).filter((m) => m.t <= b.start + 1e-6).at(-1);
    let p: Vec3 = mark?.pos ?? o.pos;
    for (const x of doc.beats) if (x.el === o.id && !x.catchBy && x.start + x.dur <= b.start + 0.05 && x.start >= (mark?.t ?? -1)) p = add(p, x.path.to);
    const c = rotY([p[0] - from.root[0], p[1] + o.size[1] / 2 - from.root[1], p[2] - from.root[2]], -from.yaw).map((v) => v / H) as Vec3;
    return Math.hypot(...c) > 6 ? [] : [{ id: o.id, centre: c, half: o.size.map((v) => v / 2 / H) as Vec3, yaw: (mark?.facing ?? o.facing) - from.yaw }];
  });
}

/** Easings that arrive at speed, and how fast against the average. */
const ARRIVES: Record<Spacing, number> = { "ease-in-out": 0, "ease-in": 2, "ease-out": 0, constant: 1, "snap-hold": 0 };
const LEAVES: Record<Spacing, number> = { "ease-in-out": 0, "ease-in": 0, "ease-out": 2, constant: 1, "snap-hold": 3 };
const UPPER = ["chest", "head", "handL", "handR"] as const;

/** The poses a beat plays, after its physics and its style, as the engine uses them. */
export function posesOf(b: Beat, solids: Solid[], H: number, style: { squash: number }): BodyKey[] {
  const drawn = b.poses!.map((k) => {
    const balls = { ...k.balls };
    // A pose folds and lengthens as a whole: the spine takes it, hands that are free go along.
    const s = 1 + clamp(k.stretch ?? 0, -1, 1) * 0.16 * (0.5 + 0.5 * style.squash);
    if (s !== 1) {
      const chest = lerp3(balls.hips, balls.chest, s);
      const d = sub(chest, balls.chest);
      balls.head = add(chest, sub(balls.head, balls.chest), s);
      balls.chest = chest;
      for (const h of ["handL", "handR"] as const) if (!k.contacts?.includes(h)) balls[h] = add(balls[h], d);
    }
    if (b.drawnFor && b.drawnFor !== b.intent) {
      const bent = feel({ balls, twist: 0, look: [0, 0] }, b.intent, b.feeling).balls;
      const back = feel({ balls, twist: 0, look: [0, 0] }, b.drawnFor, b.feeling).balls;
      for (const x of BALLS) if (!k.contacts?.includes(x)) balls[x] = add(bent[x], sub(balls[x], back[x]));
    }
    return { ...k, balls };
  });
  const keys = clean(drawn, solids, phases(b).dur, 9.8 / H, b.physics ?? 0);
  // Whatever touches in two poses running holds its place exactly, at any strength.
  for (let i = 1; i < keys.length; i++) for (const x of BALLS) if (keys[i].contacts?.includes(x) && keys[i - 1].contacts?.includes(x)) keys[i].balls = { ...keys[i].balls, [x]: keys[i - 1].balls[x] };
  return keys;
}

function poseSegment(b: Beat, from: Raw, el: AnimElement, style: { squash: number }, solids: Solid[], keysOut: Map<string, KeyPose[]>): { at: (t: number) => Raw; keys: BodyKey[] } {
  const H = el.height;
  const start = toLocal(from, H);
  const keys = posesOf(b, solids, H, style);
  const times = poseTimes(b);
  const p = phases(b);
  keysOut.set(b.id, keys.map((k, i) => ({ name: k.id, t: times[i].t, phase: times[i].t < p.antic ? "antic" : times[i].t > p.antic + p.action ? "settle" : "action" })));
  const n = keys.length + 1;
  const T = [0, ...times.map((x) => x.t)];
  const hold = [0, ...times.map((x) => x.hold)];
  const ease = keys.map((k) => k.ease);
  const yaw = [0, ...keys.map((k) => k.turn ?? 0)];
  const P = [start, ...keys.map((k) => k.balls)];
  /** Head, chest and hands are led around by the hips: seen from them, in the axes of the pose. */
  const rel = Object.fromEntries(UPPER.map((x) => [x, P.map((q, i) => rotY(sub(q[x], q.hips), -yaw[i]))])) as Record<(typeof UPPER)[number], Vec3[]>;
  const pinned = (x: Ball, i: number) => i > 0 && i < n - 1 && !!keys[i - 1].contacts?.includes(x) && !!keys[i].contacts?.includes(x);
  /** Direction through pose i when nothing stops there: the line goes on through it. Null when it comes to rest. */
  const through = (ps: Vec3[], i: number): Vec3 | null => {
    if (i < 1 || i > n - 2 || hold[i] > 0.01 || !ARRIVES[ease[i - 1]] || !LEAVES[ease[i]]) return null;
    const [a, c] = [sub(ps[i], ps[i - 1]), sub(ps[i + 1], ps[i])];
    const [la, lc] = [Math.hypot(...a), Math.hypot(...c)];
    // A hit turns on the spot; only a line that carries on is rounded.
    if (la < 1e-4 || lc < 1e-4 || (a[0] * c[0] + a[1] * c[1] + a[2] * c[2]) / (la * lc) < -0.2) return null;
    const d = add(a.map((v) => v / la) as Vec3, c.map((v) => v / lc) as Vec3);
    const l = Math.hypot(...d) || 1;
    return d.map((v) => v / l) as Vec3;
  };
  const line = (ps: Vec3[]) => {
    const spans = ps.slice(1).map((z, i) => {
      const a = ps[i];
      const d = sub(z, a);
      const L = Math.hypot(...d);
      const [m0, m1] = [through(ps, i), through(ps, i + 1)];
      return { a, z, m0: m0 ? (m0.map((v) => v * L) as Vec3) : d, m1: m1 ? (m1.map((v) => v * L) as Vec3) : d };
    });
    return (i: number, s: number): Vec3 => {
      const q = spans[i];
      const s2 = s * s;
      const s3 = s2 * s;
      return [0, 1, 2].map((k) => (2 * s3 - 3 * s2 + 1) * q.a[k] + (s3 - 2 * s2 + s) * q.m0[k] + (3 * s2 - 2 * s3) * q.z[k] + (s3 - s2) * q.m1[k]) as Vec3;
    };
  };
  const hips = line(P.map((q) => q.hips));
  const upper = Object.fromEntries(UPPER.map((x) => {
    const f = line(rel[x]);
    const out = b.arc ? bowSpans(rel[x], x === "handL" || x === "handR" ? rel.chest : null, b.arc) : null;
    return [x, (i: number, s: number) => (out ? add(f(i, s), out(i, s)) : f(i, s))];
  })) as Record<(typeof UPPER)[number], (i: number, s: number) => Vec3>;
  const foot = (x: "footL" | "footR", i: number, s: number): Vec3 => {
    const [a, z] = [P[i][x], P[i + 1][x]];
    const v = lerp3(a, z, s);
    // A step leaves the ground: the farther, the higher.
    const flat = Math.hypot(z[0] - a[0], z[2] - a[2]);
    if (flat > 0.04) v[1] += Math.sin(Math.PI * s) * Math.min(0.1, 0.3 * flat);
    return v;
  };
  /** Which pose the body left and how far it is on the way to the next. */
  const where = (t: number): { i: number; s: number; held: number } => {
    let i = n - 1;
    while (i > 0 && t < T[i]) i--;
    if (i === n - 1) return { i: n - 2, s: 1, held: t - T[n - 1] };
    const go = T[i] + hold[i];
    if (t <= go) return i ? { i: i - 1, s: 1, held: t - T[i] } : { i: 0, s: 0, held: 0 };
    return { i, s: spacingAt(ease[i], (t - go) / Math.max(1e-6, T[i + 1] - go)), held: 0 };
  };
  const physics = b.physics ?? 0;
  /** Loose parts run on past a pose that was reached at speed, and swing back. */
  const carry = (x: (typeof UPPER)[number], t: number): Vec3 => {
    let out: Vec3 = [0, 0, 0];
    if (!physics) return out;
    for (let i = 1; i < n; i++) {
      const age = t - T[i];
      const speed = ARRIVES[ease[i - 1]];
      if (age <= 0 || age > 0.7 || !speed || through(rel[x], i) || keys[i - 1].contacts?.includes(x)) continue;
      const d = add(sub(rel[x][i], rel[x][i - 1]), rotY(sub(P[i].hips, P[i - 1].hips), -yaw[i]));
      const L = Math.hypot(...d);
      if (L < 1e-4) continue;
      const reach = Math.min(0.07, ((L * speed) / Math.max(0.05, T[i] - T[i - 1] - hold[i - 1])) * 0.022) * (x === "chest" ? 0.35 : x === "head" ? 0.6 : 1);
      out = add(out, d, (physics * reach * Math.exp(-age / 0.17) * Math.sin(age * 12)) / L);
    }
    return out;
  };
  const lines = b.free ? freeLines(b, start) : {};
  const look = [from.look, ...keys.map((k) => k.look ?? ([0, 0] as [number, number]))];
  const twist = [from.twist, ...keys.map((k) => k.twist ?? 0)];
  const rigs = [from.rig ?? NO_RIG, ...keys.map((k): Rig => ({
    L: k.shoulders?.L ?? [0, 0],
    R: k.shoulders?.R ?? [0, 0],
    stretch: k.stretch ?? 0,
    bends: Object.fromEntries(JOINTS.map((j) => [j, k.bends?.[j] ? { v: k.bends[j]!, k: 1 } : NO_RIG.bends[j]])) as Rig["bends"],
    turns: { ...NO_RIG.turns, ...k.turns },
  }))];
  // It stands on whatever both its feet are on, unless it is sitting with its feet up.
  const floors = [0];
  keys.forEach((k) => floors.push(k.contacts?.includes("footL") && k.contacts.includes("footR") && !k.contacts.includes("hips") ? Math.max(0, Math.min(k.balls.footL[1], k.balls.footR[1]) - 0.04) : floors.at(-1)!));
  const at = (t: number): Raw => {
    const { i, s, held } = where(t);
    const turned = yaw[i] + (yaw[i + 1] - yaw[i]) * s;
    const h = lines.hips?.(t) ?? hips(i, s);
    const v = { hips: h, footL: foot("footL", i, s), footR: foot("footR", i, s) } as Record<Ball, Vec3>;
    for (const x of UPPER) {
      if (pinned(x, i)) v[x] = P[i][x];
      else {
        let o = add(upper[x](i, s), carry(x, t));
        // A held pose floats on a little, the way it was going.
        if (held > 0 && !keys[i].contacts?.includes(x)) {
          const d = sub(rel[x][i + 1], rel[x][i]);
          const L = Math.hypot(...d);
          const span = i + 1 < n - 1 ? hold[i + 1] : 1;
          const rise = held < span ? smooth(held / Math.max(0.05, span)) : 1;
          if (L > 0.02) o = add(o, d, ((x === "chest" ? 0.004 : 0.009) * rise) / L);
        }
        v[x] = add(h, rotY(o, turned));
      }
    }
    // Setting off again starts from where the float ended.
    if (s < 1 && i > 0 && hold[i] > 0) for (const x of UPPER) {
      if (pinned(x, i) || keys[i - 1].contacts?.includes(x)) continue;
      const d = sub(rel[x][i], rel[x][i - 1]);
      const L = Math.hypot(...d);
      if (L > 0.02) v[x] = add(v[x], rotY(d, turned), ((x === "chest" ? 0.004 : 0.009) * (1 - s)) / L);
    }
    for (const x of BALLS) if (x !== "hips" && lines[x]) v[x] = lines[x]!(t);
    for (const x of ["footL", "footR"] as const) v[x][1] = Math.max(0, v[x][1]);
    const stand: Vec3 = [v.hips[0] - start.hips[0], floors[i] + (floors[i + 1] - floors[i]) * s, v.hips[2] - start.hips[2]];
    return {
      root: add(from.root, rotY(stand, from.yaw), H),
      yaw: from.yaw + turned,
      twist: twist[i] + (twist[i + 1] - twist[i]) * s,
      look: [look[i][0] + (look[i + 1][0] - look[i][0]) * s, look[i][1] + (look[i + 1][1] - look[i][1]) * s],
      off: Object.fromEntries(BALLS.map((x) => [x, rotY(sub(v[x], stand).map((q) => q * H) as Vec3, from.yaw)])) as Record<Ball, Vec3>,
      rig: mixRig(rigs[i], rigs[i + 1], s),
    };
  };
  return { at, keys };
}

function freeAdded(b: Beat, from: Raw, el: AnimElement, keysOut: Map<string, KeyPose[]>): Added {
  const start = toLocal(from, el.height);
  const lines = freeLines(b, start);
  const p = phases(b);
  noteFreeKeys(b, keysOut);
  const look = freeLook(b, [0, 0]);
  return {
    t0: b.start,
    t1: b.start + p.dur,
    beat: b,
    balls: Object.fromEntries(BALLS.flatMap((x) => (lines[x] && x !== "hips" && x !== "footL" && x !== "footR" ? [[x, (t: number) => sub(lines[x]!(paced(b, t)), start[x])]] : []))),
    look: (t) => look(paced(b, t)),
    weight: (t) => smooth((p.dur - t) / clamp(p.settle, 0.1, 0.4)),
  };
}

function speechAdded(b: Beat, handsFree: boolean, keysOut: Map<string, KeyPose[]>): Added {
  const p = phases(b);
  const energy = clamp(b.speech!.energy, 0, 1);
  const plan = speechPlan(b.speech!.line, p.action, energy);
  // Motion drawn by hand or by the AI is the performance already: only the mouth and the head's squash are added.
  // A physical action keeps its arms to itself; whoever only stands, sits or speaks talks with them.
  const calm = !b.rig || moveOf(b.move).region === "voice" || ["idle", "sit", "kneel", "kneel-both"].includes(b.move);
  const g = b.free || b.poses || !calm ? null : speechGesture(plan, p.action + p.settle, energy, handsFree);
  if (!keysOut.has(b.id)) keysOut.set(b.id, plan.accents.map((a, i) => ({ name: `word${i}`, t: p.antic + a.t, phase: "action" })));
  const shift = (f: (t: number) => Vec3) => (t: number) => f(Math.max(0, t - p.antic));
  // What the speaker wants holds the body under the words. It is in place before the first of them.
  const want = b.speech!.aim && !b.poses && calm ? AIM_POSTURE[b.speech!.aim] : null;
  const on = (t: number) => smooth(t / Math.max(0.3, p.antic + 0.15)) * (want ? smooth((p.dur - t) / clamp(p.settle, 0.25, 0.6)) : 1);
  const gesture: Added["balls"] = g ? Object.fromEntries(Object.entries(g.balls).map(([x, f]) => [x, shift(f!)])) : {};
  const balls: Added["balls"] = { ...gesture };
  if (want)
    for (const x of ["chest", "head", "handL", "handR"] as const) {
      const lean = add(want.chest, x === "head" ? want.head : x === "handL" ? want.hands : x === "handR" ? [-want.hands[0], want.hands[1], want.hands[2]] : [0, 0, 0]);
      const say = gesture[x];
      balls[x] = (t) => {
        const v = say ? say(t).map((n) => n * want.gesture) : [0, 0, 0];
        return add(v as Vec3, lean, on(t));
      };
    }
  // The shoulders rise on the breath before a strong word and drop on the word itself.
  const shoulders = (t: number) => {
    let up = 0;
    for (const a of plan.accents) {
      const x = t - p.antic - a.t;
      up += (0.026 * Math.exp(-(((x + 0.17) / 0.09) ** 2)) - 0.02 * Math.exp(-(((x - 0.06) / 0.11) ** 2))) * (0.3 + 0.7 * energy);
    }
    const k = want ? on(t) : 0;
    const side = (s?: Shoulder): Shoulder => [up + (s?.[0] ?? 0) * k, (s?.[1] ?? 0) * k];
    return { L: side(want?.L), R: side(want?.R) };
  };
  return {
    t0: b.start,
    t1: b.start + p.dur,
    beat: b,
    balls,
    shoulders,
    look: (t) => {
      const l = g ? g.look(Math.max(0, t - p.antic)) : [0, 0];
      return want ? [l[0] + want.look[0] * on(t), l[1] + want.look[1] * on(t)] : [l[0], l[1]];
    },
    weight: () => 1,
    speech: { plan, from: b.start + p.antic },
  };
}

function bodySegment(b: Beat, from: Raw, el: AnimElement, exaggerate: number, keysOut: Map<string, KeyPose[]>): (t: number) => Raw {
  const m = moveOf(b.move);
  const H = el.height;
  const ph = phases(b);
  // Its left or right: decided by the way it faces once the turn is done.
  const endYaw = b.turn === undefined ? undefined : nearest(b.turn, from.yaw);
  const face = endYaw ?? from.yaw;
  const across = rotY([1, 0, 0], face);
  const side: 1 | -1 = b.path.to[0] * across[0] + b.path.to[2] * across[2] < 0 ? -1 : 1;
  const list = keyPoses(b, m, exaggerate, side);
  keysOut.set(b.id, list.map(({ name, t, phase }) => ({ name, t, phase })));
  if (m.gait && !b.keys?.length) {
    const L = Math.hypot(b.path.to[0], b.path.to[2]);
    const last = pathAt(b.path, 0.98);
    const heading = L > 0.15 ? Math.atan2(b.path.to[0] - last[0], b.path.to[2] - last[2]) / RAD : from.yaw;
    return gaitSegment(b, m, from, H, list.at(-1)!.pose, endYaw ?? nearest(heading, from.yaw), list);
  }
  const turnBy = m.turnBy ?? 0.8;
  const yawAt = (t: number) => (endYaw === undefined ? from.yaw : from.yaw + (endYaw - from.yaw) * smooth((t - ph.antic) / Math.max(0.02, ph.action * turnBy)));
  const ts = [0, ...list.map((x) => x.t)];
  const yaws = [from.yaw, ...list.map((x) => yawAt(x.t + 0.001))];
  const offs = [from.off, ...list.map((x, i) => {
    const w = toWorld(x.pose, H, yaws[i + 1]);
    const e = b.edits?.[x.name];
    if (e) for (const ball of BALLS) if (e[ball]) w[ball] = add(w[ball], e[ball]!);
    return w;
  })];
  const f = Object.fromEntries(BALLS.map((x) => [x, bowed(x, ts, offs.map((o) => o[x]), offs.map((o) => o.chest), b.arc)])) as Record<Ball, (t: number) => Vec3>;
  const twist = curve(ts, [from.twist, ...list.map((x) => x.pose.twist)]);
  const lookY = curve(ts, [from.look[0], ...list.map((x) => x.pose.look[0])]);
  const lookP = curve(ts, [from.look[1], ...list.map((x) => x.pose.look[1])]);
  const yaw = curve(ts, yaws);
  const rigs = [from.rig ?? NO_RIG, ...list.map((x) => rigOfPose(x.pose))];
  const rig = rigs.some((r) => r !== NO_RIG) ? (t: number) => alongRigs(ts, rigs, t) : () => NO_RIG;
  const warp = pulled(b, m, ts);
  return (raw) => {
    const s = spacingAt(b.spacing, (raw - ph.antic) / ph.action);
    const t = warp(raw);
    const off = {} as Record<Ball, Vec3>;
    for (const x of BALLS) off[x] = f[x](t);
    return { root: add(from.root, pathAt(b.path, raw < ph.antic ? 0 : s)), yaw: yaw(t), twist: twist(t), look: [lookY(t), lookP(t)], off, rig: rig(t) };
  };
}

function alongRigs(ts: number[], rigs: Rig[], t: number): Rig {
  let i = ts.length - 1;
  while (i > 0 && t < ts[i]) i--;
  return i >= ts.length - 1 ? rigs[i] : mixRig(rigs[i], rigs[i + 1], smooth((t - ts[i]) / Math.max(1e-6, ts[i + 1] - ts[i])));
}

function overlay(b: Beat, m: Move, exaggerate: number, keysOut: Map<string, KeyPose[]>): Overlay {
  const ph = phases(b);
  const list = keyPoses(b, m, exaggerate, 1);
  keysOut.set(b.id, list.map(({ name, t, phase }) => ({ name, t, phase })));
  const ts = list.map((x) => x.t);
  const balls: Ball[] = m.region === "head" ? ["head"] : ["handL", "handR"];
  // Waving is one-handed: a hand that rests in every key is left to the body.
  const used = balls.filter((x) => x === "head" || list.some((l) => dist(l.pose.balls[x], POSES.stand.balls[x]) > 0.09));
  const f = used.map((x) => [x, bowed(x, ts, list.map((l) => sub(l.pose.balls[x], l.pose.balls.chest)), list.map(() => [0, 0, 0] as Vec3), b.arc)] as const);
  const lookY = curve(ts, list.map((x) => x.pose.look[0]));
  const lookP = curve(ts, list.map((x) => x.pose.look[1]));
  const rigs = list.map((x) => rigOfPose(x.pose));
  const warp = pulled(b, m, ts);
  const fadeIn = clamp(ph.antic, 0.08, 0.25);
  const fadeOut = clamp(ph.settle, 0.1, 0.35);
  return {
    t0: b.start,
    t1: b.start + ph.dur,
    beat: b,
    region: m.region === "head" ? "head" : "arms",
    at: (raw) => {
      const t = warp(raw);
      return { balls: Object.fromEntries(f.map(([x, g]) => [x, g(t)])), look: [lookY(t), lookP(t)], rig: alongRigs(ts, rigs, t) };
    },
    weight: (t) => Math.min(smooth(t / fadeIn), smooth((ph.dur - t) / fadeOut)),
  };
}

const rest = (pos: Vec3, facing: number, poseId: string | undefined, H: number): Raw => {
  const p = poseOf(poseId);
  return { root: pos, yaw: facing, twist: p.twist, look: p.look, off: toWorld(p, H, facing) };
};
/** A held pose lands on its own last frame, whatever the beat was doing. */
const rawAt = (segs: Segment[], t: number): { raw: Raw; seg: Segment; index: number } => {
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const seg = segs[lo];
  return { raw: seg.at(clamp(t - seg.t0, 0, seg.t1 - seg.t0)), seg, index: lo };
};

/** Shots that place this element, as moments it is put somewhere new. */
const marksOf = (doc: AnimDoc, id: string) => doc.shots.filter((s) => s.marks[id]).map((s) => ({ t: s.start, ...s.marks[id] }));

/** How heavy an action is for the one who does it: the beat's own weight, moved by the weight of the body. */
export const weightOf = (el: Pick<AnimElement, "mass"> | undefined, b: Pick<Beat, "weight">) => (el?.mass === undefined ? b.weight : clamp(b.weight + (el.mass - 0.5) * 0.9, 0, 1));
export const weighed = (el: AnimElement | undefined, b: Beat): Beat => (el?.mass === undefined || el.mass === 0.5 ? b : { ...b, weight: weightOf(el, b) });

function compileCharacter(c: Compiled, el: AnimElement, before: Compiled | null): CharTrack {
  const { doc, keys } = c;
  const style = STYLES[doc.style];
  // A heavy character makes every action of theirs heavier.
  const mine = doc.beats.filter((b) => b.el === el.id).map((b) => weighed(el, b)).sort((a, b) => a.start - b.start);
  const overlap = style.overlap * (el.loose ?? 1);
  const segs: Segment[] = [];
  const first = rest(el.pos, el.facing, el.pose, el.height);
  segs.push({ t0: -1e9, t1: -1e9, at: () => first, lag: NO_LAG });
  const impacts: CharTrack["impacts"] = [];
  const overlays: Overlay[] = [];
  const added: Added[] = [];
  let last: { beat: Beat; solved: Solved } | undefined;
  const region = (b: Beat) => moveOf(b.move).region;
  /** Another beat that moves the whole body while this one runs. */
  const under = (b: Beat) => mine.some((x) => x !== b && !x.free && !x.poses && !(x.rig && !moveOf(x.move).gait) && region(x) === "body" && x.move !== "idle" && x.start <= b.start + 0.001 && x.start + x.dur > b.start + 0.05);
  /** The body is busy with another beat for some of the time. */
  const busy = (b: Beat) => mine.some((x) => x !== b && region(x) === "body" && x.move !== "idle" && x.start < b.start + b.dur - 0.05 && x.start + x.dur > b.start + 0.05);
  const handsBusy = (b: Beat) => mine.some((x) => x !== b && (region(x) === "arms" || !!x.poses || !!x.free?.balls.handL || !!x.free?.balls.handR) && x.start < b.start + b.dur && x.start + x.dur > b.start);
  const events = [...marksOf(doc, el.id).map((m) => ({ t: m.t, mark: m, beat: undefined })), ...mine.map((b) => ({ t: b.start, beat: b, mark: undefined }))].sort((a, b) => a.t - b.t || (a.mark ? -1 : 1));
  for (const e of events) {
    if (e.mark) {
      const r = rest(e.mark.pos, e.mark.facing, e.mark.pose ?? el.pose, el.height);
      segs.push({ t0: e.t, t1: e.t, at: () => r, lag: NO_LAG });
      continue;
    }
    const b = e.beat!;
    const m = moveOf(b.move);
    if (b.rig && m.region !== "body" && busy(b)) {
      if (m.region !== "voice") overlays.push(rigOverlay(b, m, el, doc.style, c));
      if (b.speech?.line.trim()) added.push(speechAdded(b, m.region === "voice" && !handsBusy(b), keys));
      continue;
    }
    if (b.rig) {
      const { at, solved } = rigSegment(doc, before, b, segs, el, last, keys);
      segs.push({ t0: b.start, t1: b.start + phases(b).dur, beat: b, at, lag: NO_LAG });
      for (const h of solved.hits) impacts.push({ t: b.start + rigMoment(b, solved.secs, h.t), strength: h.strength * (0.6 + 0.6 * b.weight) });
      c.rigs.set(b.id, solved);
      last = { beat: b, solved };
      if (b.speech?.line.trim()) added.push(speechAdded(b, !handsBusy(b), keys));
      continue;
    }
    if (m.region === "body") last = undefined;
    if (b.poses?.length) {
      const now = rawAt(segs, b.start).raw;
      const solids = solidsFor(doc, b, now, el.height);
      const { at, keys: played } = poseSegment(b, now, el, style, solids, keys);
      segs.push({ t0: b.start, t1: b.start + phases(b).dur, beat: b, at, lag: lags(b, overlap) });
      const times = poseTimes(b);
      played.forEach((k, i) => {
        // A pose reached at full speed that folds the body is a hit.
        if (k.ease === "ease-in" && (k.stretch ?? 0) < -0.05) impacts.push({ t: b.start + times[i].t, strength: -(k.stretch ?? 0) * 0.55 * (0.6 + 0.6 * b.weight) });
      });
      if (b.speech?.line.trim()) added.push(speechAdded(b, false, keys));
      continue;
    }
    if (b.free) {
      const now = rawAt(segs, b.start).raw;
      if (under(b)) added.push(freeAdded(b, now, el, keys));
      else segs.push({ t0: b.start, t1: b.start + phases(b).dur, beat: b, at: freeSegment(b, now, el, keys), lag: lags(b, overlap) });
    }
    if (b.speech?.line.trim()) added.push(speechAdded(b, m.region !== "arms" && !handsBusy(b), keys));
    if (b.free || m.region === "voice") continue;
    if ((m.region === "arms" || m.region === "head") && !b.keys?.length) {
      overlays.push(overlay(b, m, style.exaggerate, keys));
      continue;
    }
    const from = rawAt(segs, b.start).raw;
    const ph = phases(b);
    segs.push({ t0: b.start, t1: b.start + ph.dur, beat: b, at: bodySegment(b, from, el, style.exaggerate, keys), lag: lags(b, overlap) });
    if (m.impact) impacts.push({ t: b.start + ph.antic + ph.action, strength: m.impact * (0.6 + 0.6 * b.weight) });
  }
  for (const b of doc.beats) for (const o of dribbles(doc, b, el)) overlays.push(o);
  return { kind: "character", el, segs, overlays, added, impacts };
}

/** A hand that keeps sending a ball to the floor pumps with it, whatever the legs do: down after the touch, up again to meet it. */
function dribbles(doc: AnimDoc, b: Beat, el: AnimElement): Overlay[] {
  const list = b.touches && [...b.touches].sort((x, y) => x.t - y.t);
  if (!list) return [];
  const out: Overlay[] = [];
  for (const hand of ["handL", "handR"] as const) {
    const mine = (x: Touch | undefined) => !!x && x.at !== "floor" && "el" in x.at && x.at.el === el.id && (x.at.ball ?? "handR") === hand && !!x.under;
    const at = list.flatMap((x, i) => (mine(x) && (list[i + 1]?.at === "floor" || list[i - 1]?.at === "floor") ? [x.t] : []));
    if (at.length < 2) continue;
    const side = hand === "handL" ? 1 : -1;
    const [t0, t1] = [at[0] - 0.25, at.at(-1)! + 0.2];
    out.push({
      t0: b.start + t0, t1: b.start + t1, beat: b, region: "arms",
      at: (raw) => {
        const t = raw + t0;
        let i = 0;
        while (i < at.length - 2 && t >= at[i + 1]) i++;
        // Highest just before the ball comes, pushed through in the first third of the way down.
        const u = clamp((t - at[i]) / Math.max(0.05, at[i + 1] - at[i]), 0, 1);
        const push = u < 0.34 ? smooth(u / 0.34) : 1 - smooth((u - 0.34) / 0.66);
        return { balls: { [hand]: [side * 0.2, -0.2 - 0.13 * push, 0.24] }, look: [0, 0], rig: NO_RIG };
      },
      weight: (t) => Math.min(smooth(t / 0.2), smooth((t1 - t0 - t) / 0.18)),
    });
  }
  return out;
}

/** Where a held prop sits: resting on top of the ball that holds it. */
const HOLD_LIFT = 0.06;
function heldAt(c: Compiled, a: Attach, el: AnimElement, t: number): Vec3 {
  const h = c.tracks.get(a.to);
  if (!h) return el.pos;
  if (h.kind === "prop") return add(propAt(c, a.to, t).p, [0, (h.el.size[1] + el.size[1]) / 2, 0]);
  return add(ballAt(c, a.to, a.ball, t), [0, HOLD_LIFT * h.el.height * 0.8 + el.size[1] * 0.38, 0]);
}

function compileProp(c: Compiled, el: AnimElement): PropTrack {
  const doc = c.doc;
  const track: PropTrack = { kind: "prop", el, segs: [], impacts: [] };
  c.tracks.set(el.id, track);
  const lift = el.shape === "tree" ? 0 : el.size[1] / 2;
  const segs = track.segs;
  const place = (p: Vec3) => () => ({ p, spin: 0 });
  segs.push(el.attach ? { t0: -1e9, t1: -1e9, attach: el.attach } : { t0: -1e9, t1: -1e9, at: place(add(el.pos, [0, lift, 0])) });
  const events = [...marksOf(doc, el.id).map((m) => ({ t: m.t, mark: m, beat: undefined })), ...doc.beats.filter((b) => b.el === el.id || b.rig?.touch?.with === el.id).map((b) => ({ t: b.start, beat: b, mark: undefined }))].sort((a, b) => a.t - b.t || (a.mark ? -1 : 1));
  for (const e of events) {
    if (e.mark) {
      segs.push({ t0: e.t, t1: e.t, at: place(add(e.mark.pos, [0, lift, 0])) });
      continue;
    }
    const b = e.beat!;
    if (b.el !== el.id) {
      touchProp(c, el, b, track);
      continue;
    }
    if (b.touches?.length) {
      followTouches(c, el, b, track);
      continue;
    }
    const ph = phases(b);
    const from = propAt(c, el.id, b.start);
    const land = b.start + ph.antic + ph.action;
    const to = b.catchBy ? sub(heldAt(c, b.catchBy, el, land), from.p) : b.path.to;
    const path = { ...b.path, to, shape: b.catchBy && b.path.shape === "none" ? ("arc" as const) : b.path.shape };
    if (path.shape === "bounce") from.p = [from.p[0], from.p[1] - path.height, from.p[2]];
    const flat = Math.hypot(to[0], to[2]);
    const turns = b.move === "prop-roll" || b.move === "prop-bounce" ? flat / Math.max(0.05, el.size[1] / 2) : b.catchBy ? Math.PI * 1.5 : 0;
    const back = b.path.shape === "none" ? 0 : -0.04 * Math.min(1, flat);
    segs.push({
      t0: b.start,
      t1: land,
      beat: b,
      at: (t) => {
        const s = t < ph.antic ? 0 : spacingAt(b.spacing, (t - ph.antic) / ph.action);
        const p = add(from.p, pathAt(path, s));
        const wind = ph.antic > 0.03 && t < ph.antic ? Math.sin((Math.PI * t) / ph.antic) * back : 0;
        return { p: flat ? add(p, [to[0] / flat, 0, to[2] / flat], wind) : p, spin: from.spin + turns * s };
      },
    });
    if (b.catchBy) segs.push({ t0: land, t1: land, attach: b.catchBy });
    if (moveOf(b.move).impact) track.impacts.push(...bounceTimes().map((u, i) => ({ t: b.start + ph.antic + u * ph.action, strength: 0.8 * 0.6 ** i })));
  }
  return track;
}
const GRAVITY = 9.81;
const STEP = 1 / 60;
/** An object nobody holds: gravity, the floor and friction until it lies still. Adds its way to `pts`, a point every STEP. */
function letGo(pts: { p: Vec3; spin: number }[], v: Vec3, floor: number, round: boolean, roll: (p: Vec3, q: Vec3) => number, hit: (i: number, strength: number) => void): void {
  let { p, spin } = pts.at(-1)!;
  for (let i = 0; i < 480 && (Math.hypot(...v) > 0.04 || p[1] > floor + 0.01); i++) {
    v = [v[0], v[1] - GRAVITY * STEP, v[2]];
    let q = add(p, v, STEP);
    if (q[1] < floor) {
      const hard = v[1] < -0.5;
      const keep = round ? (hard ? 0.86 : 1 - 0.7 * STEP) : hard ? 0.5 : Math.max(0, 1 - (0.5 * GRAVITY * STEP) / Math.max(0.01, Math.hypot(v[0], v[2])));
      v = [v[0] * keep, hard ? -v[1] * (round ? 0.55 : 0.15) : 0, v[2] * keep];
      if (hard) hit(i, Math.min(0.8, -v[1] * 0.12 + 0.2));
      q = [q[0], floor, q[2]];
    }
    spin += roll(q, p);
    p = q;
    pts.push({ p, spin });
  }
}

/** Where a contact puts the middle of the object at a moment. The floor is worked out from the contacts either side of it. */
function touchAt(c: Compiled, el: AnimElement, x: Exclude<Touch["at"], "floor">, how: Touch, t: number): Vec3 {
  if ("p" in x) return x.p;
  const h = c.tracks.get(x.el);
  if (h?.kind !== "character") return heldAt(c, { to: x.el, ball: "handR" }, el, t);
  const ball = x.ball ?? "handR";
  const p = ballAt(c, x.el, ball, t);
  if (how.past) {
    const d = sub(p, ballAt(c, x.el, "chest", t));
    return add(p, d, how.past / (Math.hypot(...d) || 1));
  }
  const H = h.el.height;
  if (ball === "head") return add(p, [0, 0.11 * H + el.size[1] * 0.4, 0]);
  if (how.under) return add(p, [0, -0.04 * H - el.size[1] / 2, 0]);
  return heldAt(c, { to: x.el, ball }, el, t);
}

/** An object that goes from contact to contact. Between two it flies on the arc that takes it there in time. */
function followTouches(c: Compiled, el: AnimElement, b: Beat, track: PropTrack): void {
  const r = el.size[1] / 2;
  const list = [...b.touches!].sort((x, y) => x.t - y.t);
  const from = propAt(c, el.id, b.start);
  const solid = (i: number, way: 1 | -1): { p: Vec3; t: number } | undefined => {
    for (let j = i + way; j >= 0 && j < list.length; j += way) {
      const x = list[j];
      const t = b.start + x.t + (way < 0 ? (x.hold ?? 0) : 0);
      if (x.at !== "floor") return { p: touchAt(c, el, x.at, x, t), t };
    }
    return way < 0 ? { p: from.p, t: b.start } : undefined;
  };
  const where = (i: number, t: number): Vec3 => {
    const x = list[i];
    if (x.at !== "floor") return touchAt(c, el, x.at, x, t);
    // Straight under its way, nearer to where it goes the later it comes down.
    const [a, z] = [solid(i, -1)!, solid(i, 1)];
    const q = z ? lerp3(a.p, z.p, clamp((b.start + x.t - a.t) / Math.max(0.01, z.t - a.t), 0, 1)) : a.p;
    return [q[0], r, q[2]];
  };
  let spin = from.spin;
  let at = { p: from.p, t: b.start };
  let v: Vec3 = [0, 0, 0];
  const turn = el.shape === "sphere" ? 9 : 0;
  list.forEach((x, i) => {
    const t1 = b.start + x.t;
    const to = where(i, t1);
    const a = at;
    const T = t1 - a.t;
    if (T > 0.004 && (i > 0 || dist(a.p, to) > 0.02)) {
      const s0 = spin;
      track.segs.push({ t0: a.t, t1, beat: b, at: (s) => ({ p: add(lerp3(a.p, to, s / T), [0, 0.5 * GRAVITY * s * (T - s), 0]), spin: s0 + s * turn }) });
      spin += T * turn;
      v = [(to[0] - a.p[0]) / T, (to[1] - a.p[1]) / T - 0.5 * GRAVITY * T, (to[2] - a.p[2]) / T];
    }
    if (x.at === "floor") track.impacts.push({ t: t1, strength: clamp(-v[1] * 0.08, 0.1, 0.6) });
    const t2 = t1 + (x.hold ?? 0);
    if (x.hold) {
      const s0 = spin;
      track.segs.push({ t0: t1, t1: t2, beat: b, held: x.at !== "floor" && "el" in x.at ? { to: x.at.el, ball: x.at.ball ?? "handR" } : undefined, at: (s) => ({ p: where(i, t1 + s), spin: s0 }) });
      v = [0, 0, 0];
    }
    at = { p: where(i, t2), t: t2 };
  });
  const end = list.at(-1)!;
  // Still in somebody's hands when the beat is over: it stays there.
  if (end.hold && end.at !== "floor" && "el" in end.at) {
    const [x, t0] = [end.at, b.start + end.t];
    const s0 = spin;
    track.segs.push({ t0, t1: 1e9, beat: b, held: { to: x.el, ball: x.ball ?? "handR" }, at: (s) => ({ p: touchAt(c, el, x, end, t0 + s), spin: s0 }) });
    return;
  }
  const round = el.shape === "sphere";
  const out: Vec3 = end.at === "floor" ? [v[0] * 0.8, -v[1] * (round ? 0.6 : 0.15), v[2] * 0.8] : [v[0] * 0.12, Math.min(0, v[1]) * 0.4, v[2] * 0.12];
  const pts = [{ p: at.p, spin }];
  const roll = (p: Vec3, q: Vec3) => (round ? (Math.hypot(p[0] - q[0], p[2] - q[2]) / Math.max(0.05, r)) * (p[0] < q[0] ? -1 : 1) : 0);
  letGo(pts, out, r, round, roll, (i, strength) => track.impacts.push({ t: at.t + i * STEP, strength }));
  track.segs.push({
    t0: at.t, t1: at.t + (pts.length - 1) * STEP, beat: b,
    at: (x) => {
      const u = clamp(x / STEP, 0, pts.length - 1);
      const i = Math.max(0, Math.min(pts.length - 2, Math.floor(u)));
      return pts.length < 2 ? pts[0] : { p: lerp3(pts[i].p, pts[i + 1].p, u - i), spin: pts[i].spin + (pts[i + 1].spin - pts[i].spin) * (u - i) };
    },
  });
}
/** An object while a rig beat has it: carried, struck, pushed or caught by the solver, then left to gravity, the floor and friction. */
function touchProp(c: Compiled, el: AnimElement, b: Beat, track: PropTrack): void {
  const solved = c.rigs.get(b.id);
  const o = originOf(c, b);
  const t = b.rig!.touch!;
  if (!solved || !o || (!solved.thing && solved.grab === undefined)) return;
  const moment = (x: number) => b.start + rigMoment(b, solved.secs, x);
  const was = (x: number) => propAt(c, el.id, x);
  const r = el.size[1] / 2;
  if (solved.grab !== undefined) {
    const hand = t.limb === "handL" ? "handL" : "handR";
    const hold: Attach = { to: b.el, ball: hand };
    const at = moment(solved.grab);
    if (t.kind === "catch") {
      // It leaves whatever it was doing in time to reach the hand, on the arc gravity gives it.
      const seg = track.segs.filter((s) => s.t0 <= b.start).at(-1)!;
      const t0 = Math.max(b.start, at - 1.1, seg.loose ?? -1e9);
      const a = was(t0);
      const z = heldAt(c, hold, el, at);
      const T = Math.max(0.05, at - t0);
      if (dist(a.p, z) > 0.05) track.segs.push({ t0, t1: at, at: (x) => ({ p: add(lerp3(a.p, z, x / T), [0, 0.5 * GRAVITY * x * (T - x), 0]), spin: a.spin + x * 6 }) });
    }
    track.segs.push({ t0: at, t1: at, attach: hold });
    return;
  }
  const time = rigTime(b, solved.secs);
  const dur = phases(b).dur;
  const start = was(b.start - 1e-4);
  const world = (x: number): Vec3 => add(o.root, rotY(solved.thing!(time(x)), o.yaw), o.height);
  // From where it was to where the solver has it, so nothing jumps.
  const gap = sub(start.p, world(0));
  const inHand = (x: number): Vec3 => add(world(x), gap, 1 - smooth(x / 0.25));
  const round = el.shape === "sphere";
  const pts: { p: Vec3; spin: number }[] = [];
  const n = Math.ceil(dur / STEP);
  let spin = start.spin;
  const roll = (p: Vec3, q: Vec3) => (round ? (Math.hypot(p[0] - q[0], p[2] - q[2]) / Math.max(0.05, r)) * (p[0] < q[0] ? -1 : 1) : 0);
  for (let i = 0; i <= n; i++) {
    const p = inHand(Math.min(dur, i * STEP));
    if (i) spin += roll(p, pts[i - 1].p);
    pts.push({ p, spin });
  }
  const v = sub(pts[n].p, pts[Math.max(0, n - 2)].p).map((x) => x / (2 * STEP)) as Vec3;
  letGo(pts, v, o.root[1] + r, round, roll, (i, strength) => track.impacts.push({ t: b.start + (n + i) * STEP, strength }));
  track.segs.push({
    t0: b.start, t1: b.start + (pts.length - 1) * STEP, beat: b, loose: solved.release === undefined ? undefined : moment(solved.release),
    at: (x) => {
      const u = clamp(x / STEP, 0, pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(u));
      return { p: lerp3(pts[i].p, pts[i + 1].p, u - i), spin: pts[i].spin + (pts[i + 1].spin - pts[i].spin) * (u - i) };
    },
  });
}
function bounceTimes(hops = 4): number[] {
  const T = Array.from({ length: hops }, (_, i) => (i === 0 ? 1 : 2 * Math.sqrt(0.55 ** i)));
  const all = T.reduce((a, b) => a + b, 0);
  let t = 0;
  return T.map((x) => (t += x) / all);
}

export function compile(doc: AnimDoc): Compiled {
  // A hand meets an object where the object is, and the object goes where the hand sent it: with every beat that
  // touches something, what comes after it is worked out once more.
  const touches = doc.beats.filter((b) => b.rig?.touch).length;
  let before: Compiled | null = null;
  for (let i = 0; ; i++) {
    const c: Compiled = { doc, tracks: new Map(), keys: new Map(), rigs: new Map() };
    for (const el of doc.elements) if (el.kind === "character") c.tracks.set(el.id, compileCharacter(c, el, before));
    for (const el of doc.elements) if (el.kind === "prop") compileProp(c, el);
    if (i >= Math.min(touches, 6)) return c;
    before = c;
  }
}

/* ───────────── evaluate ───────────── */

export interface BallState {
  p: Vec3;
  /** Direction of travel (unit) and how much longer the ball is along it (1 = round). */
  dir: Vec3;
  stretch: number;
  /** Height against its round height (1 = round); it widens to keep its volume. */
  squash: number;
}
export interface BodyState {
  balls: Record<Ball, BallState>;
  root: Vec3;
  yaw: number;
  /** Facing of the shoulders and the head, degrees. */
  chestYaw: number;
  headYaw: number;
  headPitch: number;
  height: number;
  rig: Rig;
  /** Set while the whole body is turned over, as in a flip or lying down. */
  over?: Over;
  beat?: Beat;
}

const breathe = (ball: Ball, t: number, H: number) => (ball === "chest" ? 0.006 : ball === "head" ? 0.009 : ball === "handL" || ball === "handR" ? 0.007 : ball === "hips" ? 0.003 : 0) * H * Math.sin(t * 2.1);

/** One ball with overlays, at its own (late) time. World metres. */
function ballRaw(tr: CharTrack, ball: Ball, t: number): Vec3 {
  const { raw, seg } = rawAt(tr.segs, t);
  const H = tr.el.height;
  let p = add(raw.root, raw.off[ball]);
  const chest = add(raw.root, raw.off.chest);
  for (const o of tr.overlays) {
    if (t < o.t0 || t > o.t1) continue;
    const v = o.at(t - o.t0).balls[ball];
    if (!v) continue;
    const w = rotY(v, raw.yaw);
    p = lerp3(p, add(chest, w, H), o.weight(t - o.t0));
  }
  for (const a of tr.added) {
    if (t < a.t0 || t > a.t1) continue;
    const v = a.balls[ball]?.(t - a.t0);
    if (v) p = add(p, rotY(v, raw.yaw), H * a.weight(t - a.t0));
  }
  const calm = smooth((t - seg.t1) / 0.6);
  if (calm > 0) p = add(p, [0, breathe(ball, t, H) * calm, 0]);
  const f = seg.beat && t < seg.t1 ? FEEL[seg.beat.intent] : undefined;
  if (f && ball !== "footL" && ball !== "footR") {
    const k = seg.beat!.feeling * H;
    if (f.shake) p = add(p, [Math.sin(t * 61 + BALLS.indexOf(ball)) * f.shake * k * 0.5, Math.sin(t * 47) * f.shake * k * 0.4, 0]);
    if (f.bounce) p = add(p, [0, Math.abs(Math.sin(t * 7)) * f.bounce * k * smooth((seg.t1 - t) / 0.2) * smooth((t - seg.t0) / 0.2), 0]);
  }
  return p;
}

/** How late a ball runs now. Slides from one beat's lag to the next, and never reaches back past a cut. */
function lagAt(tr: CharTrack, ball: Ball, t: number): number {
  const { seg, index } = rawAt(tr.segs, t);
  const before = index > 0 ? tr.segs[index - 1].lag[ball] : 0;
  const lag = before + (seg.lag[ball] - before) * smooth((t - seg.t0) / 0.15);
  if (!seg.beat) return 0;
  for (let i = index; i >= 0; i--) if (!tr.segs[i].beat) return Math.max(0, Math.min(lag, i === 0 ? lag : t - tr.segs[i].t0));
  return lag;
}

export function ballAt(c: Compiled, id: string, ball: Ball, t: number): Vec3 {
  const tr = c.tracks.get(id);
  if (!tr || tr.kind !== "character") return [0, 0, 0];
  return ballRaw(tr, ball, t - lagAt(tr, ball, t));
}

/** Seconds since the last cut that placed this element, so nothing trails across it. */
function sinceCut(segs: { t0: number; beat?: Beat; attach?: Attach }[], t: number): number {
  let cut = -1e9;
  for (const s of segs) if (s.t0 <= t && !s.beat && !s.attach) cut = s.t0;
  return t - cut;
}

const ring = (impacts: { t: number; strength: number }[], t: number) => {
  let q = 0;
  for (const i of impacts) {
    const x = t - i.t;
    if (x >= 0 && x < 0.7) q += i.strength * Math.exp(-x / 0.1) * Math.cos(x * 16);
  }
  return q;
};

/** Shoulders, bends and turned hands now. A beat's rig takes over from the one before it in a quarter of a second. */
function rigAt(tr: CharTrack, t: number): Rig {
  const { raw, seg, index } = rawAt(tr.segs, t);
  const own = (s: Segment, r: Rig = NO_RIG): Rig => {
    const f = s.beat && (!s.beat.poses || s.beat.drawnFor !== s.beat.intent) ? FEEL[s.beat.intent].shoulders : undefined;
    if (!f) return r;
    const k = s.beat!.feeling;
    return { ...r, L: [r.L[0] + f[0] * k, r.L[1] + f[1] * k], R: [r.R[0] + f[0] * k, r.R[1] + f[1] * k] };
  };
  let out = own(seg, raw.rig);
  if (index > 0 && seg.beat && t - seg.t0 < 0.25) {
    const last = tr.segs[index - 1];
    out = mixRig(own(last, last.at(Math.min(seg.t0, last.t1) - last.t0).rig), out, smooth((t - seg.t0) / 0.25));
  }
  for (const o of tr.overlays) {
    if (t < o.t0 || t > o.t1) continue;
    const { L, R } = o.at(t - o.t0).rig;
    const w = o.weight(t - o.t0);
    out = { ...out, L: [out.L[0] + L[0] * w, out.L[1] + L[1] * w], R: [out.R[0] + R[0] * w, out.R[1] + R[1] * w] };
  }
  for (const a of tr.added) {
    if (!a.shoulders || t < a.t0 || t > a.t1) continue;
    const { L, R } = a.shoulders(t - a.t0);
    out = { ...out, L: [out.L[0] + L[0], out.L[1] + L[1]], R: [out.R[0] + R[0], out.R[1] + R[1]] };
  }
  return out;
}

/**
 * Squash and stretch of the skeleton itself, not only of its parts: a body that gives more than usual sinks into its
 * landings and lengthens at speed from the hips up, one that gives less keeps its length. Hands ride with the chest
 * unless they are down on something; the feet stay where they are.
 */
function rubber(balls: Record<Ball, BallState>, H: number, more: number): void {
  const floor = Math.min(balls.footL.p[1], balls.footR.p[1]);
  const k = (b: Ball) => clamp((balls[b].squash - 1) * 0.9 + (balls[b].stretch - 1) * Math.abs(balls[b].dir[1]) * 0.8, -0.4, 0.4) * more;
  const [hip, mid, top] = [balls.hips.p[1], balls.chest.p[1], balls.head.p[1]];
  const hips = Math.max(Math.min(0, 0.08 * H - (hip - floor)), k("hips") * Math.max(0, hip - floor) * 0.35);
  const chest = hips + Math.max(0, mid - hip) * k("chest");
  const head = chest + Math.max(0, top - mid) * k("head");
  const lift = (b: Ball, by: number) => (balls[b].p = add(balls[b].p, [0, by, 0]));
  for (const h of ["handL", "handR"] as const) lift(h, chest * clamp((balls[h].p[1] - floor) / (0.2 * H) - 0.3, 0, 1));
  lift("hips", hips);
  lift("chest", chest);
  lift("head", head);
}

/** The whole body at a moment. `still` shows the drawing itself, for posing: nothing lags and nothing is stretched by speed. */
export function bodyAt(c: Compiled, id: string, t: number, still = false): BodyState | null {
  const tr = c.tracks.get(id);
  if (!tr || tr.kind !== "character") return null;
  const style = STYLES[c.doc.style];
  const H = tr.el.height;
  const squashy = style.squash * (tr.el.squash ?? 1);
  const { raw, seg } = rawAt(tr.segs, t);
  const loose = seg.beat ? 1.15 - 0.5 * seg.beat.weight : 0.8;
  const dt = still ? 0 : Math.min(1 / 48, Math.max(0, sinceCut(tr.segs, t)));
  const rig = rigAt(tr, t);
  const balls = {} as Record<Ball, BallState>;
  for (const b of BALLS) {
    const p = still ? ballRaw(tr, b, t) : ballAt(c, id, b, t);
    const q = dt > 1e-3 ? ballAt(c, id, b, t - dt) : p;
    const v = sub(p, q);
    const len = Math.hypot(...v);
    const speed = dt > 1e-3 ? len / dt / H : 0;
    const share = b === "hips" ? 1 : b === "chest" ? 0.8 : b === "head" ? 0.55 : 0.7;
    const stretch = 1 + clamp((speed - 0.6) * 0.055 * squashy * loose, 0, tr.el.squash === undefined ? 0.45 : 0.45 * Math.max(1, tr.el.squash)) * share;
    balls[b] = { p, dir: len > 1e-6 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 1, 0], stretch, squash: 1 };
  }
  const floor = Math.min(balls.footL.p[1], balls.footR.p[1]);
  const fold = clamp(1 - (balls.hips.p[1] - floor) / (0.44 * H), 0, 1);
  for (const b of BALLS) {
    const share = b === "hips" ? 0.34 : b === "chest" ? 0.22 : b === "head" ? 0.12 : 0.1;
    const late = b === "chest" ? 0.03 : b === "head" ? 0.06 : 0;
    const press = b === "hips" ? fold * 0.2 : b === "chest" ? fold * 0.1 : 0;
    const drawn = rig.stretch * (b === "hips" ? 0.3 : b === "chest" ? 0.24 : b === "head" ? 0.12 : 0);
    balls[b].squash = clamp(1 - ((still ? 0 : ring(tr.impacts, t - late)) * share + press - drawn) * squashy, 0.5, 1.4);
  }
  if ((tr.el.squash ?? 1) !== 1 && !raw.over) rubber(balls, H, (tr.el.squash ?? 1) - 1);
  let look = raw.look;
  for (const o of tr.overlays) {
    if (o.region !== "head" || t < o.t0 || t > o.t1) continue;
    const w = o.weight(t - o.t0);
    const l = o.at(t - o.t0).look;
    look = [look[0] + (l[0] - look[0]) * w, look[1] + (l[1] - look[1]) * w];
  }
  for (const a of tr.added) {
    if (t < a.t0 || t > a.t1) continue;
    const l = a.look(t - a.t0);
    const w = a.weight(t - a.t0);
    look = [look[0] + l[0] * w, look[1] + l[1] * w];
    // Speech squashes and stretches the head as a landing does, only smaller: long on an open vowel, flat on closed lips.
    const say = a.speech && mouthAt(a.speech.plan, t - a.speech.from);
    if (say) {
      const k = (0.4 + 0.6 * a.beat.speech!.energy) * Math.max(0.35, squashy);
      balls.head.squash = clamp(balls.head.squash + (say.open * 0.13 - say.press * 0.09) * k, 0.5, 1.4);
      balls.chest.squash = clamp(balls.chest.squash + say.open * 0.035 * k, 0.5, 1.4);
    }
  }
  // The head looks a little ahead of the turn, the shoulders arrive a little after it.
  const ahead = rawAt(tr.segs, t + 0.04).raw.yaw;
  const behind = rawAt(tr.segs, t - Math.min(0.05, dt * 2.4)).raw.yaw;
  const cut = Math.abs(ahead - raw.yaw) > 60;
  return { balls, root: raw.root, yaw: raw.yaw, chestYaw: behind + raw.twist, headYaw: (cut ? raw.yaw : ahead) + raw.twist * 0.3 + look[0], headPitch: look[1], height: H, rig, over: raw.over, beat: t < seg.t1 ? seg.beat : undefined };
}

export function propAt(c: Compiled, id: string, t: number): { p: Vec3; spin: number; squash: number; held: boolean } {
  const tr = c.tracks.get(id);
  if (!tr || tr.kind !== "prop") return { p: [0, 0, 0], spin: 0, squash: 1, held: false };
  let seg = tr.segs[0];
  for (const s of tr.segs) if (s.t0 <= t) seg = s;
  if (seg.attach) return { p: heldAt(c, seg.attach, tr.el, t), spin: 0, squash: 1, held: true };
  const s = seg.at!(clamp(t - seg.t0, 0, seg.t1 - seg.t0));
  return { ...s, squash: clamp(1 - ring(tr.impacts, t) * 0.3 * STYLES[c.doc.style].squash, 0.55, 1.35), held: !!seg.held };
}

/** The middle of anything, for cameras and labels. */
export function centreAt(c: Compiled, id: string, t: number): Vec3 {
  const tr = c.tracks.get(id);
  if (!tr) return [0, 0, 0];
  return tr.kind === "character" ? ballAt(c, id, "hips", t) : propAt(c, id, t).p;
}

/**
 * A loose end following `anchor`: where a damped spring with this swing (Hz) would have it now. Worked out
 * from the last moments of the anchor, not simulated, so jumping about the timeline gives the same answer.
 */
export function trail(anchor: (t: number) => Vec3, t: number, hz: number, damping = 0.35, since = 1e9): Vec3 {
  const w = 2 * Math.PI * hz;
  const wd = w * Math.sqrt(1 - damping * damping);
  const span = 4 / (damping * w);
  const n = 14;
  let sum = 0;
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * span;
    const k = Math.exp(-damping * w * x) * Math.sin(wd * x);
    const p = anchor(t - Math.min(x, since));
    sum += k;
    out[0] += p[0] * k;
    out[1] += p[1] * k;
    out[2] += p[2] * k;
  }
  return [out[0] / sum, out[1] / sum, out[2] / sum];
}
export const cutAge = (c: Compiled, id: string, t: number) => {
  const tr = c.tracks.get(id);
  return tr ? Math.max(0, sinceCut(tr.segs, t)) : 0;
};

/* ───────────── limbs ───────────── */

/** The bend of a two-part limb. It stretches when the target is out of reach, as a cartoon limb does. */
export function bend(a: Vec3, b: Vec3, upper: number, lower: number, hint: Vec3): Vec3 {
  const d = sub(b, a);
  const L = Math.max(1e-4, Math.hypot(...d));
  const u: Vec3 = [d[0] / L, d[1] / L, d[2] / L];
  if (L >= upper + lower) return add(a, u, (L * upper) / (upper + lower));
  const x = clamp((upper * upper - lower * lower + L * L) / (2 * L), -upper, upper);
  const y = Math.sqrt(Math.max(0, upper * upper - x * x));
  const dot = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2];
  let n: Vec3 = [hint[0] - u[0] * dot, hint[1] - u[1] * dot, hint[2] - u[2] * dot];
  let nl = Math.hypot(...n);
  if (nl < 1e-3) {
    n = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    nl = 1;
  }
  return add(add(a, u, x), [n[0] / nl, n[1] / nl, n[2] / nl], y);
}

export interface Limbs {
  shoulderL: Vec3;
  shoulderR: Vec3;
  elbowL: Vec3;
  elbowR: Vec3;
  hipL: Vec3;
  hipR: Vec3;
  kneeL: Vec3;
  kneeR: Vec3;
}
/** The way a joint points when nobody says: elbows out and back, knees forward, and down when the foot is behind a low body, as in a kneel. */
function hintFor(s: BodyState, j: Joint): Vec3 {
  const side = j.endsWith("L") ? 1 : -1;
  if (j.startsWith("elbow")) return [side * 0.55, -0.45, -0.7];
  const foot = s.balls[j === "kneeL" ? "footL" : "footR"].p;
  if (s.over) return [side * 0.35, 0.15, 1];
  const v = rotY(sub(foot, s.balls.hips.p), -s.yaw).map((n) => n / s.height);
  const behind = smooth((-v[2] - 0.04) / 0.1) * smooth((0.44 + v[1]) / 0.1);
  return lerp3([side * 0.35, 0.15, 1], [side * 0.12, -1, 0.45], behind);
}
export function limbs(s: BodyState, wide = 1): Limbs {
  const H = s.height;
  const { chest, hips } = s.balls;
  const shoulder = (side: "L" | "R") => {
    const [up, fwd] = s.rig[side];
    // A raised arm takes its shoulder along.
    const lift = clamp(((s.balls[`hand${side}`].p[1] - chest.p[1]) / H - 0.05) * 0.14, 0, 0.045);
    return add(chest.p, overturn(rotY([(side === "L" ? 1 : -1) * 0.118 * wide, 0.04 + up + (s.over ? 0 : lift), fwd], s.chestYaw), s.over), H);
  };
  const socket = (side: 1 | -1) => add(hips.p, overturn(rotY([side * 0.07 * wide, -0.03, 0], s.yaw), s.over), H);
  const out = { shoulderL: shoulder("L"), shoulderR: shoulder("R"), hipL: socket(1), hipR: socket(-1) } as Limbs;
  for (const j of JOINTS) {
    const arm = j.startsWith("elbow");
    const side = j.endsWith("L") ? "L" : "R";
    const { v, k } = s.rig.bends[j];
    const hint = overturn(rotY(lerp3(hintFor(s, j), v, k), arm ? s.chestYaw : s.yaw), s.over);
    const p = bend(out[`${arm ? "shoulder" : "hip"}${side}`], s.balls[`${arm ? "hand" : "foot"}${side}`].p, (arm ? 0.2 : 0.23) * H, (arm ? 0.2 : 0.22) * H, hint);
    // A knee rests on the ground, never in it.
    if (!arm) p[1] = Math.max(p[1], s.root[1] + 0.045 * H);
    out[j] = p;
  }
  return out;
}

/* ───────────── face ───────────── */

/** The expression at a moment. A chosen face wins, then the words shape the mouth, then the feeling. It blinks by itself. */
export function faceAt(c: Compiled, id: string, t: number): { eyes: EyesId; mouth: MouthId } {
  const tr = c.tracks.get(id);
  if (!tr || tr.kind !== "character") return { eyes: "open", mouth: "flat" };
  const now = [...tr.segs, ...tr.overlays, ...tr.added].filter((s) => s.beat && t >= s.t0 && t <= s.t1).sort((a, b) => a.t0 - b.t0).map((s) => s.beat!);
  // Between beats the last expression stays on.
  const last = now.at(-1) ?? tr.segs.filter((s) => s.beat && s.t1 < t).at(-1)?.beat;
  const base = FACE_OF[last?.intent ?? "neutral"];
  const pick = <T,>(ok: (x: string | undefined) => boolean, get: (b: Beat) => string | undefined) => [...now].reverse().map(get).find(ok) as T | undefined;
  const chosen = pick<MouthId>(isMouth, (b) => b.face?.mouth) ?? (now.length ? undefined : isMouth(last?.face?.mouth) ? last.face.mouth : undefined);
  let mouth: MouthId = chosen ?? base.mouth;
  let eyes: EyesId = pick<EyesId>(isEyes, (b) => b.face?.eyes) ?? (!now.length && isEyes(last?.face?.eyes) ? last.face.eyes : base.eyes);
  for (const a of tr.added) {
    const say = a.speech && t >= a.t0 && t <= a.t1 ? mouthAt(a.speech.plan, t - a.speech.from) : null;
    if (say && !(chosen && isWhole(chosen))) mouth = say.mouth;
  }
  if (tr.impacts.some((i) => t >= i.t && t < i.t + 0.16)) return { eyes: "squint", mouth: chosen ?? "teeth" };
  // A blink every few seconds, never in step with another character's.
  const seed = [...id].reduce((n, x) => (n * 31 + x.charCodeAt(0)) % 997, 7) / 997;
  const every = 3.1 + seed * 1.7;
  const x = (((t + seed * every) % every) + every) % every;
  if (x < 0.13 && (eyes === "open" || eyes === "worried" || eyes === "suspicious" || eyes === "bored")) eyes = "closed";
  return { eyes, mouth };
}

/** Where a beat's free arcs are measured from: the point the character stood on, the way it faced, its height. */
export function originOf(c: Compiled, b: Beat): { root: Vec3; yaw: number; height: number } | null {
  const tr = c.tracks.get(b.el);
  if (!tr || tr.kind !== "character") return null;
  const { root, yaw } = rawAt(tr.segs, b.start - 1e-4).raw;
  return { root, yaw, height: tr.el.height };
}

/** The beat with its motion drawn free: nothing that shaped the old move is laid on top any more. */
export function setFree(b: Beat, free: FreeMotion): void {
  // Over key poses it only takes the balls that were drawn.
  if (b.poses) return void (b.free = free);
  Object.assign(b, { free, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, spacing: "constant", secondary: { ...b.secondary, amount: 0 }, settle: { ...b.settle, pose: undefined }, edits: undefined, keys: undefined });
}

/** Turn a beat into free motion that looks the same, so any ball can then be pulled anywhere at any time. */
export function freeFrom(c: Compiled, b: Beat): FreeMotion | null {
  const tr = c.tracks.get(b.el);
  if (!tr || tr.kind !== "character") return null;
  const { root, yaw } = rawAt(tr.segs, b.start - 1e-4).raw;
  const H = tr.el.height;
  const dur = phases(b).dur;
  const m = moveOf(b.move);
  const marks = m.gait || !c.keys.get(b.id)?.length ? [] : c.keys.get(b.id)!.map((k) => k.t);
  const n = Math.max(3, Math.min(60, Math.round(dur / 0.14)));
  const ts = marks.length ? [...new Set([...marks, ...marks.map((t, i) => (t + (marks[i - 1] ?? 0)) / 2)])].filter((t) => t > 0.02).sort((a, d) => a - d) : Array.from({ length: n }, (_, i) => ((i + 1) / n) * dur);
  const balls: Ball[] = m.region === "arms" ? ["handL", "handR"] : m.region === "head" ? ["head"] : m.region === "voice" ? ["chest", "head", "handL", "handR"] : [...BALLS];
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return {
    balls: Object.fromEntries(balls.map((x) => [x, ts.map((t) => ({ t: r3(t / dur), p: rotY(sub(ballAt(c, b.el, x, b.start + t), root), -yaw).map((v) => r3(v / H)) as Vec3 }))])),
    look: ts.map((t) => {
      const s = bodyAt(c, b.el, b.start + t)!;
      return { t: r3(t / dur), yaw: Math.round(s.headYaw - s.yaw), pitch: Math.round(s.headPitch) };
    }),
  };
}

/** The balls of a character at a moment, as a pose of this beat would write them: no lag, body heights, the beat's own axes. */
export function snapshot(c: Compiled, b: Beat, t: number): Pick<BodyKey, "balls" | "turn" | "twist" | "look" | "shoulders" | "bends" | "stretch" | "turns"> | null {
  const tr = c.tracks.get(b.el);
  const o = originOf(c, b);
  if (!tr || tr.kind !== "character" || !o) return null;
  const at = b.start + t;
  const { raw } = rawAt(tr.segs, at);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const rig = raw.rig ?? NO_RIG;
  const bends = Object.fromEntries(JOINTS.filter((j) => rig.bends[j].k > 0.5).map((j) => [j, rig.bends[j].v.map(r3)]));
  return {
    balls: Object.fromEntries(BALLS.map((x) => [x, rotY(sub(ballRaw(tr, x, at), o.root), -o.yaw).map((v) => r3(v / o.height))])) as Record<Ball, Vec3>,
    turn: Math.round(raw.yaw - o.yaw),
    twist: Math.round(raw.twist),
    look: [Math.round(raw.look[0]), Math.round(raw.look[1])],
    shoulders: { L: rig.L.map(r3) as Shoulder, R: rig.R.map(r3) as Shoulder },
    stretch: 0,
    ...(Object.keys(bends).length ? { bends } : {}),
    turns: rig.turns,
  };
}
