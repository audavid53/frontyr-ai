"use client";
// Plays the sounds of the open scene along with the clock: recordings when there are any, otherwise the stand-ins the app
// makes itself, and a draft voice or the browser's own for lines. Everything but the browser's voice also goes into a
// recording of the scene.
import { useEffect, useRef } from "react";
import { clipStart, type AnimDoc, type AudioClip } from "@/lib/beats/types";
import { foley, isFoley, isLoop, RATE } from "@/lib/film/foley";
import { foleyFor, STRIDE } from "@/lib/film/sounds";
import { canDraft, draft, draftKey, resumeDrafts, useDraftVoice } from "@/lib/draft-voice";
import { usePlayer } from "@/components/beats/state";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let tape: MediaStreamAudioDestinationNode | null = null;
function audio(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(ctx.destination);
    tape = ctx.createMediaStreamDestination();
    master.connect(tape);
  }
  return ctx;
}
/** The sound of the scene as a track for a recorder. */
export async function soundForRecording(): Promise<MediaStreamTrack[]> {
  const a = audio();
  await a?.resume().catch(() => {});
  return tape?.stream.getAudioTracks() ?? [];
}

const buffers = new Map<string, AudioBuffer | null | "loading">();
/** A recording, ready to play. Null when it cannot be read. */
export async function load(url: string): Promise<AudioBuffer | null> {
  const a = audio();
  const have = buffers.get(url);
  if (!a || (have && have !== "loading")) return (have as AudioBuffer) ?? null;
  buffers.set(url, "loading");
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const b = await a.decodeAudioData(await r.arrayBuffer());
    buffers.set(url, b);
    return b;
  } catch {
    buffers.set(url, null);
    return null;
  }
}
function standIn(a: AudioContext, clip: AudioClip, stride: number): AudioBuffer | null {
  const id = isFoley(clip.builtin) ? clip.builtin : foleyFor(clip.text);
  if (!id || clip.kind === "voice" || clip.kind === "music") return null;
  const key = `${id}|${isLoop(id) ? "loop" : clip.dur.toFixed(2)}|${stride}`;
  let b = buffers.get(key) as AudioBuffer | undefined;
  if (!b) {
    const data = foley(id, isLoop(id) ? 1e9 : clip.dur, stride);
    b = a.createBuffer(1, data.length, RATE);
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    buffers.set(key, b);
  }
  return b;
}

/** Who says a line: the voice it will be recorded in, and the language. */
export type Speaks = (clip: AudioClip) => { voice: string; language?: string };
const draftOf = (clip: AudioClip, speaks: Speaks) => (clip.kind === "voice" && !clip.url && canDraft(speaks(clip).language) ? `draft|${draftKey(clip.text, speaks(clip).voice)}` : "");
/** A draft of the line, when draft voices are on. */
async function makeDraft(clip: AudioClip, speaks: Speaks): Promise<void> {
  const key = draftOf(clip, speaks);
  const a = audio();
  if (!a || !key || buffers.get(key) || useDraftVoice.getState().state !== "ready") return;
  const m = await draft(clip.text, speaks(clip).voice);
  if (!m?.samples.length || buffers.get(key)) return;
  const b = a.createBuffer(1, m.samples.length, m.rate);
  b.copyToChannel(m.samples, 0);
  buffers.set(key, b);
}

const strideOf = (doc: AnimDoc, clip: AudioClip) => STRIDE[doc.beats.find((b) => b.id === clip.tie)?.move ?? ""] ?? 0;
type Playing = { stop: () => void };

