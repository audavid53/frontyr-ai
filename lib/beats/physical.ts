// Every beat of a character runs on the rig. This is where anything that is not one yet becomes one: a gesture, a
// seat taken, a walk, key poses drawn the old way. What comes out is only a first pose, a wind-up, a strongest
// moment and a last pose. Nothing between them is drawn; the solver works it out.
import type { Vec3 } from "@/lib/types";
import { carried, compile, originOf, phases, poseTimes, rotY, snapshot, type Compiled } from "./engine";
import { fitSecs, isAction, rigBeat, rigFrom } from "./actions";
import { isMove, moveOf } from "./moves";
import { isPose, poseOf, POSES, type PoseId } from "./poses";
import { windupFor } from "./rig";
import { RIG_BALLS, type AnimDoc, type Ball, type Beat, type BodyKey, type RigBall, type RigMove, type RigPose } from "./types";

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => [r3(a[0] + b[0] * k), r3(a[1] + b[1] * k), r3(a[2] + b[2] * k)];
const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
type Balls = Record<Ball, Vec3>;

const rigPose = (balls: Balls, turn = 0, look?: [number, number]): RigPose => ({
  ...(Object.fromEntries(RIG_BALLS.map((x) => [x, balls[x].map(r3)])) as Record<RigBall, Vec3>),
  turn,
  ...(look && (Math.abs(look[0]) > 1 || Math.abs(look[1]) > 1) ? { look } : {}),
});

/** The body as the beat finds it, in the beat's own axes. */
export function hereOf(c: Compiled, b: Beat): Balls {
  const s = snapshot(c, { ...b, rig: undefined, poses: undefined }, -1e-3);
  return (s?.balls ?? POSES.stand.balls) as Balls;
}

/** The upper body of a ready pose put on whatever the legs are doing: sitting, kneeling or standing. */
function wear(here: Balls, id: PoseId, k = 1): RigPose {
  const [p, s] = [poseOf(id), POSES.stand];
  const low = here.hips[1] < 0.4;
  const d = (b: Ball) => less(p.balls[b], s.balls[b]);
  const hips = plus(here.hips, d("hips"), low ? k * 0.25 : k);
  const by = less(hips, here.hips);
  const over = (b: "chest" | "head") => plus(plus(here[b], by), less(d(b), d("hips")), k);
  const chest = over("chest");
  const hand = (b: "handL" | "handR"): Vec3 => {
    const moves = Math.hypot(...less(less(p.balls[b], p.balls.chest), less(s.balls[b], s.balls.chest))) > 0.09;
    const rest = less(here[b], here.chest);
    if (!moves) return plus(chest, rest);
    const to = less(p.balls[b], p.balls.chest);
    return plus(chest, rest.map((v, i) => v + (to[i] - v) * k) as Vec3);
  };
  return rigPose({ hips, chest, head: over("head"), handL: hand("handL"), handR: hand("handR"), footL: here.footL, footR: here.footR }, Math.round(p.twist * 0.4 * k), [Math.round(p.look[0] * k), Math.round(p.look[1] * k)]);
}

type Gesture = { from: [PoseId, number]; to: [PoseId, number]; stays?: boolean; again?: number; snap?: number; power?: number };
/** What the arms, the head and a quiet body do, as a wind-up and a strongest moment. */
const GESTURES: Record<string, Gesture> = {
  wave: { from: ["wave-in", 1], to: ["wave-out", 1.05], again: 2, power: 0.8 },
  point: { from: ["hands-on-hips", 0.6], to: ["point", 1.06], snap: 0.35 },
  shrug: { from: ["droop", 0.35], to: ["shrug", 1.1], snap: 0.15 },
  toss: { from: ["low", 0.7], to: ["rise-tall", 1], stays: false },
  selfie: { from: ["present", 0.4], to: ["selfie", 1.04], stays: true },
  swing: { from: ["swing-back", 1], to: ["swing-out", 1.06], snap: 0.35 },
  look: { from: ["droop", 0.35], to: ["look-far", 1.05], snap: 0.2 },
  nod: { from: ["stretch", 0.18], to: ["droop", 0.8], again: 1, snap: 0.1 },
  listen: { from: ["stretch", 0.12], to: ["present", 0.38], power: 0.6 },
  talk: { from: ["stretch", 0.12], to: ["present", 0.14], power: 0.6 },
  idle: { from: ["droop", 0.12], to: ["stretch", 0.1], power: 0.5 },
  guard: { from: ["crouch", 0.7], to: ["guard-high", 1], again: 2, stays: true },
};

