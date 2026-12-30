// Directing a physical action by hand: pull one of six handles, or say "bigger", "snappier", "heavier".
import type { Vec3 } from "@/lib/types";
import { carry, foldOver } from "./rig";
import { carried, rotY } from "./engine";
import type { Beat, RigBall, RigMove, RigPose, RigStage } from "./types";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const plus = (a: Vec3, b: Vec3): Vec3 => [r3(a[0] + b[0]), r3(a[1] + b[1]), r3(a[2] + b[2])];
const FLOOR: Record<RigBall, number> = { hips: 0.1, head: 0.08, handL: 0.03, handR: 0.03, footL: 0.03, footR: 0.03 };
const put = (b: RigBall, p: Vec3): Vec3 => [p[0], Math.max(FLOOR[b], p[1]), p[2]];

/** The six handles, and `base`: the spot on the floor an end pose stands on. */
export type RigHandle = RigBall | "base";

const within = (from: Vec3, p: Vec3, most: number, least = 0): Vec3 => {
  const d = p.map((v, i) => v - from[i]);
  const l = Math.hypot(...d);
  const k = clamp(l, least, most) / (l || 1);
  return l && k !== 1 ? (from.map((v, i) => r3(v + d[i] * k)) as Vec3) : p;
};

/** A handle of one drawing pulled by `d` body heights, in the beat's axes. `top` is the body as it flies at the highest moment. */
export function pullRig(r: RigMove, stage: "start" | RigStage, h: RigHandle, d: Vec3, weight: number, top?: { pose: RigPose; rise: number }): RigMove {
  if (stage === "action" && r.air) {
    if (!top || h === "base") return r;
    // Higher in the air is a stronger push, so the landing stays where it was drawn.
    if (h === "hips") return { ...r, rise: undefined, power: Math.round(clamp(r.power * (1 + d[1] / Math.max(0.12, top.rise)), 0.3, 3) * 100) / 100 };
    const own = rotY(plus(top.pose[h], d).map((v, i) => v - top.pose.hips[i]) as Vec3, -top.pose.turn).map(r3) as Vec3;
    return { ...r, top: { ...r.top, [h]: own } };
  }
  const was = r[stage] ?? r.end;
  let p: RigPose = { ...was };
  if (h === "base") p = carry(p, 0, [d[0], 0, d[2]]);
  else if (h === "hips") {
    p.hips = put("hips", plus(was.hips, d));
    // The hips carry the upper body. In a wind-up it folds by itself, the way balance asks.
    for (const b of ["head", "handL", "handR"] as const) p[b] = put(b, plus(was[b], d));
    if (stage === "windup") p = foldOver(p, weight);
  } else p[h] = put(h, plus(was[h], d));
  p.head = within(p.hips, p.head, 0.46, 0.26);
  for (const b of ["footL", "footR"] as const) p[b] = within(p.hips, p[b], 0.54);
  return { ...r, [stage]: p };
}

/** How deep the wind-up sinks: 0 barely, 1 all the way down. */
export const depthOf = (r: RigMove) => clamp((0.46 - (r.windup.hips[1] - Math.min(r.windup.footL[1], r.windup.footR[1]))) / 0.24, 0, 1);
export function setDepth(r: RigMove, u: number, weight: number): RigMove {
  const floor = Math.min(r.windup.footL[1], r.windup.footR[1]);
  return pullRig(r, "windup", "hips", [0, floor + 0.46 - clamp(u, 0, 1) * 0.24 - r.windup.hips[1], 0], weight);
}

