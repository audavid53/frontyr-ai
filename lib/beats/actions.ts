// Physical actions out of plain words. Each recipe is only a wind-up, an action and an end drawn around the
// standing point; the solver makes the motion. rigBeat aims a recipe at what the words name, brings the body
// close enough, and gives the springs the strength the job needs.
import type { Vec3 } from "@/lib/types";
import { bodyAt, carried, compile, originOf, phases, propAt, rotY, snapshot, solidsFor, type Compiled } from "./engine";
import { makeBeat } from "./make";
import { carry, foldOver, fromRig } from "./rig";
import { RIG_BALLS, type AnimDoc, type AnimElement, type Beat, type Flip, type RigBall, type RigMove, type RigPose, type RigTouch } from "./types";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round = (v: number) => Math.round(v * 1000) / 1000;

/** A pose written the rig's way: metres for a 1.78 m body, x forward, y up, z to its right, turn in degrees to its left. */
type P3 = [number, number, number];
const draw = (turn: number, hips: P3, head: P3, handL: P3, handR: P3, footL: P3, footR: P3): RigPose => {
  const f = (p: P3) => fromRig({ x: p[0], y: p[1], z: p[2] }).map(round) as Vec3;
  return { turn, hips: f(hips), head: f(head), handL: f(handL), handR: f(handR), footL: f(footL), footR: f(footR) };
};
const G = 0.075;
const L0: P3 = [0.04, G, -0.17];
const R0: P3 = [0.06, G, 0.17];
const stand = (x = 0): RigPose => draw(0, [x, 0.84, 0], [x + 0.04, 1.59, 0], [x + 0.1, 0.8, -0.38], [x + 0.08, 0.8, 0.38], [x + 0.04, G, -0.17], [x + 0.06, G, 0.17]);
/** Hips back and down over planted feet, the upper body folded to balance. */
const sink = (back: number, down: number): RigPose => foldOver({ ...stand(), hips: fromRig({ x: -back, y: 0.84 - down, z: 0 }).map(round) as Vec3 });

export interface Ask {
  /** Metres ahead at rig size. */
  far: number;
  flip?: Flip;
  left?: boolean;
}
type Recipe = (a: Ask) => Omit<RigMove, "snap" | "power"> & Partial<Pick<RigMove, "snap" | "power">>;