function begin(doc: AnimDoc, clip: AudioClip, into: number, speaks: Speaks): Playing | null {
  const a = audio();
  if (!a || !master) return null;
  const got = clip.url ? buffers.get(clip.url) : undefined;
  const buffer = got && got !== "loading" ? got : clip.url && got === undefined ? (void load(clip.url), null) : ((useDraftVoice.getState().state === "ready" ? (buffers.get(draftOf(clip, speaks)) as AudioBuffer | undefined) : undefined) ?? standIn(a, clip, strideOf(doc, clip)));
  if (!buffer) return clip.kind === "voice" && !clip.url ? say(doc, clip, into) : null;
  const loops = clip.kind === "ambience" || (clip.kind === "music" && buffer.duration < clip.dur);
  if (!loops && into >= buffer.duration) return null;
  const node = a.createBufferSource();
  const gain = a.createGain();
  node.buffer = buffer;
  node.loop = loops;
  gain.gain.value = clip.volume;
  node.connect(gain).connect(master);
  node.start(0, loops ? into % buffer.duration : into);
  return {
    stop: () => {
      gain.gain.setTargetAtTime(0, a.currentTime, 0.015);
      node.stop(a.currentTime + 0.08);
    },
  };
}
/** The browser reads the line, one voice per character. It cannot join in the middle, so it only starts near the beginning. */
function say(doc: AnimDoc, clip: AudioClip, into: number): Playing | null {
  if (typeof speechSynthesis === "undefined" || into > 0.35) return null;
  const u = new SpeechSynthesisUtterance(clip.text);
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const n = Math.max(0, doc.elements.findIndex((e) => e.id === clip.who));
  if (voices.length) u.voice = voices[(n * 3) % voices.length];
  u.pitch = 0.8 + ((n * 0.35) % 0.8);
  u.rate = 1.05;
  u.volume = clip.volume;
  speechSynthesis.speak(u);
  return { stop: () => speechSynthesis.cancel() };
}

/** One sound by itself, to hear what it is. */
let sample: Playing | null = null;
export async function listen(doc: AnimDoc, clip: AudioClip, speaks: Speaks): Promise<void> {
  sample?.stop();
  await audio()?.resume().catch(() => {});
  if (clip.url) await load(clip.url);
  else await makeDraft(clip, speaks);
  sample = begin(doc, clip, 0, speaks);
  const mine = sample;
  if (clip.kind === "ambience" || clip.kind === "music") setTimeout(() => mine === sample && sample?.stop(), 5000);
}

export function SoundTrack({ doc, speaks }: { doc: AnimDoc; speaks: Speaks }) {
  const now = useRef(doc);
  const who = useRef(speaks);
  const drafts = useDraftVoice((s) => s.state) === "ready";
  useEffect(() => resumeDrafts(), []);
  useEffect(() => {
    who.current = speaks;
    // Made ahead of time, so the scene plays without waiting. The pause keeps a line that is being dragged from asking each time.
    if (!drafts) return;
    const id = setTimeout(() => { for (const a of doc.audio ?? []) void makeDraft(a, speaks); }, 400);
    return () => clearTimeout(id);
  }, [doc, speaks, drafts]);
  const on = useRef(new Map<string, Playing>());
  useEffect(() => {
    now.current = doc;
    for (const a of doc.audio ?? []) if (a.url && !buffers.has(a.url)) void load(a.url);
    // A sound that was changed while it plays starts over with the change.
    for (const [id, p] of on.current) if (!doc.audio?.some((a) => a.id === id)) (p.stop(), on.current.delete(id));
  }, [doc]);
  useEffect(() => {
    const playing = on.current;
    const quiet = () => {
      for (const p of playing.values()) p.stop();
      playing.clear();
    };
    let last = -1;
    const stop = usePlayer.subscribe((s, was) => {
      if (!s.playing || s.muted) {
        last = -1;
        return playing.size ? quiet() : undefined;
      }
      if (!was.playing) void audio()?.resume().catch(() => {});
      // A jump, or the loop coming round.
      if (last >= 0 && (s.t < last || s.t > last + 0.35)) quiet();
      const from = last < 0 ? s.t : last;
      last = s.t;
      const doc = now.current;
      for (const a of doc.audio ?? []) {
        const t0 = clipStart(doc, a);
        const inside = s.t >= t0 && s.t < t0 + a.dur;
        if (inside && !playing.has(a.id)) {
          const p = begin(doc, a, Math.max(0, s.t - t0), who.current);
          playing.set(a.id, p ?? { stop: () => {} });
        } else if (!inside && playing.has(a.id) && (a.kind === "ambience" || a.kind === "music" || s.t < from)) (playing.get(a.id)!.stop(), playing.delete(a.id));
        else if (!inside) playing.delete(a.id);
      }
    });
    return () => {
      stop();
      quiet();
    };
  }, []);
  return null;
}
