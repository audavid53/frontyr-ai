"use client";
// Draft voices: until a line is recorded, Kokoro can read it on the user's own machine. Free, better than the browser's
// voice, and part of a recording of the scene. It costs a download of about 100 MB, so somebody has to ask for it; the
// browser keeps the files after that. English only.
import { create } from "zustand";
import { ELEVEN_VOICES } from "./voices";

/** Kokoro's better voices, by the stock voice they stand in for, so a draft is at least the same kind of person. */
const STANDS_FOR: Record<(typeof ELEVEN_VOICES)[number]["name"], string> = {
  George: "bm_george", Rachel: "af_heart", Sarah: "af_bella", Adam: "am_michael", Antoni: "am_fenrir",
  Josh: "am_puck", Elli: "af_aoede", Domi: "af_kore", Arnold: "bm_fable", Sam: "am_echo",
};
const ALL = Object.values(STANDS_FOR);

/** One's own voice has no stand-in, so it gets one of the ten and keeps it. */
export function draftVoice(voice: string): string {
  const stock = ELEVEN_VOICES.find((v) => v.id === voice);
  if (stock) return STANDS_FOR[stock.name];
  let n = 0;
  for (const c of voice) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return ALL[n % ALL.length];
}
export const canDraft = (language: string | undefined) => !language || language.startsWith("en");

const KEY = "frontyr-draft-voices";
const remembered = () => {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
};
const remember = (on: boolean) => {
  try {
    if (on) localStorage.setItem(KEY, "on");
    else localStorage.removeItem(KEY);
  } catch {
    /* private window: it is asked for again next time */
  }
};

type State = "off" | "loading" | "ready" | "failed";
export const useDraftVoice = create<{ state: State; progress: number }>(() => ({ state: "off", progress: 0 }));

type Made = { samples: Float32Array<ArrayBuffer>; rate: number };
let worker: Worker | null = null;
let count = 0;
const waiting = new Map<number, (m: Made | null) => void>();
const made = new Map<string, Promise<Made | null>>();

function close(state: State) {
  worker?.terminate();
  worker = null;
  for (const done of waiting.values()) done(null);
  waiting.clear();
  made.clear();
  useDraftVoice.setState({ state, progress: 0 });
}

export function startDrafts() {
  if (worker) return;
  useDraftVoice.setState({ state: "loading", progress: 0 });
  worker = new Worker("/voice/worker.js", { type: "module" });
  worker.onerror = () => close("failed");
  worker.onmessage = (e: MessageEvent<{ progress?: number; ready?: true; failed?: string; id?: number; samples?: Float32Array<ArrayBuffer>; rate?: number }>) => {
    const m = e.data;
    if (m.progress !== undefined) useDraftVoice.setState({ progress: m.progress });
    else if (m.ready) (remember(true), useDraftVoice.setState({ state: "ready", progress: 1 }));
    else if (m.failed) close("failed");
    else if (m.id !== undefined) {
      waiting.get(m.id)?.(m.samples ? { samples: m.samples, rate: m.rate ?? 24000 } : null);
      waiting.delete(m.id);
    }
  };
}
export function stopDrafts() {
  remember(false);
  close("off");
}
/** Somebody who asked for draft voices before has the files already. */
export function resumeDrafts() {
  if (!worker && useDraftVoice.getState().state === "off" && remembered()) startDrafts();
}

export const draftKey = (text: string, voice: string) => `${draftVoice(voice)}|${text.trim()}`;
/** The line as sound, made once. Null when it cannot be made. */
export function draft(text: string, voice: string): Promise<Made | null> {
  const key = draftKey(text, voice);
  const have = made.get(key);
  if (have) return have;
  const w = worker;
  if (!w || !text.trim()) return Promise.resolve(null);
  const p = new Promise<Made | null>((ok) => {
    const id = ++count;
    waiting.set(id, ok);
    w.postMessage({ id, text: text.trim(), voice: draftVoice(voice) });
  });
  made.set(key, p);
  return p;
}