export const ACTIONS: Record<string, Recipe> = {
  jump: ({ far }) => ({ air: true, windup: sink(0.14, clamp(0.3 + far * 0.05, 0.3, 0.42)), end: stand(far) }),
  leap: ({ far }) => ({ air: true, windup: sink(0.18, clamp(0.28 + far * 0.05, 0.3, 0.42)), end: stand(far) }),
  flip: ({ far, flip }) => ({ air: true, flip: flip ?? "front", windup: sink(flip === "back" ? 0.1 : 0.16, 0.39), end: stand(far), power: 1.2 }),
  "spin-jump": ({ far, left }) => ({ air: true, windup: sink(0.13, 0.37), end: { ...stand(far), turn: left ? 360 : -360 }, power: 1.2 }),
  punch: () => ({
    air: false, snap: 0.35,
    windup: draw(-48, [-0.12, 0.76, 0.03], [-0.08, 1.48, 0.06], [0.34, 1.3, -0.16], [-0.36, 1.12, 0.3], [0.16, G, -0.2], [-0.24, G, 0.16]),
    action: draw(38, [0.36, 0.7, -0.02], [0.6, 1.4, -0.05], [0.12, 1.14, -0.36], [1.26, 1.36, 0.0], [0.62, G, -0.16], [-0.22, G, 0.18]),
    end: stand(0.3),
  }),
  slam: () => ({
    air: false, snap: 0.2, pace: 1.35,
    windup: draw(0, [-0.1, 0.86, 0], [-0.2, 1.6, 0], [-0.3, 2.06, -0.24], [-0.3, 2.06, 0.24], [0.1, G, -0.18], [-0.2, G, 0.18]),
    action: draw(0, [0.2, 0.54, 0], [0.72, 1.04, 0], [0.98, 0.5, -0.16], [0.98, 0.5, 0.16], [0.5, G, -0.2], [-0.24, G, 0.2]),
    end: stand(0.2),
  }),
  kick: () => ({
    air: false, snap: 0.3,
    windup: draw(0, [0, 0.78, -0.05], [0.1, 1.53, -0.03], [0.45, 1.2, -0.5], [-0.45, 1.05, 0.5], [0.1, G, -0.13], [-0.65, 0.45, 0.15]),
    action: draw(0, [0.22, 0.8, -0.03], [0.06, 1.55, -0.02], [-0.2, 1.1, -0.65], [0.65, 1.25, 0.45], [0.1, G, -0.13], [1, 0.62, 0.1]),
    end: stand(0.42),
  }),
  stomp: () => ({
    air: false, snap: 0.25, pace: 1.2,
    windup: draw(0, [-0.06, 0.86, -0.08], [-0.1, 1.61, -0.06], [0.1, 1.25, -0.6], [0, 1.25, 0.55], [0, G, -0.13], [0.36, 0.62, 0.16]),
    action: draw(0, [0.12, 0.68, 0], [0.34, 1.36, 0], [-0.12, 0.8, -0.52], [-0.1, 0.8, 0.52], [0, G, -0.13], [0.36, G, 0.16]),
    end: stand(0.14),
  }),
  // The baseball pitch the rig was tuned on.
  throw: () => ({
    air: false, power: 0.75,
    windup: draw(-125 + 90, [-0.17, 0.86, 0.13], [-0.2, 1.62, 0.1], [-0.2, 1.72, -0.2], [-0.55, 1.8, 0.1], [0.3, 0.62, -0.02], [-0.1, G, 0.16]),
    action: draw(0, [0.5, 0.6, 0.05], [1.16, 0.97, 0.02], [0.08, 0.95, -0.42], [1.86, 1.0, 0.12], [1.12, G, -0.12], [-0.3, G, 0.23]),
    end: stand(0.75),
  }),
  catch: () => ({
    air: false, snap: -0.1,
    windup: draw(0, [-0.02, 0.74, 0], [0.1, 1.47, 0], [0.38, 1.05, -0.34], [0.42, 1.05, 0.3], [-0.2, G, -0.24], [0.2, G, 0.24]),
    action: draw(0, [0.05, 0.76, 0], [0.15, 1.5, 0], [0.66, 1.3, -0.16], [0.72, 1.34, 0.1], [-0.2, G, -0.24], [0.2, G, 0.24]),
    end: draw(0, [0, 0.82, 0], [0.06, 1.57, 0], [0.1, 0.84, -0.36], [0.36, 1.08, 0.2], L0, R0),
  }),
  push: () => ({
    air: false, snap: -0.1,
    windup: draw(0, [-0.05, 0.68, 0], [0.3, 1.36, 0], [0.62, 1, -0.2], [0.62, 1, 0.2], [-0.55, G, -0.18], [0.1, G, 0.18]),
    action: draw(0, [0.6, 0.7, 0], [1.05, 1.32, 0], [1.42, 1, -0.2], [1.42, 1, 0.2], [-0.35, G, -0.18], [0.8, G, 0.18]),
    end: stand(0.72),
  }),
  pick: () => ({
    air: false, snap: -0.15,
    windup: draw(0, [-0.08, 0.72, 0], [0.22, 1.41, 0], [0.2, 0.74, -0.36], [0.06, 0.74, 0.36], L0, R0),
    action: draw(0, [-0.14, 0.46, 0], [0.4, 0.98, 0.04], [0.16, 0.5, -0.34], [0.52, 0.2, 0.12], [0.06, G, -0.2], [-0.06, G, 0.2]),
    end: draw(0, [0, 0.83, 0], [0.05, 1.58, 0], [0.08, 0.8, -0.38], [0.36, 1.06, 0.2], L0, R0),
  }),
  lunge: () => ({
    air: false, snap: 0.2,
    windup: draw(-14, [-0.2, 0.68, 0.03], [-0.1, 1.38, 0.02], [0.1, 1.0, -0.5], [-0.36, 0.95, 0.42], [0.1, G, -0.18], [-0.22, G, 0.18]),
    action: draw(14, [0.72, 0.6, 0], [1.22, 1.16, 0.03], [0.16, 1.05, -0.55], [1.86, 1.2, 0.12], [1.24, G, -0.14], [-0.12, G, 0.2]),
    end: stand(0.62),
  }),
  dodge: ({ left }) => {
    const s = left ? -1 : 1;
    const side = (p: P3): P3 => [p[0], p[1], p[2] * s];
    const m = (hips: P3, head: P3, near: P3, away: P3, nearFoot: P3, awayFoot: P3, turn: number) =>
      left ? draw(turn, side(hips), side(head), side(near), side(away), side(nearFoot), side(awayFoot)) : draw(-turn, hips, head, away, near, awayFoot, nearFoot);
    // "Near" is the side it goes to.
    return {
      air: false, snap: 0.45,
      windup: m([0.02, 0.76, -0.12], [0.06, 1.48, -0.18], [0.16, 0.96, 0.24], [0.14, 0.92, -0.56], [0.04, G, 0.17], [0.04, G, -0.17], 0),
      action: m([-0.1, 0.56, 0.62], [0.06, 1.16, 0.88], [0.2, 0.62, 1.14], [0.3, 1.1, 0.3], [0, G, 0.98], [0.02, G, -0.12], -12),
      end: m([0, 0.8, 0.62], [0.06, 1.54, 0.62], [0.16, 0.86, 0.98], [0.2, 0.9, 0.26], [0.04, G, 0.82], [0.04, G, 0.42], 0),
    };
  },
  crouch: () => ({
    air: false, snap: 0.1, pace: 1.3,
    windup: draw(0, [0.02, 0.89, 0], [0.04, 1.65, 0], [0.04, 0.9, -0.46], [0.02, 0.9, 0.46], L0, R0),
    action: draw(0, [-0.16, 0.4, 0], [0.26, 0.98, 0], [0.32, 0.62, -0.3], [0.34, 0.6, 0.28], [0.06, G, -0.2], [0, G, 0.2]),
    end: draw(0, [-0.15, 0.47, 0], [0.2, 1.1, 0], [0.3, 0.66, -0.3], [0.3, 0.64, 0.28], [0.06, G, -0.2], [0, G, 0.2]),
  }),
  cheer: () => ({
    air: false, snap: 0.1, power: 0.6, pace: 1.7,
    windup: sink(0.1, 0.24),
    action: draw(0, [0.03, 0.9, 0], [-0.02, 1.68, 0], [0.04, 2.1, -0.48], [0.08, 2.18, 0.42], L0, R0),
    end: draw(0, [0.01, 0.85, 0], [0, 1.61, 0], [0.08, 1.94, -0.5], [0.1, 2.02, 0.44], L0, R0),
  }),
  fall: () => ({
    air: false, fall: true,
    windup: draw(0, [-0.06, 0.82, 0.02], [-0.16, 1.56, 0.04], [0.1, 1.3, -0.62], [-0.05, 1.4, 0.6], L0, [0.24, 0.24, 0.14]),
    action: draw(0, [0.36, 0.66, 0], [0.9, 1.16, 0.02], [0.96, 1.0, -0.42], [1.02, 1.1, 0.4], [-0.1, G, -0.17], [0.2, G, 0.17]),
    end: stand(0.6),
  }),
  knocked: ({ far }) => ({ air: true, fall: true, windup: draw(0, [0.06, 0.72, 0], [0.26, 1.4, 0], [0.42, 1.1, -0.36], [0.44, 1.12, 0.36], L0, R0), end: stand(-Math.max(0.6, Math.abs(far))), power: 1.1, snap: 0.3 }),
};
/** The moves that are one physical action: the rig plays them. */
export const isAction = (move: string) => Object.hasOwn(ACTIONS, move);
const TOUCH: Record<string, Omit<RigTouch, "with">> = { punch: { kind: "hit", limb: "handR" }, slam: { kind: "hit", limb: "handR" }, kick: { kind: "hit", limb: "footR" }, stomp: { kind: "hit", limb: "footR" }, throw: { kind: "throw", limb: "handR" }, push: { kind: "push", limb: "both" }, pick: { kind: "pick", limb: "handR" }, catch: { kind: "catch", limb: "handR" } };

