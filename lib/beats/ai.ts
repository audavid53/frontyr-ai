// What the AI returns for beats, and how it is made safe before it touches a project.
import { z } from "zod";
import { clamp } from "@/lib/utils";
import type { Vec3 } from "@/lib/types";
import { makeBeat } from "./make";
import { isMove, moveOf } from "./moves";
import { isPose } from "./poses";
import { BALLS, INTENTS, LIMITS, PATHS, SPACINGS, type Ball, type Beat, type CustomKey } from "./types";

const V = z.object({ x: z.number(), y: z.number(), z: z.number() });
export const BeatsAI = z.object({
  beats: z.array(
    z.object({
      element: z.string().describe("element id"),
      move: z.string().describe("a move id from the list, or 'custom' with keys"),
      label: z.string().describe("2–6 words, verb first"),
      start: z.number().describe("seconds on the timeline; beats may overlap"),
      anticipationSeconds: z.number(),
      actionSeconds: z.number(),
      settleSeconds: z.number(),
      anticipation: z.string(),
      action: z.string().describe("the verb and what happens"),
      settle: z.string().describe("how it ends"),
      endPose: z.string().nullable().describe("a pose id from the list"),
      path: z.object({ shape: z.enum(PATHS), to: V.describe("metres travelled in world axes: x right, y up, z towards the camera"), height: z.number(), bend: z.number() }),
      spacing: z.enum(SPACINGS),
      weight: z.number().describe("0 light to 1 heavy"),
      driver: z.enum(BALLS),
      force: z.string().describe("the push-off or point of impact"),
      secondaryAmount: z.number(),
      secondary: z.string(),
      intent: z.enum(INTENTS),
      feeling: z.number().describe("0 to 1, how far the intent bends the poses"),
      turn: z.number().nullable().describe("facing at the end in degrees, 0 = towards the camera, 90 = screen right"),
      catchBy: z.object({ element: z.string(), ball: z.enum(BALLS) }).nullable().describe("objects only: who has it at the end"),
      keys: z.array(z.object({ phase: z.enum(["antic", "action", "settle"]), at: z.number(), balls: z.array(z.object({ ball: z.enum(BALLS), x: z.number(), y: z.number(), z: z.number() })) })).nullable().describe("only for 'custom'"),
    }),
  ),
});
export type BeatsAI = z.infer<typeof BeatsAI>;

const num = (v: number, a: number, b: number, d = a) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const far = (v: { x: number; y: number; z: number }): Vec3 => [num(v.x, -LIMITS.travel, LIMITS.travel, 0), num(v.y, -LIMITS.travel, LIMITS.travel, 0), num(v.z, -LIMITS.travel, LIMITS.travel, 0)];

/** Beats for known elements only, with every number inside its limits and unknown moves dropped. */
export function mapBeats(ai: BeatsAI, elements: { id: string; kind: "character" | "prop" }[], text: string): Beat[] {
  const kinds = new Map(elements.map((e) => [e.id, e.kind]));
  return ai.beats.slice(0, 40).flatMap((a) => {
    const kind = kinds.get(a.element);
    if (!kind) return [];
    const keys = a.keys?.length ? a.keys.slice(0, 12).map((k): CustomKey => ({ phase: k.phase, at: num(k.at, 0, 1), balls: Object.fromEntries(k.balls.map((b) => [b.ball, [num(b.x, -1.5, 1.5, 0), num(b.y, b.ball.startsWith("foot") ? 0 : 0.03, 2, 0.5), num(b.z, -1.5, 1.5, 0)] as Vec3])) as Partial<Record<Ball, Vec3>> })) : undefined;
    const custom = a.move === "custom" && kind === "character" && !!keys;
    if (!custom && (!isMove(a.move) || (moveOf(a.move).region === "prop") !== (kind === "prop"))) return [];
    const antic = num(a.anticipationSeconds, 0, LIMITS.phase[1]);
    const settle = num(a.settleSeconds, 0, LIMITS.phase[1]);
    const action = num(a.actionSeconds, 0.05, LIMITS.beat[1], 0.5);
    return [
      makeBeat(a.element, custom ? "idle" : a.move, num(a.start, 0, 1e6), {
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
        ...(a.turn === null ? {} : { turn: num(a.turn, -720, 720, 0) }),
        ...(a.catchBy && kind === "prop" && kinds.has(a.catchBy.element) && a.catchBy.element !== a.element ? { catchBy: { to: a.catchBy.element, ball: a.catchBy.ball } } : {}),
        ...(custom ? { keys } : {}),
      }),
    ];
  });
}
