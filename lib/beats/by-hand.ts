// Making a beat by hand. Somebody sets where the body starts, how it winds up and where it ends; the physics works out
// everything between. Every function here changes only those inputs.
import type { Vec3 } from "@/lib/types";
import { bodyAt, carried, compile, originOf, phases, rotY, type Compiled } from "./engine";
import { retime, strengthen } from "./actions";
import { makeBeat } from "./make";
import { moveOf } from "./moves";
import { hereOf } from "./physical";
import { END_POSES, isPose, poseOf } from "./poses";
import { carry, windupFor, withWindup } from "./rig";
import { pullRig, type RigHandle } from "./rig-edit";
import { RIG_BALLS, type AnimDoc, type Beat, type RigBall, type RigMove, type RigPose, type RigStage } from "./types";

export type Drawing = "start" | RigStage;
/** How the body gets from the first pose to the last. */
export const WAYS = ["ground", "walk", "run", "jump"] as const;
export type Way = (typeof WAYS)[number];
export const WAY_LABEL: Record<Way, string> = { ground: "Stays", walk: "Walks", run: "Runs", jump: "Jumps" };

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const SPEED: Record<string, number> = { walk: 1.35, run: 3.6 };

const pose = (balls: Record<RigBall, Vec3>, look?: [number, number]): RigPose => ({ ...(Object.fromEntries(RIG_BALLS.map((b) => [b, balls[b].map(r3)])) as Record<RigBall, Vec3>), turn: 0, ...(look && Math.hypot(...look) > 1 ? { look } : {}) });

/** The physical beat this one carries on from: its last pose is this one's first. */
export function priorOf(doc: Pick<AnimDoc, "beats">, b: Beat): Beat | null {
  const was = doc.beats.filter((x) => x.el === b.el && x.id !== b.id && x.start < b.start - 1e-3 && (x.rig || moveOf(x.move).region === "body")).sort((x, y) => x.start - y.start).at(-1);
  return was?.rig && !was.rig.fall ? was : null;
}
/** The body as the beat finds it. */
export const firstPose = (c: Compiled, b: Beat): RigPose => b.rig?.start ?? pose(hereOf(c, b));
/** The rig with its wind-up written out, also when the physics works it out by itself. */
export const written = (c: Compiled, b: Beat): RigMove => withWindup(b.rig!, firstPose(c, b), b.weight);

/** A new beat at this moment. It begins and ends as the character stands there, until somebody says otherwise. */
export function newBeat(doc: AnimDoc, el: string, start: number): Beat {
  const b = makeBeat(el, "idle", start, { label: "New beat", antic: { secs: 0.25, text: "" }, action: "", settle: { secs: 0.35, text: "" }, dur: 1, force: "", feeling: 0, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, arc: undefined });
  const c = compile({ ...doc, beats: [...doc.beats, b] });
  const here = pose(hereOf(c, b));
  return { ...b, rig: { air: false, auto: true, windup: windupFor(here, here, b.weight), end: here, snap: 0.1, power: 1 } };
}

const put = (doc: AnimDoc, b: Beat): AnimDoc => ({ ...doc, beats: doc.beats.map((x) => (x.id === b.id ? b : x)) });
/** Let the physics time the beat again. A walk takes as long as its way is. */
function settled(doc: AnimDoc, was: Beat): AnimDoc {
  const b = doc.beats.find((x) => x.id === was.id);
  if (!b) return doc;
  if (!carried(b)) {
    // A last pose that was moved further away is still reached: the push is made strong enough for it.
    const moved = b.rig?.air && (!was.rig?.air || JSON.stringify(b.rig.end) !== JSON.stringify(was.rig.end));
    const power = moved ? strengthen({ ...doc, beats: doc.beats.filter((x) => x.id !== b.id) }, b).rig!.power : 0;
    return retime(moved ? put(doc, { ...b, rig: { ...b.rig!, power } }) : doc, [b.id]);
  }
  const far = (x: Beat) => Math.hypot(...x.path.to);
  const p = phases(b);
  const speed = SPEED[b.move];
  if (Math.abs(far(b) - far(was)) < 0.01) return doc;
  const go = carried(was) && far(was) > 0.2 ? p.action * (far(b) / far(was)) : far(b) / (speed ?? 2.4);
  const dur = r2(p.antic + Math.max(0.35, go) + p.settle);
  const by = dur - b.dur;
  return { ...doc, beats: doc.beats.map((x) => (x.id === b.id ? { ...x, dur } : x.el === b.el && x.start >= was.start + was.dur - p.settle - 0.02 ? { ...x, start: Math.max(0, r3(x.start + by)) } : x)) };
}
/** Another version of one beat in the document, timed by the physics. */
export function change(doc: AnimDoc, id: string, fn: (b: Beat) => Beat): AnimDoc {
  const was = doc.beats.find((b) => b.id === id);
  return was ? settled(put(doc, fn(was)), was) : doc;
}
export const timeAgain = settled;