function gesture(b: Beat, here: Balls): RigMove | null {
  const g = GESTURES[b.move];
  if (!g) return null;
  const m = moveOf(b.move);
  const drawn = isPose(b.settle.pose) ? b.settle.pose : undefined;
  const rest = rigPose(here);
  const end = drawn ? (m.region === "body" ? rigPose(poseOf(drawn).balls, 0, poseOf(drawn).look) : wear(here, drawn)) : g.stays ? wear(here, b.move === "guard" ? "guard" : g.to[0]) : rest;
  const plain = (p: RigPose) => ({ ...p, look: p.look ?? ([0, 0] as [number, number]) });
  // Standing still in a pose is only getting into it.
  const action = b.move === "idle" && drawn ? undefined : plain(wear(here, ...g.to));
  return { air: false, windup: b.move === "idle" && drawn ? windupFor(rest, end, b.weight) : plain(wear(here, ...g.from)), ...(action ? { action } : {}), end: plain(end), snap: g.snap ?? 0, power: g.power ?? 0.8, ...(g.again ? { again: g.again } : {}) };
}

/** Give the poses the moments they are wanted at: time that is left over is held, never slowed down to fill. */
function timed(doc: AnimDoc, b: Beat, want?: { windup: number; hold: number; action: number; stay: number; rest: number }): Beat {
  const loose = { ...b, rig: { ...b.rig!, holds: { start: 0, windup: 0, action: 0 } } };
  const natural = (x: Beat) => compile({ ...doc, beats: [...doc.beats.filter((q) => q.id !== b.id), x] }).rigs.get(b.id)?.secs;
  const s = natural(loose);
  if (!s) return b;
  const H = doc.elements.find((e) => e.id === b.el)!.height;
  const pace = Math.sqrt(H / 1.78);
  const frames = (secs: number) => Math.max(0, Math.round((secs / pace) * 24));
  if (!want) {
    // As long as the beat was asked to be: the strongest moment is what is stayed in.
    const spare = Math.max(0, b.dur - (s.antic + s.action + s.settle));
    const again = b.rig!.again ?? 0;
    const holds = again ? {} : { windup: frames(Math.min(0.25, spare * 0.12)), action: frames(spare * 0.8) };
    const out = { ...b, rig: { ...b.rig!, holds } };
    const t = natural(out)!;
    // The words begin when they begin: the sound is laid to them.
    if (b.speech?.line.trim()) return out;
    // Too short for the springs: the beat gets the time they need.
    const k = Math.max(0.85, b.dur / (t.antic + t.action + t.settle));
    return { ...out, dur: r2(k * (t.antic + t.action + t.settle)), antic: { ...b.antic, secs: r2(t.antic * k) }, settle: { ...b.settle, secs: r2(t.settle * k) } };
  }
  const k1 = Math.max(0.4, Math.min(2.4, want.windup / s.antic));
  const k2 = Math.max(0.4, Math.min(2.4, want.action / s.action));
  const antic = Math.max(0.05, want.windup + want.hold);
  const action = Math.max(0.05, want.action + want.stay);
  const settle = Math.min(Math.max(0.2, want.rest), s.settle * 1.6);
  return { ...b, rig: { ...b.rig!, holds: { windup: frames(want.hold / k1), action: frames(want.stay / k2) } }, dur: r2(antic + action + settle), antic: { ...b.antic, secs: r2(antic) }, settle: { ...b.settle, secs: r2(settle) } };
}

/** Easing that was drawn, said as one number: does it burst out of the wind-up or linger in it. */
const snapOf = (k: BodyKey | undefined) => (!k ? 0 : k.ease === "ease-in" ? -0.3 : k.ease === "ease-out" ? 0.2 : k.ease === "snap-hold" ? 0.45 : 0);

/** Two or three drawn poses to a beat: they become its wind-up, its strongest moment and its end. */
function groups(n: number): number[] {
  if (n <= 3) return [n];
  const out: number[] = [];
  for (let left = n; left > 0; ) {
    const take = left === 4 || left === 2 ? 2 : Math.min(3, left);
    out.push(take);
    left -= take;
  }
  return out;
}

