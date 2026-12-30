"use client";
// Recording the sounds of a scene. Each one is stored as soon as it is made, so stopping, or running into the hourly
// limit, never loses what was paid for: pressing the button again carries on with what is missing.
import { api, ApiError } from "@/lib/api";
import type { AudioClip } from "@/lib/beats/types";
import { fitLine } from "@/lib/film/film";
import { useProjects } from "@/lib/store";
import type { Project } from "@/lib/types";
import { speakLine } from "@/lib/voice-line";
import { DEFAULT_VOICE, ELEVEN_VOICES } from "@/lib/voices";
import { load } from "./sound-track";

const speaker = (p: Project, sceneId: string, a: AudioClip) => {
  const el = p.film?.scenes.find((s) => s.id === sceneId)?.anim.elements.find((e) => e.id === a.who);
  return p.characters.find((c) => c.id === el?.refId);
};

/** The voice a line is spoken in: its own, the character's, or one per character so two people never sound alike. */
export function voiceOf(p: Project, sceneId: string, a: AudioClip): string {
  if (a.voice) return a.voice;
  const c = speaker(p, sceneId, a);
  const i = c ? p.characters.indexOf(c) : -1;
  return p.characters[i]?.elevenVoice ?? ELEVEN_VOICES[Math.max(0, i) % ELEVEN_VOICES.length]?.id ?? DEFAULT_VOICE;
}

/** For the drafts: the voice of a line and the language it is spoken in. */
export const speaksIn = (p: Project, sceneId: string) => (a: AudioClip) => ({ voice: voiceOf(p, sceneId, a), language: speaker(p, sceneId, a)?.voiceTune?.language });

export const missingAudio = (list: AudioClip[] | undefined) => (list ?? []).filter((a) => !a.url && a.kind !== "music" && a.text.trim());

export async function recordAudio(projectId: string, sceneId: string, ids: string[], on: { step: (n: number) => void; stopped: () => boolean }): Promise<number> {
  let made = 0;
  for (const id of ids) {
    if (on.stopped()) break;
    const p = useProjects.getState().projects[projectId];
    const a = p?.film?.scenes.find((s) => s.id === sceneId)?.anim.audio?.find((x) => x.id === id);
    if (!p || !a) continue;
    on.step(made);
    const body = { kind: "sfx", text: a.kind === "ambience" ? `${a.text}, steady background, seamless loop` : a.text, seconds: a.kind === "ambience" ? 20 : Math.min(22, Math.max(0.5, Math.round(a.dur * 10) / 10)) };
    const url = a.kind === "voice" ? await speakLine({ text: a.text, delivery: a.delivery, voice: voiceOf(p, sceneId, a), tune: speaker(p, sceneId, a)?.voiceTune }) : (await api<{ url: string }>("/api/ai/audio", body)).url;
    const secs = a.kind === "voice" ? (await load(url))?.duration : undefined;
    useProjects.getState().updateScene(projectId, sceneId, (s) => {
      const x = s.anim.audio?.find((y) => y.id === id);
      // The words were changed while it was being recorded: it no longer fits.
      if (!x || x.text !== a.text) return;
      x.url = url;
      if (secs) fitLine(s.anim, id, Math.round(secs * 100) / 100);
    }, { track: false });
    made++;
  }
  return made;
}
export const tooMany = (e: unknown) => e instanceof ApiError && e.status === 429;
