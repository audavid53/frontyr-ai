// The physics behind a beat: hands its wind-up, action and end to the Momentum solver and reads the motion back in
// the beat's own axes. A wind-up stores energy in springs, the energy decides how fast and how far the body goes,
// and the head, hands and landing follow as weights on springs.
import type { Vec3 } from "@/lib/types";
import { Momentum, type Joint, type Limb, type MMove, type MPose, type MSample, type Performance, type V3 } from "@/lib/momentum";
import { RIG_BALLS, type Ball, type Beat, type RigBall, type RigMove, type RigPose, type RigStage, type StyleId } from "./types";

const RAD = Math.PI / 180;
/** The rig's body is 1.78 m tall. Everyone is solved at that size, then scaled: small bodies move quicker, giants slower. */
const TALL = 1.78;
/** The rig measures a foot from its ankle, the editor from its middle. */
const LIFT = 0.0216;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
const plus = (a: V3, b: V3, k = 1): V3 => v3(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
const less = (a: V3, b: V3): V3 => plus(a, b, -1);
const size = (a: V3) => Math.hypot(a.x, a.y, a.z);
const flat = (a: V3) => v3(a.x, 0, a.z);

const NAME: Record<RigBall, Joint> = { hips: "hips", head: "head", handL: "hL", handR: "hR", footL: "fL", footR: "fR" };
export const toRig = (p: Vec3): V3 => v3(p[2] * TALL, p[1] * TALL + LIFT, -p[0] * TALL);
export const fromRig = (p: V3): Vec3 => [-p.z / TALL, (p.y - LIFT) / TALL, p.x / TALL];
const wayToRig = (p: Vec3): V3 => v3(p[2] * TALL, p[1] * TALL, -p[0] * TALL);
export const wayFromRig = (p: V3): Vec3 => [-p.z / TALL, p.y / TALL, p.x / TALL];
const poseToRig = (p: RigPose): MPose => ({ yaw: -p.turn * RAD, ...(Object.fromEntries(RIG_BALLS.map((b) => [NAME[b], toRig(p[b])])) as Record<Joint, V3>) });

/** A block or a ball the beat touches or lands on, in the beat's axes and body heights. */
export interface RigThing {
  /** Its middle. */
  p: Vec3;
  size: Vec3;
  round: boolean;
  /** In a hand when the beat begins. */
  held?: "handL" | "handR";
}
export interface RigSetting {
  style: StyleId;
  /** What a feeling adds to the body, body heights (engine.ts, FEEL). */
  feel?: Partial<Record<RigBall, Vec3>>;
  /** How a feeling changes the pace of the wind-up. */
  tempo?: number;
  /** How late the loose parts arrive: 0 together, 1 as usual, 2 floppy. */
  loose?: number;
  touch?: RigThing;
  /** What it lands on. */
  under?: RigThing;
  /** Energy carried over from the landing before, in joules. */
  boost?: number;
}
export interface Solved {
  /** Seconds the parts take by themselves. */
  secs: { antic: number; action: number; settle: number };
  /** Everything at a moment of the natural time. */
  at: (t: number) => RigFrame;
  /** Where the touched object is, while the solver has it. */
  thing?: (t: number) => Vec3;
  /** When a hand takes hold of the object, or lets it go. */
  grab?: number;
  release?: number;
  hits: { t: number; strength: number }[];
  /** Joules at the end of the settle's start: what the next beat may use. */
  impact: number;
  /** The highest or strongest moment. */
  peak: number;
  facts: { energy: number; air: number; rise: number; short: number; speed?: number; what?: "throw" | "hit" | "push"; miss?: boolean; moved?: number; frames: number };
}
export interface RigFrame {
  balls: Record<Ball, Vec3>;
  turn: number;
  /** The whole body turned over, about an axis in the beat's axes, in radians. */
  over: { ax: Vec3; a: number } | null;
  /** Share of the energy that is stored, moving and lifted. */
  energy: { spring: number; motion: number; height: number };
}

const POWER = { leg: 17500, torso: 9000, neck: 2600, arm: 900 };
const TASTE: Record<StyleId, { snap: number; power: number; damp: number; hold: number }> = {
  feature: { snap: 0, power: 1, damp: 0.42, hold: 1 },
  snappy: { snap: 0.3, power: 1.12, damp: 0.36, hold: 2 },
  anime: { snap: 0.35, power: 1.12, damp: 0.5, hold: 3 },
  natural: { snap: -0.05, power: 1, damp: 0.62, hold: 0 },
};

/** Hands and feet on the object, and the body near enough to reach it. */
function reachFor(S: MMove, r: RigMove, thing: RigThing): void {
  const t = r.touch!;
  const X = S.X!;
  const c = toRig(thing.p);
  const half = thing.size.map((v) => (v * TALL) / 2);
  const shift = (P: MPose, d: V3) => (Object.values(NAME) as Joint[]).forEach((k) => (P[k] = plus(P[k], d)));
  const limb = (t.limb === "both" ? "hR" : NAME[t.limb]) as Limb;
  if (t.kind === "throw") return;
  if (t.kind === "push") {
    const d = less(c, S.B.hips);
    const side = Math.abs(d.x) / half[2] > Math.abs(d.z) / half[0];
    const n = side ? v3(Math.sign(d.x) || 1) : v3(0, 0, Math.sign(d.z) || 1);
    const deep = side ? half[2] : half[0];
    const away = (side ? Math.abs(d.x) : Math.abs(d.z)) - deep;
    const across = side ? v3(0, 0, d.z) : v3(d.x);
    const move = plus(plus(v3(), n, clamp(away - 0.74, -1.2, 1.2)), across, Math.min(1, 1.2 / Math.max(0.01, size(across))));
    for (const P of [S.B, X, S.C]) shift(P, move);
    const y = Math.min(2 * half[1] - 0.08, 1.05);
    const far = Math.max(0.05, (X.hips.x - S.B.hips.x) * n.x + (X.hips.z - S.B.hips.z) * n.z);
    const face = plus(v3(c.x, y, c.z), n, -deep - 0.09);
    // Shoulders are to the right of the way it pushes.
    const right = v3(-n.z, 0, n.x);
    for (const [k, z] of [["hL", -0.19], ["hR", 0.19]] as const) {
      if (t.limb !== "both" && k !== limb) continue;
      const p = plus(face, right, z);
      S.B[k] = p;
      X[k] = plus(p, n, far);
    }
    return;
  }
  const foot = limb[0] === "f";
  const way = flat(less(c, X.hips));
  const n = size(way) > 0.01 ? v3(way.x / size(way), 0, way.z / size(way)) : v3(1);
  let aim: V3;
  if (t.kind === "hit" && thing.round) aim = plus(plus(c, n, 0.2), v3(0, foot && c.y < 0.5 ? 0.24 : 0));
  else if (t.kind === "hit") {
    const y = clamp(X[limb].y, 0.12, 2 * half[1] - 0.06);
    aim = plus(v3(clamp(X.hips.x, c.x - half[2], c.x + half[2]), y, clamp(X.hips.z, c.z - half[0], c.z + half[0])), n, 0.05);
  } else aim = t.kind === "pick" ? plus(c, v3(0, half[1])) : X[limb];
  // The body goes where the limb needs it: a step, never a slide across the room.
  const need = flat(less(aim, X[limb]));
  const go = plus(v3(), need, Math.min(1, 1.1 / Math.max(0.01, size(need))));
  if (t.kind !== "catch") {
    shift(X, go);
    shift(S.C, plus(v3(), go, 0.75));
    const from = X.hips;
    const d = less(aim, from);
    X[limb] = plus(from, d, Math.min(1, (foot ? 0.98 : 1.25) / Math.max(0.01, size(d))));
  }
}

/** The beat as the solver takes it. */
export function moveFor(r: RigMove, b: Pick<Beat, "weight">, start: Record<RigBall, Vec3>, set: RigSetting): MMove {
  const taste = TASTE[set.style];
  const mass = 0.6 + 0.8 * b.weight;
  const power = clamp(r.power, 0.3, 3) * taste.power;
  const put = (p: RigPose): RigPose => {
    const f = set.feel;
    if (!f) return p;
    const s = Math.sin(p.turn * RAD);
    const c = Math.cos(p.turn * RAD);
    return { ...p, ...Object.fromEntries((Object.entries(f) as [RigBall, Vec3][]).map(([k, v]) => [k, [p[k][0] + v[0] * c + v[2] * s, p[k][1] + v[1], p[k][2] - v[0] * s + v[2] * c]])) };
  };
  const A = poseToRig({ ...start, turn: 0 });
  // The solver counts energy against standing up: a body that begins low has none to give.
  const C = poseToRig(put(r.end));
  const S: MMove = {
    rig: "body",
    m: { hips: 25 * mass, chest: 20 * mass, head: 5 * mass, hand: 3.5 * mass, foot: 6 * mass },
    k: { leg: POWER.leg * power, torso: POWER.torso * power, neck: POWER.neck, arm: POWER.arm },
    carry: 0, damp: taste.damp, loft: 1, lag: set.loose ?? 1, slow: set.tempo ?? 1, soft: 1, refMass: 69, grounded: !r.air,
    box: { on: false, x: 0, z: 0, w: 1, d: 1, h: 0.4, m: 40 },
    A, B: { ...poseToRig(put(r.windup)), step: true, turned: true }, X: r.air ? null : poseToRig(r.action ?? r.end), C,
    R: null,
    fav: clamp(r.snap + taste.snap, -1, 1), holdA: r.holds?.start ?? 0, holdB: r.holds?.windup ?? taste.hold, holdP: r.holds?.action ?? 0,
    time: {}, flow: 0.6, blend: 7, speed: -1, landOn: "auto", rise: (r.rise ?? 0) * TALL, limp: 0.6, flip: r.flip ?? "", fall: !!r.fall, throwIt: false, late: 0, start: "floor", ball0: v3(50),
    touch: { kind: "none", limb: "hR", obj: "ball", speed: 8 },
  };
  if (r.air && r.top) {
    const chest = Momentum.spine(r.top.head ? wayToRig(r.top.head) : v3(0.05, 0.8));
    S.R = {};
    for (const k of ["head", "footL", "footR"] as const) if (r.top[k]) S.R[NAME[k] as "head"] = wayToRig(r.top[k]!);
    for (const k of ["handL", "handR"] as const) if (r.top[k]) S.R[NAME[k] as "hL"] = Momentum.toSwing(less(wayToRig(r.top[k]!), chest));
  }
  const box = (t: RigThing, m: number) => {
    const c = toRig(t.p);
    S.box = { on: true, x: c.x, z: c.z, w: t.size[2] * TALL, d: t.size[0] * TALL, h: t.size[1] * TALL, m };
  };
  if (set.under) box(set.under, 900);
  const t = r.touch;
  if (t && set.touch && !r.air) {
    const thing = set.touch;
    if (t.kind !== "throw" || thing.held) reachFor(S, r, thing);
    const limb = (t.limb === "both" ? "hR" : NAME[t.limb]) as Limb;
    const litres = thing.size[0] * thing.size[1] * thing.size[2] * TALL ** 3 * 1000;
    if (t.kind === "push" || (t.kind === "hit" && !thing.round)) {
      box(thing, clamp(litres * 0.1, 4, 220));
      S.touch = { kind: t.kind as "push", limb: t.kind === "push" ? t.limb === "both" ? "both" : limb : limb, obj: "box", speed: 8 };
    } else {
      S.carry = clamp(litres * 0.035, 0.12, 1.4);
      if (t.kind === "throw") {
        S.start = thing.held ? (NAME[thing.held] as "hL") : "floor";
        S.throwIt = !!thing.held;
      } else if (t.kind === "hit") {
        const c = toRig(thing.p);
        S.ball0 = v3(c.x, Math.max(0, c.y - Momentum.ballR(S)), c.z);
        S.touch = { kind: "hit", limb, obj: "ball", speed: 8 };
      } else if (t.kind === "catch") S.touch = { kind: "catch", limb, obj: "ball", speed: 7 };
    }
  }
  // Energy left over from the last landing goes into the legs.
  if (set.boost) {
    const legs = (["fL", "fR"] as const).reduce((e, f) => e + 0.25 * S.k.leg * Math.max(0, 0.815 - size(less(S.B.hips, S.B[f]))) ** 2, 0);
    S.k.leg *= clamp((legs + set.boost) / Math.max(30, legs), 1, 1.35);
  }
  return S;
}

const memo = new Map<string, Performance>();
function run(S: MMove): Performance {
  const key = JSON.stringify(S);
  let hit = memo.get(key);
  if (!hit) {
    hit = Momentum.perform([S]);
    if (memo.size > 400) memo.delete(memo.keys().next().value!);
    memo.set(key, hit);
  }
  return hit;
}

const ALL: [Ball, Joint | "chest"][] = [["hips", "hips"], ["chest", "chest"], ["head", "head"], ["handL", "hL"], ["handR", "hR"], ["footL", "fL"], ["footR", "fR"]];

/** One beat solved. `height` in metres sets the clock: gravity is the same for everyone. */
export function solveRig(r: RigMove, b: Pick<Beat, "weight">, start: Record<RigBall, Vec3>, height: number, set: RigSetting): Solved {
  // The solver knows no floor below zero. Coming down from a height, everything is solved that much higher.
  const drop = Math.max(0, 0.03 - Math.min(r.end.footL[1], r.end.footR[1]));
  if (r.air && drop > 0.02) return lowered(solveRig({ ...r, windup: carry(r.windup, 0, [0, drop, 0]), end: carry(r.end, 0, [0, drop, 0]) }, b, Object.fromEntries(RIG_BALLS.map((x) => [x, [start[x][0], start[x][1] + drop, start[x][2]]])) as Record<RigBall, Vec3>, height, set), drop);
  const S = moveFor(r, b, start, set);
  const seq = run(S);
  const part = seq.parts[0];
  const pace = Math.sqrt(height / TALL);
  // The rig stands still for a moment first. A beat has no use for that unless it was asked for.
  const from = part.segs[0].l - (S.holdA / 24);
  const T = part.times;
  const nat = (t: number) => (t - from) * pace;
  const fly = part.sol.fly;
  const settled = r.fall ? seq.end - 0.2 : T.settle;
  const secs = { antic: Math.max(0.05, nat(T.push)), action: Math.max(0.05, (T.land - T.push) * pace), settle: Math.max(0.1, (settled - T.land) * pace) };
  const info = part.sol.info;
  const ev = part.events;
  const total = Math.max(1, ...seq.samples.map((o) => o.E.spring + o.E.motion + o.E.height));
  const sample = (t: number): MSample => Momentum.sampleAt(seq, clamp(t / pace + from, 0, seq.end));
  const at = (t: number): RigFrame => {
    const o = sample(t);
    const balls = Object.fromEntries(ALL.map(([b, k]) => [b, fromRig(o[k])])) as Record<Ball, Vec3>;
    // The rig's chest sits high, where the shoulders meet. The editor's is the middle of the ribs.
    const [h, c] = [balls.hips, balls.chest];
    balls.chest = h.map((v, i) => v + (c[i] - v) * 0.74) as Vec3;
    // Its arms are a little longer too. A hand past the reach of ours comes in, softly, along the same line.
    for (const x of ["handL", "handR"] as const) {
      const d = balls[x].map((v, i) => v - balls.chest[i]);
      const l = Math.hypot(...d);
      if (l > 0.4) balls[x] = balls.chest.map((v, i) => v + (d[i] / l) * (0.4 + 0.12 * (1 - Math.exp((0.4 - l) / 0.12)))) as Vec3;
    }
    let over: RigFrame["over"] = null;
    if (o.flip) over = { ax: wayFromRig(o.flip.ax).map((v) => v * TALL) as Vec3, a: o.flip.a };
    else if (o.loose) {
      // Fallen: the head and shoulders lie the way the spine lies.
      const s = less(o.head, o.hips);
      const n = size(s) || 1;
      const ax = v3(s.z / n, 0, -s.x / n);
      const l = size(ax);
      if (l > 0.02) over = { ax: wayFromRig(v3(ax.x / l, 0, ax.z / l)).map((v) => v * TALL) as Vec3, a: Math.acos(clamp(s.y / n, -1, 1)) * smooth(o.loose) };
    }
    return { balls, turn: -o.yaw / RAD, over, energy: { spring: o.E.spring / total, motion: o.E.motion / total, height: o.E.height / total } };
  };
  const speed = Math.sqrt(height / TALL);
  const facts: Solved["facts"] = { energy: info.E, air: fly ? info.air * pace : 0, rise: fly ? info.rise / TALL : 0, short: part.sol.short / TALL, frames: Math.round((T.top - T.push) * pace * 24) };
  const hits: Solved["hits"] = [];
  if (fly) hits.push({ t: nat(T.land), strength: clamp(Math.sqrt(info.impact) / 26, 0.25, 1.3) });
  const out: Solved = { secs, at, hits, impact: info.impact, peak: nat(T.top), facts };
  if (r.again && !r.air && !r.fall && !r.touch) return swung(out, Math.min(12, Math.round(r.again)));
  const t = r.touch;
  if (t && set.touch && !r.air) {
    const thing = set.touch;
    const box = t.kind === "push" || (t.kind === "hit" && !thing.round);
    if (box) {
      out.thing = (x) => {
        const o = sample(x).box;
        return thing.p.map((v, i) => v + wayFromRig(o)[i]) as Vec3;
      };
      Object.assign(facts, { what: t.kind as "push", speed: ev.hit && ev.hit.speed * speed, miss: t.kind === "hit" && !ev.hit, moved: ((ev.moved ?? 0) / TALL) * height });
      if (ev.hit) hits.push({ t: nat(ev.hit.t), strength: 0.35 });
    } else if (t.kind === "hit" || (t.kind === "throw" && thing.held)) {
      const small = Momentum.ballR(S);
      out.thing = (x) => {
        const p = sample(x).ball;
        return p ? fromRig(v3(p.x, p.y - small + (thing.size[1] * TALL) / 2, p.z)) : thing.p;
      };
      const e = ev.hit ?? ev.toss;
      if (e) {
        out.release = nat(e.t);
        if (ev.hit) hits.push({ t: nat(e.t), strength: 0.3 });
      }
      Object.assign(facts, { what: t.kind as "hit", speed: e && e.speed * speed, miss: !e });
    } else if (t.kind === "catch" || t.kind === "pick") out.grab = nat(t.kind === "catch" ? T.off + 0.02 : T.top);
  }
  if (r.fall) hits.push({ t: secs.antic + secs.action + 0.45 * pace, strength: 0.7 });
  return out;
}

/** Out and back again, as a mass on a spring swings: quickest in the middle, still at both ends. */
function swung(s: Solved, times: number): Solved {
  const [low, high] = [s.secs.antic, Math.max(s.peak, s.secs.antic + 0.02)];
  const half = Math.max(0.16, (high - low) * 1.5);
  const more = times * 2 * half;
  const at = (t: number) => {
    if (t <= high) return s.at(t);
    if (t >= high + more) return s.at(t - more);
    // Not all the way back: each swing loses a little.
    const u = (1 - Math.cos((Math.PI * (t - high)) / half)) / 2;
    return s.at(high - (high - low) * u * (1 - (0.25 * (t - high)) / more));
  };
  return { ...s, at, secs: { ...s.secs, action: s.secs.action + more } };
}

const lowered = (s: Solved, by: number): Solved => ({
  ...s,
  at: (t) => {
    const f = s.at(t);
    return { ...f, balls: Object.fromEntries(Object.entries(f.balls).map(([b, p]) => [b, [p[0], p[1] - by, p[2]]])) as Record<Ball, Vec3> };
  },
});

/** The start pose as the rig takes it, out of any seven balls. */
export const startOf = (balls: Record<Ball, Vec3>): Record<RigBall, Vec3> => Object.fromEntries(RIG_BALLS.map((b) => [b, balls[b]])) as Record<RigBall, Vec3>;

/** What the physics made of a beat, in a sentence for someone who has never read a graph. */
export function rigWords(f: Solved["facts"], r: RigMove, height: number): string {
  const cm = (v: number) => (v >= 1 ? `${v.toFixed(1)} m` : `${Math.round(v * 100)} cm`);
  if (r.fall) return "Lets go: from here weight, bones and the floor decide.";
  if (f.what === "push") return (f.moved ?? 0) < 0.03 ? "The push is not strong enough to move it." : `Pushes it ${cm(f.moved!)}.`;
  if (f.miss) return f.what === "throw" ? "Nothing in the hand to throw." : "Misses it. Move closer, or pull the hand or foot onto it.";
  if (f.speed) return `${f.what === "throw" ? "Throws at" : "Hits at"} ${Math.round(f.speed)} m/s, ${f.frames} frames after the wind-up.`;
  if (r.air) {
    if (!f.air) return "The wind-up is too shallow to leave the ground. Pull the hips lower.";
    const up = `Rises ${cm(f.rise * height)}, ${f.air.toFixed(2)} s in the air`;
    return f.short > 0.02 ? `${up}, and lands ${cm(f.short * height)} short. Sink deeper or add power.` : `${up}.`;
  }
  return `Wind-up to action in ${f.frames} frames.`;
}

/** Fold the body the way balance asks when the hips drop: hands swing back, and the head leans until the weight is over the feet. */
export function foldOver(p: RigPose, weight = 0.5): RigPose {
  const P = poseToRig(p);
  const S = moveFor({ windup: p, end: p, air: true, snap: 0, power: 1 }, { weight }, startOf({ ...p, chest: p.hips }), { style: "feature" });
  const low = Math.min(P.fL.y, P.fR.y);
  const feet = (["fL", "fR"] as const).filter((k) => P[k].y < low + 0.05);
  const mid = feet.reduce((a, k) => plus(a, P[k], 1 / feet.length), v3());
  const fold = clamp(1 - (P.hips.y - mid.y) / 0.76, 0, 0.6);
  const side = Momentum.unrot(less(mid, P.hips), P.yaw).z;
  const out: MPose = { ...P };
  const put = (lean: number) => {
    const head = v3(lean, 0.75 - 0.3 * fold, side * 0.6);
    const chest = Momentum.spine(head);
    const hand = (a: number, z: number) => plus(P.hips, Momentum.rot(plus(chest, v3(Math.sin(a) * 0.66, -Math.cos(a) * 0.66, z)), P.yaw));
    const s = -fold * 2.7;
    Object.assign(out, { head: plus(P.hips, Momentum.rot(head, P.yaw)), hL: hand(s - 0.3, -0.42), hR: hand(s + 0.1, 0.42) });
  };
  let [a, z] = [-0.1, 0.5];
  for (let i = 0; i < 12; i++) {
    const l = (a + z) / 2;
    put(l);
    if (Momentum.unrot(less(Momentum.com(S, out), mid), P.yaw).x < 0) a = l;
    else z = l;
  }
  return { ...p, head: fromRig(out.head), handL: fromRig(out.hL), handR: fromRig(out.hR) };
}

/** A pose carried along: turned about the start point, then moved. */
export function carry(p: RigPose, turn: number, move: Vec3 = [0, 0, 0]): RigPose {
  const [s, c] = [Math.sin(turn * RAD), Math.cos(turn * RAD)];
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { ...(Object.fromEntries(RIG_BALLS.map((b) => [b, [r(p[b][0] * c + p[b][2] * s + move[0]), r(p[b][1] + move[1]), r(-p[b][0] * s + p[b][2] * c + move[2])]])) as Record<RigBall, Vec3>), turn: r(p.turn + turn) };
}

/** The wind-up a first and a last pose ask for: the body goes the other way first, and sinks as far as the trip is long. */
export function windupFor(start: RigPose, end: RigPose, weight = 0.5, air = false): RigPose {
  const way = end.hips.map((v, i) => v - start.hips[i]) as Vec3;
  const far = Math.hypot(way[0], way[2]);
  const back = Math.min(0.13, far * 0.18);
  const k = far > 1e-4 ? back / far : 0;
  // Before going down it lifts a little; before anything else it gathers.
  const sink = air ? 0.14 + Math.min(0.09, far * 0.05 + Math.max(0, way[1]) * 0.1) : way[1] < -0.06 ? -0.025 : 0.035 + Math.min(0.1, far * 0.08 + Math.max(0, way[1]) * 0.25);
  const low = Math.min(start.footL[1], start.footR[1]);
  const hips: Vec3 = [start.hips[0] - way[0] * k, Math.max(low + 0.14, start.hips[1] - sink), start.hips[2] - way[2] * k];
  const moved = hips.map((v, i) => v - start.hips[i]) as Vec3;
  let out: RigPose = { ...start, hips, turn: start.turn - Math.max(-22, Math.min(22, (end.turn - start.turn) * 0.15)) };
  for (const b of ["head", "handL", "handR"] as const) {
    // Whatever travels furthest against the hips draws back the most.
    const own = end[b].map((v, i) => v - start[b][i] - way[i]) as Vec3;
    const l = Math.hypot(...own);
    const pull = l > 1e-4 ? Math.min(b === "head" ? 0.03 : 0.11, l * 0.25) / l : 0;
    out[b] = start[b].map((v, i) => v + moved[i] - own[i] * pull) as Vec3;
  }
  if (air) out = foldOver(out, weight);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { ...out, ...(Object.fromEntries(RIG_BALLS.map((b) => [b, out[b].map(r3)])) as Record<RigBall, Vec3>), turn: r3(out.turn), look: undefined };
}
/** The wind-up as it plays: drawn, or worked out from the poses around it. */
export const withWindup = (r: RigMove, here: Record<RigBall, Vec3>, weight: number): RigMove => (r.auto ? { ...r, windup: windupFor(r.start ?? { ...here, turn: 0 }, r.action ?? r.end, weight, r.air) } : r);

export const RIG_STAGE_LABEL: Record<"start" | RigStage, string> = { start: "Start", windup: "Wind-up", action: "Action", end: "End" };
