// What the AI returns for beats, and how it is made safe before it touches a project. The AI
// never draws the motion: it sets what the physics starts from (first pose, wind-up, strongest moment, last pose, springs).
import { z } from "zod";
import { clamp } from "@/lib/utils";
import type { Vec3 } from "@/lib/types";
import { EYES, isEyes, isMouth, MOUTHS } from "./faces";
import { mapTouches } from "./contacts";
import { makeBeat } from "./make";
import { isMove, moveOf } from "./moves";
import { isPose } from "./poses";
import { AIMS, BALLS, FLIPS, INTENTS, LIMITS, PATHS, RIG_BALLS, SPACINGS, TOUCHES, type Beat, type RigBall, type RigMove, type RigPose } from "./types";

const V = z.object({ x: z.number(), y: z.number(), z: z.number() });
const Stance = z.object({ hips: V, head: V, handL: V, handR: V, footL: V, footR: V, turn: z.number().describe("degrees turned from the first facing, positive to its left"), look: z.object({ yaw: z.number(), pitch: z.number().describe("positive looks down") }).nullable().describe("where the head looks against the body, degrees") });
export const RigAI = z.object({
  start: Stance.nullable().describe("a first pose of its own; null to carry on from wherever the body is, which is nearly always right"),
  air: z.boolean().describe("true when both feet leave the ground"),
  windup: Stance,
  action: Stance.nullable().describe("the strongest moment, for anything that stays on the ground; null in the air"),
  end: Stance.describe("where the body comes to rest; in the air, also where it lands; for steps, the stance it stops in, drawn on the spot"),
  flip: z.enum(FLIPS).nullable(),
  fall: z.boolean().describe("true to go limp from the action on and end lying"),
  snap: z.number().describe("-1 lingers and then goes, 0 as physics has it, 1 is there at once and eases in"),
  holdWindup: z.number().describe("frames held in the wind-up, 0 to 24"),
  holdAction: z.number().describe("frames held in the action or at the top: 0 to 6 for force, up to 72 when it is stayed in, such as a look or a pose"),
  power: z.number().describe("strength of the springs: 1 as built, .5 gentle and slow, 1.5 explosive"),
  again: z.number().describe("how many times it swings back to the wind-up and out again, for a wave, a nod, a shake; else 0"),
  touch: z.object({ kind: z.enum(TOUCHES), limb: z.enum(["handL", "handR", "footL", "footR", "both"]), with: z.string().describe("element id of an object") }).nullable(),
});
export const BeatsAI = z.object({
  beats: z.array(
    z.object({
      element: z.string().describe("element id"),
      label: z.string().describe("2–6 words, verb first"),
      start: z.number().describe("seconds on the timeline; beats may overlap"),
      anticipationSeconds: z.number(),
      actionSeconds: z.number(),
      settleSeconds: z.number(),
      anticipation: z.string(),
      action: z.string().describe("the verb and what happens"),
      settle: z.string().describe("how it ends"),
      intent: z.enum(INTENTS),
      feeling: z.number().describe("0 to 1"),
      weight: z.number().describe("0 light to 1 heavy"),
      driver: z.enum(BALLS).describe("the ball that starts the motion"),
      force: z.string().describe("the push-off or point of impact"),
      secondary: z.string().describe("what follows late"),
      reading: z.string().describe("how you understood the direction: who this is, what they want, which moment matters. One or two plain sentences for the director"),
      move: z.string().describe("'rig' for anything a character does, walk, run or sneak to go somewhere on foot, or a move id from the list"),
      rig: RigAI.nullable().describe("with move 'rig'; also with walk, run and sneak when the wind-up or the stop should be special"),
      drawings: z.number().nullable().describe("null for smooth motion; 2, 3 or 4 for a new drawing only every that many frames, for heightened action"),
      endPose: z.string().nullable().describe("for ready-made moves: a pose id from the list"),
      path: z.object({ shape: z.enum(PATHS), to: V.describe("for ready-made moves: metres travelled in world axes: x right, y up, z towards the camera"), height: z.number(), bend: z.number() }),
      spacing: z.enum(SPACINGS).describe("for objects"),
      secondaryAmount: z.number().describe("0 to 1: how late the parts follow the driver"),
      turn: z.number().nullable().describe("for ready-made moves: facing at the end in degrees, 0 = towards the camera, 90 = screen right"),
      speech: z.object({ line: z.string(), energy: z.number().describe("0 murmured to 1 shouted"), aim: z.enum(AIMS).nullable() }).nullable(),
      eyes: z.enum(Object.keys(EYES) as [keyof typeof EYES]).nullable(),
      mouth: z.enum(Object.keys(MOUTHS) as [keyof typeof MOUTHS]).nullable(),
      catchBy: z.object({ element: z.string(), ball: z.enum(BALLS) }).nullable().describe("objects only: who has it at the end"),
      touches: z.array(z.object({
        t: z.number().describe("seconds from the start of this beat"),
        on: z.string().describe("element id, 'floor' or 'point'"),
        ball: z.enum(BALLS).nullable().describe("which part of that person"),
        point: V.nullable().describe("world metres, only with 'point'"),
        hold: z.number().describe("seconds it stays there, 0 for a touch"),
        under: z.boolean().describe("below the hand, as in a dribble"),
        past: z.number().describe("metres past the hand, the head of a racket; else 0"),
      })).nullable().describe("objects only: every contact in time order"),
    }),
  ),
});
export type BeatsAI = z.infer<typeof BeatsAI>;