/** Key poses drawn the old way, handed to the physics. More than three become more than one beat. */
function fromPoses(doc: AnimDoc, b: Beat): Beat[] {
  const c = compile({ ...doc, beats: [...doc.beats.filter((x) => x.id !== b.id), b] });
  const times = poseTimes(b);
  let list = b.poses!.map((k, i) => ({ k, ...times[i], shot: snapshot(c, b, times[i].t)! }));
  // One line is said in one beat, so the poses that tell it have to be three.
  if (b.speech?.line.trim() && list.length > 3) {
    const mid = list.slice(1, -1).reduce((a, x) => (x.hold > a.hold ? x : a));
    list = [list[0], mid, list.at(-1)!];
  }
  const here = hereOf(c, b);
  const out: Beat[] = [];
  let from = 0;
  let base: { root: Vec3; yaw: number } | null = null;
  const o = originOf(c, b)!;
  let i = 0;
  const parts = groups(list.length);
  parts.forEach((n, g) => {
    const mine = list.slice(i, i + n);
    i += n;
    const next = list[i];
    const until = next ? mine.at(-1)!.t + mine.at(-1)!.hold : phases(b).dur;
    const id = g ? `${b.id}-${g + 1}` : b.id;
    const start = r3(b.start + from);
    const known = { ...doc, beats: [...doc.beats.filter((x) => x.id !== b.id), ...out] };
    // Later beats measure from where the one before them left the body.
    if (g) {
      const at = originOf(compile({ ...known, beats: [...known.beats, { ...b, id, start, poses: undefined, move: "idle" }] }), { ...b, id, start })!;
      base = { root: at.root, yaw: at.yaw };
    }
    const own = (x: (typeof mine)[number]): RigPose => {
      const p = rigPose(x.shot.balls, x.shot.turn ?? 0, x.shot.look ?? [0, 0]);
      const q = { ...p, look: x.shot.look ?? ([0, 0] as [number, number]) };
      if (!base) return q;
      const H = o.height;
      const move = (v: Vec3): Vec3 => rotY(less(plus(o.root, rotY(v, o.yaw), H), base!.root), -base!.yaw).map((v) => r3(v / H)) as Vec3;
      return { ...q, ...(Object.fromEntries(RIG_BALLS.map((k) => [k, move(p[k])])) as Record<RigBall, Vec3>), turn: r3((p.turn + o.yaw - base.yaw + 540) % 360 - 180) };
    };
    const end = own(mine.at(-1)!);
    const windup = n > 1 ? own(mine[0]) : windupFor(rigPose(g ? (Object.fromEntries(Object.entries(end).filter(([k]) => k !== "turn" && k !== "look")) as Balls) : here), end, b.weight);
    const action = n > 2 ? own(mine[1]) : undefined;
    const rig: RigMove = { air: false, windup, ...(action ? { action } : {}), end, snap: snapOf(mine[1]?.k), power: 1, ...(n === 1 ? { auto: true } : {}) };
    const strong = mine[Math.min(1, n - 1)];
    const t0 = (x: number) => x - from;
    const beat: Beat = {
      ...b, id, start, rig, ...(g ? { move: "idle" } : {}), poses: undefined, drawnFor: undefined, free: undefined, keys: undefined, edits: undefined, arc: undefined, physics: undefined, turn: undefined,
      // The feeling is in the drawings already.
      feeling: b.drawnFor === b.intent ? 0 : b.feeling, dur: until - from,
      path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 },
      settle: { ...b.settle, pose: undefined },
      ...(parts.length > 1 ? { label: g ? `${b.label}: ${strong.k.name.toLowerCase()}` : b.label, action: `${mine.map((x) => x.k.name).join(", then ")}.` } : {}),
    };
    const windT = n > 1 ? t0(mine[0].t) : t0(mine[0].t) * 0.35;
    const windHold = n > 1 ? mine[0].hold : 0;
    const actT = Math.max(0.08, t0(strong.t) - windT - windHold);
    // With two poses the second is both the strongest moment and the end: it is come to rest in.
    const stay = n > 2 ? strong.hold : 0;
    out.push(timed(known, beat, { windup: Math.max(0.06, windT), hold: windHold, action: actT, stay, rest: until - from - windT - windHold - actT - stay }));
    from = until;
  });
  return out;
}

/** A strong action, aimed and given its strength. The walk that may lead up to it runs on the rig too. */
function rigged(doc: AnimDoc, b: Beat): Beat[] {
  if (b.rig && (carried(b) || moveOf(b.move).region !== "body")) return [b];
  const out: Beat[] = [];
  for (const x of rigBeat(doc, b)) {
    const known = { ...doc, beats: [...doc.beats, ...out] };
    if (!x.rig) out.push(...physical(known, x));
    // Said while it is done: it lasts as long as the words.
    else out.push(x.speech?.line.trim() ? timed(known, x) : x);
  }
  return out;
}

