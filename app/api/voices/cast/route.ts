import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { env, features } from "@/lib/server/env";
import { publicGen, startGen } from "@/lib/server/gen-jobs";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { runpodRun } from "@/lib/server/workers";

const Body = z.object({ description: z.string().trim().min(3).max(500) });
const TAKES = 3;

/** Three voices for one description, each its own job, so the first can be heard while the others are made. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (user.guest) throw new HttpError(403, "Sign in to make your own voices.");
    if (!features.casting) throw new HttpError(501, "Casting needs RUNPOD_API_KEY, RUNPOD_VOICE_ENDPOINT_ID and RUNPOD_VOICE_CAST_ENDPOINT_ID on the server.");
    const { description } = await readBody(req, Body);
    if (!(await limit(user.id, "voice-cast", 20, 3600))) throw new HttpError(429, "That is all the casting for this hour. Try again later.");
    const seed = Math.floor(Math.random() * 2 ** 30);
    const jobs = [];
    for (let i = 0; i < TAKES; i++)
      jobs.push(publicGen(await startGen(user.id, "voice_cast", PRICES.voiceCast, () => runpodRun(env.runpodVoiceCast, { description, takes: 1, seed: seed + i }, { executionTimeout: 5 * 60_000, ttl: 30 * 60_000 }))));
    return json({ jobs });
  } catch (e) {
    return errorResponse(e);
  }
}