const num = (v: number, a: number, b: number, d = a) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const far = (v: { x: number; y: number; z: number }): Vec3 => [num(v.x, -LIMITS.travel, LIMITS.travel, 0), num(v.y, -LIMITS.travel, LIMITS.travel, 0), num(v.z, -LIMITS.travel, LIMITS.travel, 0)];

/** A physical action inside what a body can do. Objects it does not know are let go. */
export function mapRig(a: z.infer<typeof RigAI>, props: Set<string>): RigMove {
  const pose = (p: z.infer<typeof Stance>): RigPose => {
    const at = (b: RigBall): Vec3 => [num(p[b].x, -12, 12, 0), num(p[b].y, b.startsWith("foot") ? 0.03 : 0.06, 8, 0.03), num(p[b].z, -12, 12, 0)];
    const out: RigPose = { turn: num(p.turn, -720, 720, 0), ...(Object.fromEntries(RIG_BALLS.map((b) => [b, at(b)])) as Record<RigBall, Vec3>) };
    // The spine has a length: a head drawn too near or too far comes along its own line.
    const d = out.head.map((v, i) => v - out.hips[i]);
    const l = Math.hypot(...d);
    const to = clamp(l, 0.28, 0.45);
    if (p.look) Object.assign(out, { look: [num(p.look.yaw, -110, 110, 0), num(p.look.pitch, -60, 60, 0)] });
    if (l > 0.01 && l !== to) out.head = out.hips.map((v, i) => v + (d[i] / l) * to) as Vec3;
    return out;
  };
  const holds = { windup: Math.round(num(a.holdWindup, 0, 24, 1)), action: Math.round(num(a.holdAction, 0, 96, 0)) };
  const again = a.air || a.touch || a.fall ? 0 : Math.round(num(a.again, 0, 8, 0));
  return {
    ...(a.start ? { start: { ...pose(a.start), turn: 0 } } : {}), air: a.air, windup: pose(a.windup), ...(a.air ? {} : { action: pose(a.action ?? a.end) }), end: pose(a.end), snap: num(a.snap, -1, 1, 0), power: num(a.power, 0.3, 2, 1), holds, ...(again ? { again } : {}),
    ...(a.flip && a.air ? { flip: a.flip } : {}), ...(a.fall ? { fall: true } : {}), ...(a.touch && !a.air && props.has(a.touch.with) ? { touch: a.touch } : {}),
  };
}