/** Put a new beat into what the character does already: after whatever is going on at that moment, and before what comes later, which moves along. */
export function insertBeat(doc: AnimDoc, el: string, at: number, id: string): AnimDoc {
  const mine = doc.beats.filter((b) => b.el === el && (b.rig || moveOf(b.move).region === "body")).sort((a, b) => a.start - b.start);
  // The beats run into each other, so the end of one may lie inside the next.
  let start = at;
  for (const b of mine) if (b.start < start - 0.02 && b.start + b.dur > start + 0.02) start = r3(b.start + b.dur);
  const b = { ...newBeat({ ...doc, beats: doc.beats.filter((x) => x.el !== el || x.start < start - 0.02) }, el, start), id };
  const next = retime({ ...doc, beats: [...doc.beats.filter((x) => x.el !== el || x.start < start - 0.02), b] }, [id]).beats.find((x) => x.id === id)!;
  const later = doc.beats.filter((x) => x.el === el && x.start >= start - 0.02);
  const by = Math.max(0, r3(next.start + next.dur - Math.min(Infinity, ...later.map((x) => x.start))));
  return { ...doc, beats: [...doc.beats.map((x) => (later.includes(x) && Number.isFinite(by) ? { ...x, start: r3(x.start + by) } : x)), next] };
}

/** Which beat a drawing belongs to. The first pose of one beat is the last pose of the one before it. */
export function ownerOf(doc: Pick<AnimDoc, "beats">, b: Beat, tab: Drawing): { beat: Beat; tab: Drawing } {
  const was = tab === "start" && !b.rig?.start ? priorOf(doc, b) : null;
  return was ? { beat: was, tab: "end" } : { beat: b, tab };
}

/** A handle of one drawing pulled by `d` metres in the world. Everything but that drawing stays as it is. */
export function pull(c: Compiled, b: Beat, tab: Drawing, h: RigHandle, d: Vec3, top?: { pose: RigPose; rise: number }): Beat {
  if (!b.rig) return b;
  const goes = carried(b);
  if (goes && tab === "end" && h === "base") {
    const to = b.path.to.map((v, i) => (i === 1 ? v : r2(v + d[i]))) as Vec3;
    return { ...b, path: { ...b.path, to } };
  }
  const o = originOf(c, b);
  if (!o) return b;
  // Steps end facing where they went, and the last pose is drawn in that direction.
  const yaw = goes && tab === "end" && moveOf(b.move).gait ? (bodyAt(c, b.el, b.start + phases(b).dur, true)?.yaw ?? o.yaw) : o.yaw;
  const own = rotY(d, -yaw).map((v) => v / o.height) as Vec3;
  const full = tab === "windup" ? { ...written(c, b), auto: undefined } : tab === "start" ? { ...b.rig, start: firstPose(c, b) } : b.rig;
  return { ...b, rig: pullRig(full, tab, h, own, b.weight, top) };
}