export const NUDGES = ["bigger", "smaller", "snappier", "softer", "heavier", "lighter", "faster", "slower"] as const;
export type Nudge = (typeof NUDGES)[number];
const SAID: Record<Nudge, string> = { bigger: "bigger|higher|further|stronger|more|exaggerated?", smaller: "smaller|lower|shorter|weaker|less", snappier: "snappier|snappy|sharper|punchier", softer: "softer|smoother|gentler", heavier: "heavier|heavy", lighter: "lighter|light", faster: "faster|quicker", slower: "slower" };
/** "Make it a bit bigger and snappier" as nudges. Null when the words say anything else. */
export function nudgesIn(text: string): Nudge[] | null {
  const left = text.toLowerCase().replace(/\b(?:make|makes|it|this|that|the|jump|beat|motion|a|bit|little|much|lot|way|more|less|be|should|please|and|even)\b|[.,!]/g, " ");
  const words = left.split(/\s+/).filter(Boolean);
  if (!words.length) return /\b(more|less)\b/i.test(text) && text.length < 24 ? [/\bless\b/i.test(text) ? "smaller" : "bigger"] : null;
  const list = words.map((w) => NUDGES.find((n) => new RegExp(`^(?:${SAID[n]})$`).test(w)));
  return list.every(Boolean) ? (list as Nudge[]) : null;
}
/** One step of a direction, on any beat. */
export function nudge(b: Beat, how: Nudge): Beat {
  const x: Beat = structuredClone(b);
  const s = how === "bigger" || how === "snappier" || how === "heavier" || how === "slower" ? 1 : -1;
  if (how === "heavier" || how === "lighter") x.weight = r3(clamp(x.weight + 0.22 * s, 0, 1));
  else if (how === "faster" || how === "slower") {
    const k = s > 0 ? 1.25 : 0.8;
    x.dur = r3(clamp(x.dur * k, 0.15, 60));
    x.antic.secs = r3(x.antic.secs * k);
    x.settle.secs = r3(x.settle.secs * k);
    x.poses?.forEach((q) => (q.hold *= k));
  } else if (how === "snappier" || how === "softer") {
    if (x.rig) x.rig = { ...x.rig, snap: r3(clamp(x.rig.snap + 0.25 * s, -0.8, 0.9)), holds: { ...x.rig.holds, windup: clamp((x.rig.holds?.windup ?? 1) + 2 * s, 0, 10) } };
    else x.secondary.amount = r3(clamp(x.secondary.amount + 0.2 * s, 0, 1));
    if (!x.rig && !x.poses) x.spacing = s > 0 ? "ease-out" : "ease-in-out";
  } else if (x.rig && !carried(x)) {
    const r = x.rig;
    if (!r.air) {
      // On the ground bigger is further from rest: the wind-up and the strongest moment both go on along their own way.
      const more = (p: RigPose): RigPose => {
        const q = { ...p };
        for (const j of ["head", "handL", "handR"] as const) {
          const rest = r.end[j].map((v, i) => v - r.end.hips[i]);
          q[j] = put(j, p[j].map((v, i) => r3(p.hips[i] + rest[i] + (v - p.hips[i] - rest[i]) * (s > 0 ? 1.18 : 0.85))) as Vec3);
        }
        q.head = within(q.hips, q.head, 0.46, 0.26);
        return q;
      };
      x.rig = { ...r, windup: more(r.windup), ...(r.action ? { action: more(r.action) } : {}), power: r3(clamp(r.power * (s > 0 ? 1.1 : 0.9), 0.3, 3)) };
      return x;
    }
    x.rig = { ...(r.air ? setDepth(r, depthOf(r) + 0.15 * s, x.weight) : r), power: r3(clamp(r.power * (s > 0 ? 1.22 : 0.82), 0.3, 3)) };
  } else {
    x.feeling = r3(clamp(x.feeling + 0.2 * s, 0, 1));
    x.path.to = x.path.to.map((v) => r3(v * (s > 0 ? 1.2 : 0.83))) as Vec3;
    x.path.height = r3(x.path.height * (s > 0 ? 1.25 : 0.8));
    if (x.poses && x.poses.length > 1) {
      // Each drawing goes a little further away from the one it started from, or comes a little nearer.
      const first = x.poses[0];
      const k = s > 0 ? 1.12 : 0.9;
      for (const q of x.poses.slice(1)) for (const j of ["chest", "head", "handL", "handR"] as const) if (!q.contacts?.includes(j)) q.balls[j] = q.balls[j].map((v, i) => r3(q.balls.hips[i] + (first.balls[j][i] - first.balls.hips[i]) + (v - q.balls.hips[i] - (first.balls[j][i] - first.balls.hips[i])) * k)) as Vec3;
    }
  }
  return x;
}
/** Only these change what physics makes of the timing. */
export const reTimes = (how: Nudge) => how !== "faster" && how !== "slower";