/** Beats for known elements only, with every number inside its limits and unknown moves dropped. */
export function mapBeats(ai: BeatsAI, elements: { id: string; kind: "character" | "prop" }[], text: string): Beat[] {
  const kinds = new Map(elements.map((e) => [e.id, e.kind]));
  return ai.beats.slice(0, 40).flatMap((a) => {
    const kind = kinds.get(a.element);
    if (!kind) return [];
    const rig = kind === "character" && a.rig && (a.move === "rig" || !!moveOf(a.move).gait) ? mapRig(a.rig, new Set(elements.filter((e) => e.kind === "prop").map((e) => e.id))) : undefined;
    const steps = kind === "character" && isMove(a.move) && !!moveOf(a.move).gait;
    if (!rig && (!isMove(a.move) || (moveOf(a.move).region === "prop") !== (kind === "prop"))) return [];
    const antic = num(a.anticipationSeconds, 0, LIMITS.phase[1]);
    const settle = num(a.settleSeconds, 0, LIMITS.phase[1]);
    const action = num(a.actionSeconds, 0.05, LIMITS.beat[1], 0.5);
    const line = kind === "character" ? a.speech?.line.trim().slice(0, 600) : "";
    const dur = clamp(antic + action + settle, LIMITS.beat[0], LIMITS.beat[1]);
    const beat = makeBeat(a.element, steps ? a.move : rig ? (line ? "talk" : "idle") : a.move, num(a.start, 0, 1e6), {
      text: text.slice(0, 2000),
      label: a.label.slice(0, 80) || "Beat",
      dur,
      antic: { secs: antic, text: a.anticipation.slice(0, 400) },
      action: a.action.slice(0, 600),
      settle: { secs: settle, text: a.settle.slice(0, 400), ...(isPose(a.endPose ?? undefined) ? { pose: a.endPose! } : {}) },
      path: { shape: a.path.shape, to: far(a.path.to), height: num(a.path.height, 0, 30), bend: num(a.path.bend, -30, 30, 0) },
      spacing: a.spacing,
      weight: num(a.weight, 0, 1, 0.5),
      driver: a.driver,
      force: a.force.slice(0, 400),
      secondary: { amount: num(a.secondaryAmount, 0, 1, 0.6), text: a.secondary.slice(0, 400) },
      intent: a.intent,
      feeling: num(a.feeling, 0, 1, 0.7),
      ...(a.turn === null ? {} : { turn: num(a.turn, -720, 720, 0) }),
      ...(line ? { speech: { line, energy: num(a.speech!.energy, 0, 1, 0.5), ...(a.speech!.aim ? { aim: a.speech!.aim } : {}) } } : { speech: undefined }),
      ...(kind === "character" && (isEyes(a.eyes) || isMouth(a.mouth)) ? { face: { ...(isEyes(a.eyes) ? { eyes: a.eyes } : {}), ...(isMouth(a.mouth) ? { mouth: a.mouth } : {}) } } : {}),
      ...(a.catchBy && kind === "prop" && kinds.has(a.catchBy.element) && a.catchBy.element !== a.element ? { catchBy: { to: a.catchBy.element, ball: a.catchBy.ball } } : {}),
    });
    const contacts = kind === "prop" && a.touches?.length ? mapTouches(a.touches, kinds, a.element) : undefined;
    if (contacts) Object.assign(beat, { touches: contacts.touches, dur: clamp(Math.max(beat.dur, contacts.secs + 0.3), LIMITS.beat[0], LIMITS.beat[1]), antic: { ...beat.antic, secs: 0 }, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, catchBy: undefined });
    beat.reading = a.reading.trim().slice(0, 500) || undefined;
    if (kind === "character" && (a.drawings === 2 || a.drawings === 3 || a.drawings === 4)) beat.on = a.drawings;
    // Springs do the travel, the timing and the follow-through.
    if (rig && steps) return [{ ...beat, rig: { ...rig, start: undefined, air: false, action: undefined, touch: undefined, flip: undefined, fall: undefined }, arc: undefined, settle: { ...beat.settle, pose: undefined } }];
    if (rig) return [{ ...beat, rig, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, turn: undefined, arc: undefined, settle: { ...beat.settle, pose: undefined } }];
    return [beat];
  });
}