/** One beat handed to the physics. A walk to get somewhere may come before it, and old key poses may become more than one beat. */
export function physical(doc: AnimDoc, b: Beat): Beat[] {
  const el = doc.elements.find((e) => e.id === b.el);
  if (!el || el.kind !== "character" || !isMove(b.move)) return [b];
  if (b.rig || (isAction(b.move) && !b.poses && !b.free && !b.keys?.length)) return rigged(doc, b);
  if (b.poses?.length) return fromPoses(doc, b);
  const others = doc.beats.filter((x) => x.id !== b.id);
  const m = moveOf(b.move);
  const c = compile({ ...doc, beats: [...others, b] });
  const clean: Beat = { ...b, free: undefined, keys: undefined, edits: undefined, arc: undefined };
  if (m.region !== "body" || GESTURES[b.move]) {
    if (!b.free && !b.keys?.length) {
      // Worn on top of a walk, a gesture is drawn as if standing.
      const busy = m.region !== "body" && others.some((x) => x.el === b.el && moveOf(x.move).region === "body" && x.move !== "idle" && x.start < b.start + b.dur - 0.05 && x.start + x.dur > b.start + 0.05);
      const rig = gesture(b, busy ? POSES.stand.balls : hereOf(c, b));
      if (rig) return [timed({ ...doc, beats: others }, { ...clean, rig, settle: { ...b.settle, pose: undefined } })];
    }
  }
  const goes = b.path.shape !== "none" && Math.hypot(...b.path.to) > 0.01 && !b.free;
  // What travels is drawn in place; the path carries it.
  const still = goes ? { ...b, move: b.move, path: { ...b.path, shape: "none" as const, to: [0, 0, 0] as Vec3 } } : b;
  const cs = goes ? compile({ ...doc, beats: [...others, still] }) : c;
  let rig: RigMove | null;
  if (m.gait && goes) {
    const here = hereOf(c, b);
    const way = (Math.atan2(b.path.to[0], b.path.to[2]) * 180) / Math.PI - originOf(c, b)!.yaw;
    const end = rigPose(poseOf(b.settle.pose ?? m.end).balls, 0, poseOf(b.settle.pose ?? m.end).look);
    const ahead = rotY([0, 0, 0.6], way);
    // It leans away from where it is going, and sinks more before a run.
    const windup = { ...windupFor(rigPose(here), { ...rigPose(here), hips: plus(here.hips, ahead), head: plus(here.head, ahead) }, b.weight), look: [Math.max(-70, Math.min(70, ((way + 540) % 360) - 180)) * 0.6, 0] as [number, number] };
    if (m.gait !== "walk") windup.hips = plus(windup.hips, [0, -0.06, 0]);
    rig = { air: false, windup, end, snap: 0.1, power: 1 };
    return [{ ...clean, rig, settle: { ...b.settle, pose: undefined } }];
  }
  rig = rigFrom(cs, still);
  if (!rig) return [b];
  // What stays on the ground or rides its path never needs the solver's flight.
  if (rig.air && (goes || !m.airborne)) rig = { ...rig, air: false, rise: undefined, action: rig.action ?? rig.end };
  const p = phases(b);
  const beat: Beat = { ...clean, rig, ...(goes ? {} : { path: { ...b.path, shape: "none" as const, to: [0, 0, 0] as Vec3 }, turn: undefined }), settle: { ...b.settle, pose: undefined } };
  const now = compile({ ...doc, beats: [...others, beat] });
  if (goes) {
    // The way takes as long as it takes; stopping takes what the springs need.
    const settle = Math.max(b.settle.secs, r2((now.rigs.get(b.id)?.secs.settle ?? 0) * 0.45));
    return [{ ...beat, dur: r2(b.dur - b.settle.secs + settle), settle: { ...beat.settle, secs: settle } }];
  }
  const s = fitSecs(now, beat);
  // Quicker or slower than physics would by itself only so far.
  const lean = (own: number, asked: number) => Math.max(own * 0.55, Math.min(own * 1.9, asked));
  if (!s) return [beat];
  const go = s.dur - s.antic.secs - s.settle.secs;
  const [antic, action, settle] = [lean(s.antic.secs, p.antic), lean(go, p.action), lean(s.settle.secs, p.settle)];
  return [{ ...beat, dur: r2(antic + action + settle), antic: { ...b.antic, secs: r2(antic) }, settle: { ...beat.settle, secs: r2(settle) } }];
}

/** Whether a beat still plays drawings instead of physics. */
export const isDrawn = (doc: Pick<AnimDoc, "elements">, b: Beat) => !b.rig && doc.elements.find((e) => e.id === b.el)?.kind === "character";

/** A whole scene handed to the physics, one beat after the other. Beats that are locked stay as they are. */
export function allPhysical(doc: AnimDoc, only?: (b: Beat) => boolean): AnimDoc {
  let out = doc;
  for (const b of [...doc.beats].sort((x, y) => x.start - y.start)) {
    if (!isDrawn(doc, b) || b.locks?.includes("pose") || (only && !only(b))) continue;
    const now = out.beats.find((x) => x.id === b.id)!;
    const rest = { ...out, beats: out.beats.filter((x) => x.id !== b.id) };
    const made = physical(rest, now);
    out = { ...out, beats: out.beats.flatMap((x) => (x.id === b.id ? made : [x])) };
  }
  return out;
}
