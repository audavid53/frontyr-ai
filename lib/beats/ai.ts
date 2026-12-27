// What the AI returns for beats, and how it is made safe before it touches a project. The AI is free to draw
// any motion (`free`); it may lean on a ready-made move where one does the job, such as walking.
import { z } from "zod";
import { clamp } from "@/lib/utils";
import type { Vec3 } from "@/lib/types";
import { EYES, isEyes, isMouth, MOUTHS } from "./faces";
import { makeBeat } from "./make";
import { isMove, moveOf } from "./moves";
import { isPose } from "./poses";
import { BALLS, INTENTS, LIMITS, PATHS, SPACINGS, type ArcKey, type Beat, type FreeMotion } from "./types";

const V = z.object({ x: z.number(), y: z.number(), z: z.number() });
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
      move: z.string().describe("'free' for motion you draw yourself, or a move id from the list"),
      free: z
        .object({
          balls: z.array(z.object({ ball: z.enum(BALLS), keys: z.array(z.object({ t: z.number().describe("0 to 1 through the whole beat"), x: z.number(), y: z.number(), z: z.number() })) })),
          look: z.array(z.object({ t: z.number(), yaw: z.number(), pitch: z.number() })),
        })
        .nullable()
        .describe("the arcs, only with move 'free'"),
      endPose: z.string().nullable().describe("for ready-made moves: a pose id from the list"),
      path: z.object({ shape: z.enum(PATHS), to: V.describe("for ready-made moves: metres travelled in world axes: x right, y up, z towards the camera"), height: z.number(), bend: z.number() }),
      spacing: z.enum(SPACINGS).describe("use constant with move 'free': the spacing is in your keys"),
      arc: z.number().describe("0 to 1, for ready-made moves: how far hands and head bow off the straight line"),
      secondaryAmount: z.number().describe("0 with move 'free': the lag is in your keys"),
      turn: z.number().nullable().describe("facing at the end in degrees, 0 = towards the camera, 90 = screen right"),
      speech: z.object({ line: z.string(), energy: z.number().describe("0 murmured to 1 shouted") }).nullable(),
      eyes: z.enum(Object.keys(EYES) as [keyof typeof EYES]).nullable(),
      mouth: z.enum(Object.keys(MOUTHS) as [keyof typeof MOUTHS]).nullable(),
      catchBy: z.object({ element: z.string(), ball: z.enum(BALLS) }).nullable().describe("objects only: who has it at the end"),
    }),
  ),
});
export type BeatsAI = z.infer<typeof BeatsAI>;

const num = (v: number, a: number, b: number, d = a) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const far = (v: { x: number; y: number; z: number }): Vec3 => [num(v.x, -LIMITS.travel, LIMITS.travel, 0), num(v.y, -LIMITS.travel, LIMITS.travel, 0), num(v.z, -LIMITS.travel, LIMITS.travel, 0)];

function mapFree(f: NonNullable<BeatsAI["beats"][number]["free"]>): FreeMotion | undefined {
  const balls: FreeMotion["balls"] = {};
  for (const b of f.balls) {
    const foot = b.ball.startsWith("foot");
    const keys = b.keys.slice(0, 60).filter((k) => [k.t, k.x, k.y, k.z].every(Number.isFinite)).map((k): ArcKey => ({ t: clamp(k.t, 0, 1), p: [clamp(k.x, -20, 20), clamp(k.y, foot ? 0 : 0.03, 12), clamp(k.z, -20, 20)] })).sort((a, c) => a.t - c.t);
    if (keys.length) balls[b.ball] = keys;
  }
  if (!Object.keys(balls).length) return undefined;
  return { balls, look: f.look.slice(0, 40).filter((k) => [k.t, k.yaw, k.pitch].every(Number.isFinite)).map((k) => ({ t: clamp(k.t, 0, 1), yaw: clamp(k.yaw, -110, 110), pitch: clamp(k.pitch, -60, 60) })) };
}

/** Beats for known elements only, with every number inside its limits and unknown moves dropped. */
export function mapBeats(ai: BeatsAI, elements: { id: string; kind: "character" | "prop" }[], text: string): Beat[] {
  const kinds = new Map(elements.map((e) => [e.id, e.kind]));
  return ai.beats.slice(0, 40).flatMap((a) => {
    const kind = kinds.get(a.element);
    if (!kind) return [];
    const free = kind === "character" && a.free ? mapFree(a.free) : undefined;
    if (!free && (!isMove(a.move) || (moveOf(a.move).region === "prop") !== (kind === "prop"))) return [];
    const antic = num(a.anticipationSeconds, 0, LIMITS.phase[1]);
    const settle = num(a.settleSeconds, 0, LIMITS.phase[1]);
    const action = num(a.actionSeconds, 0.05, LIMITS.beat[1], 0.5);
    const line = kind === "character" ? a.speech?.line.trim().slice(0, 600) : "";
    const beat = makeBeat(a.element, free ? (isMove(a.move) && moveOf(a.move).region !== "prop" ? a.move : line ? "talk" : "idle") : a.move, num(a.start, 0, 1e6), {
      text: text.slice(0, 2000),
      label: a.label.slice(0, 80) || "Beat",
      dur: clamp(antic + action + settle, LIMITS.beat[0], LIMITS.beat[1]),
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
      arc: num(a.arc, 0, 1, 0.6),
      ...(a.turn === null ? {} : { turn: num(a.turn, -720, 720, 0) }),
      ...(line ? { speech: { line, energy: num(a.speech!.energy, 0, 1, 0.5) } } : { speech: undefined }),
      ...(kind === "character" && (isEyes(a.eyes) || isMouth(a.mouth)) ? { face: { ...(isEyes(a.eyes) ? { eyes: a.eyes } : {}), ...(isMouth(a.mouth) ? { mouth: a.mouth } : {}) } } : {}),
      ...(a.catchBy && kind === "prop" && kinds.has(a.catchBy.element) && a.catchBy.element !== a.element ? { catchBy: { to: a.catchBy.element, ball: a.catchBy.ball } } : {}),
    });
    // In drawn motion the travel, the spacing and the lag are all in the keys: nothing is laid on top.
    return [free ? { ...beat, free, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, spacing: "constant", secondary: { ...beat.secondary, amount: 0 }, settle: { ...beat.settle, pose: undefined } } : beat];
  });
}
