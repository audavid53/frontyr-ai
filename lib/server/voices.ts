import "server-only";
import { jwtVerify, SignJWT } from "jose";
import { secretKey } from "./env";
import { HttpError } from "./errors";
import { dbError, must } from "./supabase";

// The user's own voices. A clone starts from a recording in which the speaker agrees, reading words picked a
// moment ago, so an old recording of somebody else does not pass. Only the owner can list, use or delete a voice.

export interface Voice { id: string; user_id: string; name: string; source: "clone" | "design"; ref_path: string; language: string; description: string; consent: string; created_at: string }
export const publicVoice = (v: Voice) => ({ id: v.id, name: v.name, source: v.source, language: v.language, url: `/media/${v.ref_path}` });
export type PublicVoice = ReturnType<typeof publicVoice>;

const AUD = "voice-consent";
export const signWords = (userId: string, words: string[]) => new SignJWT({ words }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setAudience(AUD).setExpirationTime("20m").sign(secretKey());
export async function readWords(token: string, userId: string): Promise<string[]> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { audience: AUD, subject: userId, algorithms: ["HS256"] });
    return payload.words as string[];
  } catch {
    throw new HttpError(400, "The words to read have expired. Start the recording again.");
  }
}

export async function listVoices(userId: string): Promise<Voice[]> {
  const { data, error } = await must().from("voices").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  dbError(error);
  return (data ?? []) as Voice[];
}

export async function getVoice(userId: string, id: string): Promise<Voice> {
  const { data, error } = await must().from("voices").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  dbError(error);
  if (!data) throw new HttpError(404, "That voice was deleted. Pick another voice for this character.");
  return data as Voice;
}

export async function addVoice(v: Omit<Voice, "created_at">) {
  const { error } = await must().from("voices").insert(v);
  dbError(error);
}

/** Where the casting worker's takes are stored. Nobody can upload to it, so a take is never somebody's real voice. */
export const isTake = (path: string) => /^[^/]+\/voice-cast\/[^/]+$/.test(path);

export async function dropVoice(userId: string, id: string) {
  const { error } = await must().from("voices").delete().eq("id", id).eq("user_id", userId);
  dbError(error);
}
