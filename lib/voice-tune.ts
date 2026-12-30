// How a character's own voice is performed. Pure, so the server, the app and the tests share it.
import { z } from "zod";

export const VOICE_LANGUAGES = [
  { id: "en", name: "English" },
  { id: "en-ng", name: "Nigerian English" },
  { id: "ha", name: "Hausa" },
  { id: "ig", name: "Igbo" },
  { id: "yo", name: "Yoruba" },
  { id: "sw", name: "Swahili" },
  { id: "fr", name: "French" },
  { id: "es", name: "Spanish" },
  { id: "pt", name: "Portuguese" },
  { id: "ar", name: "Arabic" },
  { id: "de", name: "German" },
  { id: "it", name: "Italian" },
  { id: "hi", name: "Hindi" },
  { id: "ja", name: "Japanese" },
  { id: "ko", name: "Korean" },
  { id: "zh", name: "Chinese" },
] as const;
export const LANGUAGE_IDS = VOICE_LANGUAGES.map((l) => l.id) as unknown as [string, ...string[]];

/** Whether a description asks for a Nigerian speaker, who then gets the Nigerian model. */
export const soundsNigerian = (words: string) => /\b(nigerian?s?|naija|lagos|lagosian|abuja|yoruba|igbo|hausa|pidgin)\b/i.test(words);

export const Tune = z.object({
  /** How strongly it is acted. */
  emotion: z.number().min(0.25).max(1.5).optional(),
  /** Speed, without changing the pitch. */
  pace: z.number().min(0.7).max(1.4).optional(),
  /** How much each take differs from the last. */
  variation: z.number().min(0.3).max(1.2).optional(),
  language: z.enum(LANGUAGE_IDS).optional(),
});
export type VoiceTune = z.infer<typeof Tune>;
export const TUNE_DEFAULTS = { emotion: 0.5, pace: 1, variation: 0.8 } as const;

const clamp = (v: number, low: number, high: number) => Math.round(Math.min(high, Math.max(low, v)) * 100) / 100;

/** The character's settings, moved by how this one line is said ("whispering", "shouting"). */
export function performance(tune: VoiceTune | undefined, delivery = "") {
  let emotion = tune?.emotion ?? TUNE_DEFAULTS.emotion;
  let pace = tune?.pace ?? TUNE_DEFAULTS.pace;
  if (/shout|yell|scream|excit|panic|angry|furious|thrill/i.test(delivery)) emotion += 0.35;
  if (/whisper|calm|gentle|flat|bored/i.test(delivery)) emotion -= 0.15;
  if (/sad|slow|tired|weary|sleepy/i.test(delivery)) pace -= 0.12;
  if (/hurr|fast|rush|quick|out of breath/i.test(delivery)) pace += 0.12;
  return { emotion: clamp(emotion, 0.25, 1.5), pace: clamp(pace, 0.7, 1.4), variation: tune?.variation ?? TUNE_DEFAULTS.variation };
}

/** A voice the user made, as opposed to a stock voice's id. */
export const isOwnVoice = (id: string | undefined): id is string => !!id && /^vo_[0-9a-f-]{36}$/.test(id);

const WORDS = ["river", "lantern", "mango", "silver", "window", "thunder", "garden", "pepper", "market", "island", "yellow", "mountain", "button", "pocket", "summer", "carpet", "basket", "candle", "rocket", "ladder", "kitchen", "orange", "planet", "bridge"] as const;
export const pickWords = (random: () => number = Math.random) => {
  const left = [...WORDS];
  return Array.from({ length: 3 }, () => left.splice(Math.floor(random() * left.length), 1)[0]) as string[];
};

/** What the speaker reads. The first part is the agreement; the rest gives the voice something to do. */
export const consentScript = (words: string[]) =>
  `I agree that Frontyr may copy my voice for this account. Today's words are ${words.join(", ")}. ` +
  "Wait, did you hear that? Something is moving outside! Stay close to me, keep your voice down, and whatever happens, we go home together.";

/** Whether a transcript is somebody reading this script now: the agreement, and today's words. */
export function heardConsent(transcript: string, words: string[]) {
  const t = transcript.toLowerCase().replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ");
  const has = (w: string) => new RegExp(`\\b${w}`).test(t);
  return /\bi agree\b/.test(t) && /\bcopy (of )?my voice\b/.test(t) && words.every(has);
}

export interface WavInfo { seconds: number; rate: number }
/** Reads a mono 16-bit WAV header, or null when it is anything else. */
export function readWav(b: Uint8Array): WavInfo | null {
  if (b.length < 44) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt " || tag(36) !== "data") return null;
  if (v.getUint16(20, true) !== 1 || v.getUint16(22, true) !== 1 || v.getUint16(34, true) !== 16) return null;
  const rate = v.getUint32(24, true);
  const size = v.getUint32(40, true);
  if (rate < 8000 || rate > 48000 || size > b.length - 44) return null;
  return { seconds: size / 2 / rate, rate };
}

/** Mono 16-bit WAV from samples between -1 and 1. */
export function writeWav(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const tag = (o: number, s: string) => [...s].forEach((c, i) => (out[o + i] = c.charCodeAt(0)));
  tag(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); tag(8, "WAVE"); tag(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return out;
}
