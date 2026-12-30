"use client";
// Speaking one line, whoever the voice belongs to: a stock voice answers at once, one of the user's own is a short job.
import { api, ApiError } from "./api";
import { isOwnVoice, type VoiceTune } from "./voice-tune";

export interface Line { text: string; delivery?: string; voice: string; tune?: VoiceTune | { language?: string } }
export interface Job { id: string; status: "running" | "succeeded" | "failed"; url: string | null; error?: string }

export const canSpeak = (c: { audio: boolean; voices: boolean }, voice: string | undefined) => (isOwnVoice(voice) ? c.voices : c.audio);
export const lineCost = (prices: { audioVoice: number; voiceLine: number } | null, voice: string | undefined) => (isOwnVoice(voice) ? (prices?.voiceLine ?? 0) : (prices?.audioVoice ?? 1));
export const NO_VOICE = "This voice or effect is not set up on the server yet. The browser's voice plays until then.";

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export async function speakLine(line: Line): Promise<string> {
  const { text, delivery = "", voice, tune } = line;
  if (!isOwnVoice(voice)) return (await api<{ url: string }>("/api/ai/audio", { kind: "voice", text, delivery, voice })).url;
  const { job } = await api<{ job: Job }>("/api/voices/speak", { text, delivery, voice, tune });
  return finished(job);
}

/** Looks at a voice job until it is done, and gives the sound. */
export async function finished(job: Job): Promise<string> {
  // The first line after a quiet spell also waits for the worker to start.
  const until = Date.now() + 8 * 60_000;
  let misses = 0;
  while (job.status === "running") {
    if (Date.now() > until) throw new Error("The voice took too long. Try again.");
    await wait(1200);
    try {
      ({ job } = await api<{ job: Job }>(`/api/gen/${job.id}`));
      misses = 0;
    } catch (e) {
      // A dropped connection does not lose the line; the next look finds it.
      if ((e instanceof ApiError && e.status < 500) || ++misses > 5) throw e;
    }
  }
  if (job.status === "failed" || !job.url) throw new Error(job.error ?? "The line could not be spoken. Try again.");
  return job.url;
}