/** One strong action of the whole body, against a quiet one: the camera, the drawings and the sound treat them differently. */
export const isForce = (b: Beat) => isAction(b.move) || (!!b.rig && b.move === "idle" && (b.rig.air || !!b.rig.touch || !!b.rig.fall || Math.hypot(b.rig.end.hips[0], b.rig.end.hips[2]) > 0.5));

/** The recipe on its own, straight ahead. */
export function recipe(move: string, ask: Partial<Ask> = {}): RigMove | null {
  const r = ACTIONS[move]?.({ far: move === "jump" || move === "leap" ? 1.2 : move === "flip" ? (ask.flip === "back" ? -0.35 : 1.1) : 0, ...ask });
  return r ? { snap: 0.1, power: 1, ...r } : null;
}

const mirrored = (p: RigPose): RigPose => {
  const m = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];
  return { turn: -p.turn, hips: m(p.hips), head: m(p.head), handL: m(p.handR), handR: m(p.handL), footL: m(p.footR), footR: m(p.footL) };
};
const eachPose = (r: RigMove, f: (p: RigPose) => RigPose): RigMove => ({ ...r, windup: f(r.windup), ...(r.action ? { action: f(r.action) } : {}), end: f(r.end) });

/** Seconds the physics takes for this beat, as its phases. */
export function fitSecs(c: Compiled, b: Beat): Pick<Beat, "dur" | "antic" | "settle"> | null {
  const s = c.rigs.get(b.id)?.secs;
  // A way takes as long as it is, and a line as long as it takes to say.
  if (!s || carried(b) || b.speech?.line.trim()) return null;
  const r = (v: number) => Math.round(v * 100) / 100;
  const go = s.action * (b.rig?.pace ?? 1);
  return { dur: r(s.antic + go + s.settle), antic: { ...b.antic, secs: r(s.antic) }, settle: { ...b.settle, secs: r(s.settle) } };
}
/** Let the physics set the timing of these beats, and keep what followed directly on them following. */
export function retime(doc: AnimDoc, ids: string[]): AnimDoc {
  let d = doc;
  for (const id of ids) {
    const c = compile(d);
    const b = d.beats.find((x) => x.id === id);
    const t = b?.rig && fitSecs(c, b);
    if (!b || !t) continue;
    const by = Math.round((t.dur - b.dur) * 1000) / 1000;
    // What starts inside its settle follows on as well.
    const p = phases(b);
    const end = b.start + p.antic + p.action;
    d = { ...d, beats: d.beats.map((x) => (x.id === id ? { ...x, ...t } : by && x.el === b.el && x.start >= end - 0.02 && x.id !== id ? { ...x, start: Math.max(0, Math.round((x.start + by) * 1000) / 1000) } : x)) };
  }
  return d;
}

