// Working on a beat's key poses: making them out of any other motion, adding one, moving them in time, and the
// three layers of the pose tool (body, then hands and feet, then elbows and knees).
import type { Vec3 } from "@/lib/types";
import { uid } from "@/lib/utils";
import { bodyAt, dist, limbs, originOf, phases, rotY, snapshot, spacingAt, type BodyState, type Compiled } from "./engine";
import { moveOf } from "./moves";
import { BALLS, SPACINGS, type Ball, type Beat, type BodyKey, type Joint, type Spacing } from "./types";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const POSE_LAYERS = ["body", "ends", "bends"] as const;
export type PoseLayer = (typeof POSE_LAYERS)[number];
export const POSE_LAYER_LABEL: Record<PoseLayer, string> = { body: "Body", ends: "Hands and feet", bends: "Elbows and knees" };
export type Handle = Ball | Joint | "shoulderL" | "shoulderR";
export const LAYER_HANDLES: Record<PoseLayer, Handle[]> = {
  body: ["hips", "chest", "head", "shoulderL", "shoulderR"],
  ends: ["handL", "handR", "footL", "footR"],
  bends: ["elbowL", "elbowR", "kneeL", "kneeR"],
};

/** Steps along a path are placed by the walk itself and cannot become a few poses. */
export const canPose = (b: Beat) => !!b.poses || (!moveOf(b.move).gait && (["body", "voice"].includes(moveOf(b.move).region) || !!b.free));

/** How far apart two whole poses are, in body heights; the trunk counts most. */
const apart = (a: Record<Ball, Vec3>, b: Record<Ball, Vec3>) => BALLS.reduce((s, x) => s + dist(a[x], b[x]) * (x === "hips" ? 1.6 : x.startsWith("foot") ? 0.7 : 1), 0) / 7;
/** The trunk's own way from one pose to the next, 0…1. */
const share = (a: Record<Ball, Vec3>, z: Record<Ball, Vec3>, p: Record<Ball, Vec3>) => {
  let up = 0;
  let down = 0;
  for (const x of ["hips", "chest", "head"] as const) {
    const d = sub(z[x], a[x]);
    const v = sub(p[x], a[x]);
    up += v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
    down += d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  }
  return down < 1e-6 ? null : up / down;
};

const NAMES: Record<string, string[]> = { antic: ["Wind-up", "Gathers"], action: ["Action", "Through", "Extreme"], settle: ["Contact", "Settles", "Rest"] };

/** Any motion told again in a few whole poses: the ones it cannot do without, each with the easing that fits. */
export function posesFrom(c: Compiled, b: Beat, most = 6): BodyKey[] | null {
  const p = phases(b);
  const n = clamp(Math.round(p.dur * 24), 8, 240);
  const frames = Array.from({ length: n + 1 }, (_, i) => snapshot(c, b, (i / n) * p.dur));
  if (frames.some((f) => !f)) return null;
  const at = frames.map((f) => f!.balls);
  /** Best easing over a stretch of frames, and the worst miss it leaves. */
  const fit = (a: number, z: number) => {
    let best: { ease: Spacing; miss: number; where: number } = { ease: "ease-in-out", miss: Infinity, where: a };
    for (const ease of SPACINGS) {
      let miss = 0;
      let where = a;
      for (let i = a + 1; i < z; i++) {
        const s = spacingAt(ease, (i - a) / (z - a));
        const guess = Object.fromEntries(BALLS.map((x) => [x, at[a][x].map((v, k) => v + (at[z][x][k] - v) * s)])) as Record<Ball, Vec3>;
        const m = apart(at[i], guess);
        if (m > miss) [miss, where] = [m, i];
      }
      if (miss < best.miss - 0.002) best = { ease, miss, where };
    }
    return best;
  };
  const cuts = [0, n];
  while (cuts.length - 1 < most) {
    const worst = cuts.slice(1).map((z, i) => ({ ...fit(cuts[i], z), a: cuts[i], z })).sort((x, y) => y.miss - x.miss)[0];
    if (worst.miss < 0.018 || worst.z - worst.a < 4) break;
    cuts.push(clamp(worst.where, worst.a + 2, worst.z - 2));
    cuts.sort((x, y) => x - y);
  }
  const used: Record<string, number> = {};
  return cuts.slice(1).map((z, i): BodyKey => {
    const a = cuts[i];
    const t = (z / n) * p.dur;
    const phase = t < p.antic + 0.02 ? "antic" : t <= p.antic + p.action + 0.02 ? "action" : "settle";
    const nth = (used[phase] = (used[phase] ?? -1) + 1);
    const f = frames[z]!;
    const next = at[cuts[i + 2] ?? z];
    return { id: uid("k"), name: NAMES[phase][nth] ?? `${NAMES[phase].at(-1)} ${nth + 1}`, t: r3(z / n), ease: easeOf(at, a, z) ?? fit(a, z).ease, hold: 0, ...f, contacts: (["footL", "footR"] as const).filter((x) => f.balls[x][1] < 0.06 && (dist(f.balls[x], at[a][x]) < 0.03 || dist(f.balls[x], next[x]) < 0.03)) };
  });
}
/** The easing the trunk really had over a stretch, or null when it hardly moved. */
function easeOf(at: Record<Ball, Vec3>[], a: number, z: number): Spacing | null {
  if (z - a < 4 || apart(at[a], at[z]) < 0.03) return null;
  const quarter = (u: number) => share(at[a], at[z], at[Math.round(a + (z - a) * u)]) ?? u;
  const [q1, q2, q3] = [quarter(0.25), quarter(0.5), quarter(0.75)];
  return SPACINGS.map((e) => ({ e, miss: Math.abs(spacingAt(e, 0.25) - q1) + Math.abs(spacingAt(e, 0.5) - q2) + Math.abs(spacingAt(e, 0.75) - q3) })).sort((x, y) => x.miss - y.miss)[0].e;
}

