import { z } from "zod";
import { transcribe } from "@/lib/ai/openai";
import { features } from "@/lib/server/env";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { mediaKey, ownPath, putObject, removeObject } from "@/lib/server/storage";
import { addVoice, isTake, listVoices, publicVoice, readWords, signWords } from "@/lib/server/voices";
import { consentScript, heardConsent, LANGUAGE_IDS, pickWords, readWav } from "@/lib/voice-tune";

export const maxDuration = 60;

const Body = z.discriminatedUnion("step", [
  // The words to read, good for twenty minutes.
  z.object({ step: z.literal("script") }),
  // One of the takes made from a description.
  z.object({ step: z.literal("keep"), name: z.string().trim().min(1).max(60), language: z.enum(LANGUAGE_IDS).default("en"), take: z.string().max(300), description: z.string().max(500) }),
  // The recording, as a mono WAV.
  z.object({ step: z.literal("save"), name: z.string().trim().min(1).max(60), language: z.enum(LANGUAGE_IDS).default("en"), token: z.string().max(1000), wav: z.string().max(5_000_000), agreed: z.literal(true) }),
]);

async function owner() {
  const user = await requireUser();
  if (user.guest) throw new HttpError(403, "Sign in to make your own voices.");
  if (!features.voices) throw new HttpError(501, "Own voices need RUNPOD_API_KEY and RUNPOD_VOICE_ENDPOINT_ID on the server.");
  return user;
}

export async function GET() {
  try {
    const user = await owner();
    return json({ voices: (await listVoices(user.id)).map(publicVoice) }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await owner();
    const b = await readBody(req, Body);
    if (b.step !== "script" && (await listVoices(user.id)).length >= 50) throw new HttpError(409, "You have 50 voices. Delete one to make room.");
    if (b.step === "keep") {
      const path = ownPath(b.take, user.id);
      if (!isTake(path)) throw new HttpError(400, "Pick one of the takes. To use a recording, copy a real voice instead.");
      const voice = { id: `vo_${crypto.randomUUID()}`, user_id: user.id, name: b.name, source: "design" as const, ref_path: path, language: b.language, description: b.description, consent: "" };
      await addVoice(voice);
      return json({ voice: publicVoice({ ...voice, created_at: "" }) });
    }
    // Without a transcript there is no way to hear that the speaker agreed.
    if (!features.ai) throw new HttpError(501, "Cloning needs OPENAI_API_KEY on the server, to check that the speaker agreed.");
    if (b.step === "script") {
      const words = pickWords();
      return json({ script: consentScript(words), token: await signWords(user.id, words) });
    }
    if (!(await limit(user.id, "clone", 20, 86_400))) throw new HttpError(429, "That is all the voices that can be made today.");
    const words = await readWords(b.token, user.id);
    const bytes = new Uint8Array(Buffer.from(b.wav, "base64"));
    const info = readWav(bytes);
    if (!info) throw new HttpError(400, "The recording could not be read. Try again.");
    if (info.seconds < 8) throw new HttpError(400, "The recording is too short. Read the whole text aloud.");
    if (info.seconds > 60) throw new HttpError(400, "Keep the recording under a minute.");
    const heard = await transcribe(bytes, "voice.wav");
    if (!heardConsent(heard, words)) throw new HttpError(422, "We could not hear the whole text in this recording. Read all of it, including today's words, somewhere quiet.");
    const path = mediaKey(user.id, "voice-ref", "wav");
    await putObject(path, bytes, "audio/wav");
    const voice = { id: `vo_${crypto.randomUUID()}`, user_id: user.id, name: b.name, source: "clone" as const, ref_path: path, language: b.language, description: "", consent: heard.slice(0, 1000) };
    try {
      await addVoice(voice);
    } catch (e) {
      await removeObject(path).catch(() => {});
      throw e;
    }
    return json({ voice: publicVoice({ ...voice, created_at: "" }) });
  } catch (e) {
    return errorResponse(e);
  }
}