/** Everything else the words name, in the order they name it. */
const named = (doc: AnimDoc, b: Beat) => {
  const t = b.text.toLowerCase();
  return doc.elements.filter((e) => e.id !== b.el).map((e) => ({ e, at: t.search(new RegExp(`\\b${e.name.toLowerCase().replace(/[^a-z0-9 ]/g, ".").replace(/ \d+$/, "")}\\b`)) })).filter((x) => x.at >= 0).sort((a, z) => a.at - z.at).map((x) => x.e);
};

/** A plain move turned into one physical action, aimed at whatever its words name. May put a walk before it, to get there. */
export function rigBeat(doc: AnimDoc, beat: Beat): Beat[] {
  const el = doc.elements.find((e) => e.id === beat.el);
  if (beat.rig) return [strengthen(doc, offTheEdge(doc, beat))];
  if (!el || el.kind !== "character" || !isAction(beat.move) || beat.poses || beat.free) return [beat];
  const text = beat.text.toLowerCase();
  const H = el.height;
  const c = compile({ ...doc, beats: [...doc.beats, beat] });
  const o = originOf(c, beat)!;
  const local = (p: Vec3) => rotY([p[0] - o.root[0], p[1] - o.root[1], p[2] - o.root[2]], -o.yaw).map((v) => v / H) as Vec3;
  const inHand = (e: AnimElement) => e.kind === "prop" && propAt(c, e.id, beat.start).held;
  // Something is only thrown out of a hand, and only a round thing nearby is caught without being named.
  const props = doc.elements.filter((e) => e.kind === "prop" && e.shape !== "tree");
  const spare = beat.move === "throw" ? props.find(inHand) : beat.move === "catch" ? props.find((e) => e.shape === "sphere") : undefined;
  const names = named(doc, beat);
  // What is thrown is in the hand already: the second name is who it goes to.
  const target = beat.move === "throw" ? (names.find(inHand) ?? spare) : (names[0] ?? spare);
  const towards = beat.move === "throw" ? names.find((e) => e !== target) : target;
  const T = beat.path.to;
  const trip = Math.hypot(T[0], T[2]);
  const back = /\bback(?:wards?|[ -]?flips?)?\b/.test(text);
  const at = towards && local(towards.kind === "prop" ? propAt(c, towards.id, beat.start).p : bodyAt(c, towards.id, beat.start)!.balls.chest.p);
  const gap = at ? Math.hypot(at[0], at[2]) : 0;
  const travels = ["jump", "leap", "flip", "spin-jump", "knocked"].includes(beat.move);
  const flip: Flip | undefined = beat.move === "flip" ? (/double/.test(text) ? "double" : /side|cartwheel/.test(text) ? "side" : back ? "back" : "front") : undefined;
  let far = ((travels ? trip : 0) / H) * 1.78;
  if (beat.move === "flip" && !/\d/.test(text)) far = flip === "back" ? -0.35 : Math.max(0.8, Math.min(far || 1.1, 1.6));
  // Off a thing it stands on: far enough to clear the edge.
  const off = travels && /\b(?:off|down)\b/.test(text) && o.root[1] > 0.04;
  if (off && Math.abs(far) < 1.2 && beat.move !== "knocked") far = (far < 0 ? -1.2 : 1.2) * Math.max(1, 1.5 / H);
  if (at && travels && !off) far = gap * 1.78;
  if (!at && travels && /\b(?:on the spot|in place|up and down|straight up)\b/.test(text)) far = 0;
  let heading = at && gap > 0.12 ? (Math.atan2(at[0], at[2]) * 180) / Math.PI : 0;
  const sided = flip !== "back" || /\b(?:left|right|forwards?)\b/.test(text);
  if (!at && travels && sided && trip > 0.15 && beat.move !== "knocked") heading = (Math.atan2(T[0], T[2]) * 180) / Math.PI - o.yaw;
  heading = far || !travels ? ((heading + 540) % 360) - 180 : 0;
  // A small hop back or a step aside is not turned into.
  const retreat = travels && !flip && !at && (back || (beat.move === "leap" && Math.abs(heading) > 30));
  let r = recipe(beat.move, { far, flip, left: /\bleft\b/.test(text) })!;
  if (/\bleft (?:hand|fist|foot|leg|hook)\b/.test(text)) r = eachPose(r, mirrored);

    let least = 0;
  const top = target?.kind === "prop" && at ? (at[1] + target.size[1] / H / 2) : 0;
  if (target?.kind === "prop" && travels && at) {
    // On top of it, or clear over it.
    if (/\b(?:over|across|past)\b/.test(text)) {
            r.end = carry(r.end, 0, [0, 0, target.size[0] / H / 2 + 0.35]);
      least = 0.1 + (target.size[1] / H) * 0.6;
    } else if (/\b(?:on|onto|up)\b/.test(text)) {
      r.end = carry(r.end, 0, [0, top, 0]);
      least = 0.12;
    }
  } else if (target && travels && at) r.end = carry(r.end, 0, [0, 0, -0.5]);
  if (retreat) {
    const way = back && Math.abs(heading) < 90 ? 180 : heading;
    const [s, k] = [Math.sin((way * Math.PI) / 180), Math.cos((way * Math.PI) / 180)];
    r.end = carry(stand(), 0, [(s * far) / 1.78, 0, (k * far) / 1.78]);
    heading = 0;
  }
  if (/\b(?:hard|hurls?|pitch(?:es)?|full force|with all)\b/.test(text)) r.power *= 1.6;
  const touch = TOUCH[beat.move];
  const out: Beat[] = [];
  if (touch && target?.kind === "prop" && target.shape !== "tree") {
    r.touch = { ...touch, with: target.id };
    if (/\bleft (?:hand|fist|foot|leg|hook)\b/.test(text)) r.touch.limb = touch.limb === "handR" ? "handL" : touch.limb === "footR" ? "footL" : touch.limb;
  }
  r = eachPose(r, (p) => carry(p, heading));

  // Too far to reach: walk there first, or take a run at it.
  const reach = beat.move === "catch" || beat.move === "throw" ? 99 : touch ? 1.15 + (target ? Math.max(target.size[0], target.size[2]) / H / 2 : 0) : 99;
  let start = beat.start;
  if (at && touch && gap > reach) {
    const run = ["kick", "punch", "slam"].includes(beat.move);
    const go = (gap - (reach - 0.35)) * H;
    const world = rotY([at[0] / gap, 0, at[2] / gap], o.yaw).map((v) => Math.round(v * go * 100) / 100) as Vec3;
    const secs = Math.max(0.6, go / (run ? 4 : 1.5)) + 0.35;
    const way = makeBeat(beat.el, run ? "run" : "walk", start, { label: `${run ? "Runs" : "Walks"} to the ${target!.name.toLowerCase()}`, text: `${run ? "runs" : "walks"} to the ${target!.name.toLowerCase()}`, intent: beat.intent, feeling: beat.feeling, weight: beat.weight, dur: Math.round(secs * 100) / 100, antic: { secs: 0.12, text: "" }, settle: { secs: 0.2, text: "" } });
    way.path = { ...way.path, to: world };
    out.push(way);
    start = Math.round((start + way.dur - 0.1) * 100) / 100;
    r = eachPose(r, (p) => carry(p, -heading));
  }
  const b: Beat = {
    ...beat, start, rig: r, keys: undefined, edits: undefined, turn: undefined, arc: undefined, settle: { ...beat.settle, pose: undefined },
    path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 },
  };
  const high = r.flip || beat.move === "spin-jump" ? 0.5 : (clamp(beat.path.height || 0.5, 0.2, 3) / H) * 0.8;
  const set = { ...doc, beats: [...doc.beats, ...out] };
  return [...out, strengthen(set, offTheEdge(set, b), travels ? high : 9, least)];
}