/** Put a beat on key poses. The old move, arcs and hand edits go: the poses hold it all. */
export function setPoses(b: Beat, poses: BodyKey[]): void {
  Object.assign(b, { poses, drawnFor: b.intent, physics: b.physics ?? 0, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, turn: undefined, settle: { ...b.settle, pose: undefined }, free: undefined, edits: undefined, keys: undefined, arc: b.arc ?? 0.5, secondary: { ...b.secondary, amount: b.secondary.amount || 0.5 } });
}

/** A new pose at this moment, drawn from the motion as it is there. */
export function addPose(c: Compiled, b: Beat, t: number): BodyKey[] | null {
  const f = snapshot(c, b, t);
  if (!f || !b.poses) return null;
  const u = clamp(r3(t / phases(b).dur), 0.01, 1);
  if (b.poses.some((k) => Math.abs(k.t - u) * phases(b).dur < 0.05)) return null;
  const next = b.poses.find((k) => k.t > u);
  const last = b.poses.filter((k) => k.t < u).at(-1);
  const contacts = BALLS.filter((x) => next?.contacts?.includes(x) && last?.contacts?.includes(x));
  return [...b.poses, { id: uid("k"), name: "New pose", t: u, ease: next?.ease ?? "ease-in-out", hold: 0, ...f, contacts }].sort((x, y) => x.t - y.t);
}

/** Give the wind-up and the settle other lengths; the poses inside each part move with it. */
export function rephase(b: Beat, antic: number, settle: number): void {
  const p = phases(b);
  const to = phases({ dur: b.dur, antic: { ...b.antic, secs: antic }, settle: { ...b.settle, secs: settle } });
  const map = (t: number) => {
    if (t <= p.antic) return p.antic ? (t / p.antic) * to.antic : t;
    if (t <= p.antic + p.action) return to.antic + ((t - p.antic) / p.action) * to.action;
    return to.antic + to.action + (p.settle ? ((t - p.antic - p.action) / p.settle) * to.settle : 0);
  };
  for (const k of b.poses ?? []) k.t = clamp(map(k.t * p.dur) / p.dur, 0, 1);
  b.antic.secs = antic;
  b.settle.secs = settle;
}

const HANGS: Record<Ball, Ball[]> = { hips: ["chest", "head", "handL", "handR"], chest: ["head", "handL", "handR"], head: [], handL: [], handR: [], footL: [], footR: [] };