/** A ready pose as the starting point of one drawing, standing where that drawing stands. */
export function posed(c: Compiled, b: Beat, tab: Drawing, id: string): Beat {
  if (!b.rig || !isPose(id) || (tab === "action" && b.rig.air)) return b;
  const r = tab === "windup" ? written(c, b) : b.rig;
  const was = tab === "start" ? firstPose(c, b) : (r[tab] ?? r.end);
  const p = poseOf(id);
  const mid = (x: RigPose): Vec3 => [(x.footL[0] + x.footR[0]) / 2, Math.min(x.footL[1], x.footR[1]), (x.footL[2] + x.footR[2]) / 2];
  const made = carry(pose(p.balls), was.turn);
  const [m, w] = [mid(made), mid(was)];
  const out: RigPose = { ...carry(made, 0, [w[0] - m[0], w[1] - m[1], w[2] - m[2]]), look: [...p.look] as [number, number] };
  const name = END_POSES.find((x) => x.id === id)?.label;
  return { ...b, ...(tab === "end" && name && b.label === "New beat" ? { label: name } : {}), rig: { ...r, [tab]: out, ...(tab === "windup" ? { auto: undefined } : {}) } };
}

export const wayOf = (b: Beat): Way | null => (!b.rig ? null : b.rig.air ? "jump" : !carried(b) ? "ground" : b.move === "walk" || b.move === "run" ? b.move : null);

/** Get there another way. The last pose and the place it stands on stay the same. */
export function goBy(c: Compiled, b: Beat, way: Way): Beat {
  const o = originOf(c, b);
  if (!b.rig || !o || wayOf(b) === way) return b;
  const goes = carried(b);
  const gait = goes && !!moveOf(b.move).gait;
  const end = b.rig.end;
  const mid = [(end.footL[0] + end.footR[0]) / 2, 0, (end.footL[2] + end.footR[2]) / 2] as Vec3;
  const world: Vec3 = goes ? b.path.to : (rotY(mid, o.yaw).map((v) => r2(v * o.height)) as Vec3);
  const arrive = gait ? (bodyAt(c, b.el, b.start + phases(b).dur, true)?.yaw ?? o.yaw) : o.yaw;
  const rig: RigMove = { ...b.rig, auto: true, top: undefined, rise: undefined, flip: undefined, touch: undefined, fall: undefined, pace: undefined };
  const label = ["New beat", ...Object.values(WAY_LABEL)].includes(b.label) && way !== "ground" ? WAY_LABEL[way] : b.label;
  if (way === "walk" || way === "run") {
    const far = Math.hypot(world[0], world[2]);
    // Somewhere to go: two metres ahead, until the end is pulled to where it should be.
    const to = far > 0.5 ? ([world[0], 0, world[2]] as Vec3) : (rotY([0, 0, way === "run" ? 4 : 2], o.yaw).map(r2) as Vec3);
    // The steps arrive facing their way, so the last pose is drawn straight ahead.
    const still = goes ? end : carry(end, -end.turn, [0, 0, 0]);
    const at = [(still.footL[0] + still.footR[0]) / 2, 0, (still.footL[2] + still.footR[2]) / 2];
    return { ...b, label, move: way, turn: undefined, path: { shape: "straight", to, height: 0, bend: 0 }, rig: { ...rig, action: undefined, air: false, start: b.rig.start, end: goes ? end : carry(still, 0, [-at[0], 0, -at[2]]) } };
  }
  const local = rotY(world, -o.yaw).map((v) => v / o.height) as Vec3;
  const place = goes ? carry(end, gait ? ((arrive - o.yaw + 540) % 360) - 180 : 0, [r3(local[0]), 0, r3(local[2])]) : end;
  return { ...b, label, move: "idle", turn: undefined, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, rig: { ...rig, air: way === "jump", action: way === "jump" ? undefined : b.rig.action, end: { ...place, ...(end.look ? { look: end.look } : {}) } } };
}

/** What the physics filled in, as plain numbers. */
export function filledIn(b: Beat): { drawn: number; frames: number } {
  const r = b.rig!;
  const drawn = (r.start ? 1 : 0) + (r.auto ? 0 : 1) + (r.action && !r.air ? 1 : 0) + 1;
  return { drawn, frames: Math.max(0, Math.round(phases(b).dur * 24) - drawn) };
}