/** Someone standing on a thing who lands beside it comes down to the floor, or onto what is there. */
function offTheEdge(doc: AnimDoc, b: Beat): Beat {
  const r = b.rig!;
  const el = doc.elements.find((e) => e.id === b.el);
  if (!r.air || !el || Math.min(r.end.footL[1], r.end.footR[1]) < 0) return b;
  const c = compile({ ...doc, beats: [...doc.beats, b] });
  const o = originOf(c, b)!;
  if (o.root[1] < 0.04 || Math.min(r.end.footL[1], r.end.footR[1]) > 0.08) return b;
  const at = r.end.footL.map((v, i) => (v + r.end.footR[i]) / 2) as Vec3;
  const H = el.height;
  const under = solidsFor(doc, b, { root: o.root, yaw: o.yaw }, H).filter((s) => Math.abs(s.centre[0] - at[0]) < s.half[0] + 0.03 && Math.abs(s.centre[2] - at[2]) < s.half[2] + 0.03 && s.centre[1] + s.half[1] < 0.08);
  const floor = Math.max(-o.root[1] / H, ...under.map((s) => s.centre[1] + s.half[1]));
  return floor > -0.03 ? b : { ...b, rig: { ...r, end: carry(r.end, 0, [0, floor, 0]) } };
}