/** Pull one handle of a pose. `d` is in body heights, the beat's own axes. What hangs on the part goes along; what is in contact stays. */
export function pullHandle(key: BodyKey, h: Handle, d: Vec3, body?: BodyState): BodyKey {
  const k = structuredClone(key);
  if (h === "shoulderL" || h === "shoulderR") {
    const side = h.endsWith("L") ? "L" : "R";
    const v = rotY(d, -((k.turn ?? 0) + (k.twist ?? 0)));
    const s = key.shoulders ?? { L: [0, 0], R: [0, 0] };
    k.shoulders = { ...s, [side]: [r3(clamp(s[side][0] + v[1], -0.05, 0.09)), r3(clamp(s[side][1] + v[2], -0.07, 0.09))] };
    return k;
  }
  if (h.startsWith("elbow") || h.startsWith("knee")) {
    if (!body) return k;
    const arm = h.startsWith("elbow");
    const side = h.endsWith("L") ? "L" : "R";
    const l = limbs(body);
    const [a, z] = [l[`${arm ? "shoulder" : "hip"}${side}`], body.balls[`${arm ? "hand" : "foot"}${side}`].p];
    // World yaw of the axes the bend is written in, and of the beat's own axes.
    const own = arm ? body.chestYaw : body.yaw;
    const beatYaw = body.yaw - (key.turn ?? 0);
    const to = add(l[h as Joint], rotY(d, beatYaw), body.height);
    const line = sub(z, a);
    const L2 = line[0] ** 2 + line[1] ** 2 + line[2] ** 2 || 1;
    const v = sub(to, a);
    const off = sub(v, line.map((n) => (n * (v[0] * line[0] + v[1] * line[1] + v[2] * line[2])) / L2) as Vec3);
    const len = Math.hypot(...off);
    if (len < 0.01 * body.height) return k;
    k.bends = { ...k.bends, [h]: rotY(off.map((n) => n / len) as Vec3, -own).map(r3) as Vec3 };
    return k;
  }
  const b = h as Ball;
  for (const x of [b, ...HANGS[b].filter((y) => !k.contacts?.includes(y))]) {
    const p = add(k.balls[x], d);
    k.balls[x] = [r3(p[0]), r3(Math.max(x.startsWith("foot") ? 0.03 : 0.03, p[1])), r3(p[2])];
  }
  // A neck and a back only stretch so far, and an arm ends at the hand.
  const tie = (x: Ball, on: Ball, low: number, high: number) => {
    const v = sub(k.balls[x], k.balls[on]);
    const l = Math.hypot(...v) || 1;
    const to = clamp(l, low, high);
    if (to !== l) k.balls[x] = add(k.balls[on], v, to / l).map(r3) as Vec3;
  };
  if (b === "chest" || b === "hips") tie("chest", "hips", 0.12, 0.3);
  if (b === "head" || b === "chest") tie("head", "chest", 0.12, 0.28);
  if (b === "handL" || b === "handR") tie(b, "chest", 0, 0.58);
  return k;
}

/** Left and right exchanged, about the line the character faces in this pose. */
export function mirrorPose(k: BodyKey): BodyKey {
  const other = (x: string) => (x.endsWith("L") ? `${x.slice(0, -1)}R` : x.endsWith("R") ? `${x.slice(0, -1)}L` : x);
  const swap = <T,>(o: Record<string, T>, f: (v: T) => T) => Object.fromEntries(Object.entries(o).map(([x, v]) => [other(x), f(v)]));
  const mid = k.balls.hips;
  const yaw = k.turn ?? 0;
  const flip = (v: Vec3): Vec3 => {
    const q = rotY(sub(v, mid), -yaw);
    return add(mid, rotY([-q[0], q[1], q[2]], yaw)).map(r3) as Vec3;
  };
  return {
    ...k,
    balls: swap(k.balls, flip) as Record<Ball, Vec3>,
    contacts: k.contacts?.map((x) => other(x) as Ball),
    shoulders: k.shoulders && { L: k.shoulders.R, R: k.shoulders.L },
    twist: -(k.twist ?? 0),
    look: k.look && [-k.look[0], k.look[1]],
    bends: k.bends && swap(k.bends as Record<string, Vec3>, (v) => [-v[0], v[1], v[2]]),
    turns: k.turns && swap(k.turns as Record<string, Vec3>, (v) => [-v[0], v[1], -v[2]]),
  };
}

/** World metres to the beat's own axes, as a change of place. */
export function toBeat(c: Compiled, b: Beat, d: Vec3): Vec3 {
  const o = originOf(c, b);
  return o ? (rotY(d, -o.yaw).map((v) => v / o.height) as Vec3) : d;
}

/** Cut a beat of key poses in two at `t` seconds. The second half is written from where the body stands at the cut. */
export function splitPoses(c: Compiled, b: Beat, t: number): [BodyKey[], BodyKey[]] | null {
  const f = snapshot(c, b, t);
  const o = originOf(c, b);
  const s = bodyAt(c, b.el, b.start + t, true);
  if (!f || !o || !s || !b.poses) return null;
  const dur = phases(b).dur;
  const move = (v: Vec3): Vec3 => rotY(sub(add(o.root, rotY(v, o.yaw), o.height), s.root), -s.yaw).map((n) => r3(n / o.height)) as Vec3;
  const before = b.poses.filter((k) => k.t * dur < t - 0.04);
  const rest = b.poses.filter((k) => k.t * dur > t + 0.04);
  const last = b.poses.filter((k) => k.t * dur <= t + 0.04).at(-1);
  const cut: BodyKey = { id: uid("k"), name: "Cut", t: 1, ease: rest[0]?.ease ?? "ease-in-out", hold: 0, ...f, contacts: BALLS.filter((x) => last?.contacts?.includes(x) && rest[0]?.contacts?.includes(x)) };
  return [
    [...before.map((k) => ({ ...k, t: (k.t * dur) / t })), cut],
    rest.map((k) => ({ ...k, id: uid("k"), t: (k.t * dur - t) / (dur - t), turn: Math.round((k.turn ?? 0) - (s.yaw - o.yaw)), balls: Object.fromEntries(BALLS.map((x) => [x, move(k.balls[x])])) as Record<Ball, Vec3> })),
  ];
}
