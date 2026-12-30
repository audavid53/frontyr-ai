import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { env, features } from "@/lib/server/env";
import { publicGen, startGen } from "@/lib/server/gen-jobs";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { signedUrl } from "@/lib/server/storage";
import { getVoice } from "@/lib/server/voices";
import { runpodRun } from "@/lib/server/workers";
import { performance, Tune } from "@/lib/voice-tune";

const Body = z.object({ text: z.string().trim().min(1).max(1000), voice: z.string().max(60), delivery: z.string().max(200).default(""), tune: Tune.optional() });

/** One line in one of the user's own voices. The worker starts when it is called; poll GET /api/gen/:id. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (user.guest) throw new HttpError(403, "Sign in to use your own voices.");
    if (!features.voices) throw new HttpError(501, "Own voices need RUNPOD_API_KEY and RUNPOD_VOICE_ENDPOINT_ID on the server.");
    const b = await readBody(req, Body);
    const voice = await getVoice(user.id, b.voice);
    if (!(await limit(user.id, "voice-hour", 300, 3600)) || !(await limit(user.id, "voice-day", 1000, 86_400))) throw new HttpError(429, "Voice limit reached for now. Try again later.");
    const input = { text: b.text, language: b.tune?.language ?? voice.language, ref_url: await signedUrl(voice.ref_path, 3600), ...performance(b.tune, b.delivery), takes: 1 };
    const job = await startGen(user.id, "voice", PRICES.voiceLine, () => runpodRun(env.runpodVoice, input, { executionTimeout: 5 * 60_000, ttl: 30 * 60_000 }));
    return json({ job: publicGen(job) });
  } catch (e) {
    return errorResponse(e);
  }
}