/** Strong enough for the job and no stronger: far enough to land where it was drawn, about as high as asked. Then the physics sets the timing. */
export function strengthen(doc: AnimDoc, beat: Beat, high = 9, least = 0): Beat {
  let b = beat;
  const r = beat.rig!;
  const tryWith = (power: number) => {
    b = { ...b, rig: { ...r, power: Math.round(clamp(power, 0.3, 3) * 100) / 100 } };
    return compile({ ...doc, beats: [...doc.beats, b] });
  };
  let now = tryWith(r.power);
  const facts = () => now.rigs.get(b.id)!.facts;
  const weak = () => (r.air ? facts().short > 0.01 || !facts().air || facts().rise < least : facts().what === "push" && (facts().moved ?? 0) < 0.25);
  for (let i = 0; i < 7 && weak(); i++) now = tryWith(b.rig!.power * 1.22);
  for (let i = 0; i < 6 && r.air && !r.rise && !weak() && facts().rise > Math.max(high, least) * 1.2; i++) {
    const was = b.rig!.power;
    now = tryWith(was * 0.86);
    if (weak()) {
      now = tryWith(was);
      break;
    }
  }
  return { ...b, ...fitSecs(now, b) };
}

/** Any motion of the whole body handed to the rig: its deepest wind-up, its strongest moment and its end. */
export function rigFrom(c: Compiled, b: Beat): RigMove | null {
  const p = phases(b);
  const n = Math.max(6, Math.round(p.dur * 24));
  const frames = Array.from({ length: n + 1 }, (_, i) => snapshot(c, b, (i / n) * p.dur));
  if (frames.some((f) => !f)) return null;
  const pose = (i: number): RigPose => ({ ...(Object.fromEntries(RIG_BALLS.map((x) => [x, frames[i]!.balls[x]])) as Record<RigBall, Vec3>), turn: frames[i]!.turn ?? 0 });
  const first = pose(0);
  const last = pose(n);
  const split = clamp(Math.round((p.antic / p.dur) * n), 1, n - 2);
  const stop = clamp(Math.round(((p.antic + p.action) / p.dur) * n), split + 1, n);
  const apart = (a: RigPose, z: RigPose) => RIG_BALLS.reduce((s, x) => s + Math.hypot(...a[x].map((v, i) => v - z[x][i])), 0);
  let wind = split;
  for (let i = 1; i <= split; i++) if (apart(pose(i), last) > apart(pose(wind), last)) wind = i;
  let act = stop;
  for (let i = split; i <= stop; i++) if (apart(pose(i), pose(wind)) > apart(pose(act), pose(wind))) act = i;
  const high = (q: RigPose) => Math.min(q.footL[1], q.footR[1]);
  let top = split;
  for (let i = split; i <= stop; i++) if (high(pose(i)) > high(pose(top))) top = i;
  const air = high(pose(top)) > Math.max(high(first), high(last)) + 0.06;
  return { air, windup: pose(wind), ...(air ? {} : { action: pose(act) }), end: last, snap: 0.1, power: 1, ...(air ? { rise: Math.max(0.05, pose(top).hips[1] - 0.5) } : {}) };
}
