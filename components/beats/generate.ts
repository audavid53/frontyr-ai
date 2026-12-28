"use client";
// Words in, beats out. The AI is shown the scene (where everything is, and a picture of the shot), draws the
// motion, and gets one chance to correct what the motion check found. Without a key, or when the call fails,
// the built-in reader writes the beats. Either way they land on the timeline as ordinary, editable beats.
import { api } from "@/lib/api";
import { critique, tidy } from "@/lib/beats/critique";
import { closest, referenceWords } from "@/lib/beats/library";
import { actOut, keepLocked, readBeats } from "@/lib/beats/direct";
import { isAction } from "@/lib/beats/actions";
import { compile } from "@/lib/beats/engine";
import { sceneWords } from "@/lib/beats/scene-words";
import type { AnimDoc, Beat } from "@/lib/beats/types";
import { beatWords } from "@/lib/beats/words";
import type { Environment } from "@/lib/types";
import { usePlayer, useView } from "./state";

export interface Written {
  beats: Beat[];
  /** The built-in reader wrote them. */
  offline: boolean;
  problem?: string;
  /** What the check found first, and what is left after the correction. */
  found?: number;
  left?: number;
}
export interface Stage {
  aspect: number;
  env?: Pick<Environment, "name" | "objects">;
  /** Show a document on the stage without storing it, so it can be photographed. */
  show?: (doc: AnimDoc | null) => void;
  step?: (what: string) => void;
}

const stage = () => document.querySelector<HTMLCanvasElement>("[data-stage] canvas");
const painted = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));

/** Frames of the stage at these times, as one small picture. Null when the page cannot draw it. */
async function photograph(times: number[]): Promise<string | null> {
  const player = usePlayer.getState();
  const back = player.t;
  // The shot as the audience sees it: no arcs drawn over it, no turned view.
  const { camera, orbit, arcs, look, reference, set } = useView.getState();
  set({ camera: "shot", orbit: false, arcs: false, look: "body", reference: false });
  try {
    player.play(false);
    const cols = times.length > 1 ? 3 : 1;
    const W = times.length > 1 ? 384 : 768;
    const sheet = document.createElement("canvas");
    const g = sheet.getContext("2d");
    const src = stage();
    if (!src?.width || !g) return null;
    const h = Math.round((W * src.height) / src.width);
    sheet.width = W * cols;
    sheet.height = h * Math.ceil(times.length / cols);
    for (const [i, t] of times.entries()) {
      usePlayer.getState().seek(t);
      await painted();
      const now = stage();
      if (!now) return null;
      g.drawImage(now, (i % cols) * W, Math.floor(i / cols) * h, W, h);
    }
    return sheet.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  } finally {
    usePlayer.getState().seek(back);
    set({ camera, orbit, arcs, look, reference });
  }
}

const withBeats = (doc: AnimDoc, beats: Beat[], replaced?: string): AnimDoc => ({ ...doc, beats: [...doc.beats.filter((b) => b.id !== replaced), ...beats] });
/** Physical actions get their physics: strength for the job, timing, and what follows on moves along. */
const actAll = (doc: AnimDoc, beats: Beat[]) => {
  if (!beats.some((b) => b.rig || (isAction(b.move) && !b.poses))) return beats;
  const words = new Map(beats.map((b) => [b.id, b.text]));
  return actOut(doc, beats.map((b) => ({ ...b, text: `${b.label}. ${b.action}` }))).map((b) => ({ ...b, text: words.get(b.id) ?? b.text }));
};
const notesOn = (doc: AnimDoc, beats: Beat[], aspect: number) => {
  const c = compile(doc);
  return beats.flatMap((b) => critique(c, b, aspect).map((n) => `${b.label}, second ${n.t.toFixed(2)}: ${n.text}`)).slice(0, 24);
};
/** The motion as the AI wrote it, without the parts it has no use for. */
const asWritten = (beats: Beat[]) => JSON.stringify(beats.map(({ el, label, start, dur, antic, settle, move, poses, rig, on, path, turn, speech, intent, face, weight, spacing, arc, secondary, reading }) => ({ el, label, start, dur, antic: antic.secs, settle: settle.secs, move: rig ? "rig" : move, rig, drawings: on, reading, poses: poses?.map((p) => ({ ...p, id: undefined, at: Math.round(p.t * dur * 100) / 100, t: undefined })), path: poses || rig ? undefined : path, turn, speech, intent, face, weight, spacing: poses || rig ? undefined : spacing, arc, secondaryAmount: secondary.amount })));

export async function writeBeats(doc: AnimDoc, text: string, who: string, start: number, on: Stage, rewrite?: Beat): Promise<Written> {
  const name = (id: string) => doc.elements.find((e) => e.id === id)?.name ?? id;
  const near = doc.beats.filter((b) => b.id !== rewrite?.id && Math.abs(b.start - start) < 12).sort((a, b) => a.start - b.start).slice(0, 14);
  const base = rewrite ? withBeats(doc, [], rewrite.id) : doc;
  let problem: string | undefined;
  try {
    const ask = {
      text,
      start,
      style: doc.style,
      who,
      elements: doc.elements.filter((e) => e.shape !== "tree" || e.kind === "character").slice(0, 60).map((e) => ({ id: e.id, kind: e.kind, name: e.name.slice(0, 80), height: e.kind === "character" ? e.height : e.size[1], build: e.build, ...(e.manner ? { manner: e.manner } : {}), at: e.pos, facing: e.facing })),
      scene: sceneWords(compile(base), who, start, on.aspect, on.env).slice(0, 16_000),
      references: closest(`${text} ${doc.elements.find((e) => e.id === who)?.manner ?? ""}`, doc.references).map(referenceWords).join("\n").slice(0, 4000),
      around: near.map((b) => beatWords(b, name(b.el))).join("\n").slice(0, 12_000),
      ...(rewrite ? { rewrite: beatWords(rewrite, name(rewrite.el)).slice(0, 4000) } : {}),
    };
    on.step?.("Studying the scene");
    const view = await photograph([start]);
    on.step?.("Drawing the poses");
    const r = await api<{ offline: boolean; data: Beat[] }>("/api/ai/beats", { ...ask, pictures: view ? [view] : [] });
    if (!r.offline && r.data.length) {
      // Simple faults are put right here: contacts, floor, reach, arcs, lag. Only what is left goes back to the AI.
      const fix = (beats: Beat[]) => {
        const c = compile(withBeats(base, beats));
        return beats.map((b) => tidy(b, critique(c, b, on.aspect)));
      };
      const drawn = actAll(base, r.data);
      const found = notesOn(withBeats(base, drawn), drawn, on.aspect).length;
      const first = found ? fix(drawn) : drawn;
      const notes = notesOn(withBeats(base, first), first, on.aspect);
      if (notes.length < 2) return { beats: first, offline: false, found, left: notes.length };
      // One redraw, with its own frames in front of it. The better of the two is kept.
      try {
        on.step?.("Redrawing the poses");
        const from = Math.min(...first.map((b) => b.start));
        const to = Math.max(...first.map((b) => b.start + b.dur));
        on.show?.(withBeats(base, first.map((b, i) => (rewrite && !i ? { ...b, id: rewrite.id } : b))));
        await painted();
        const sheet = await photograph(Array.from({ length: 9 }, (_, i) => from + ((to - from) * i) / 8));
        on.show?.(null);
        const again = await api<{ offline: boolean; data: Beat[] }>("/api/ai/beats", { ...ask, pictures: sheet ? [sheet] : [], fix: { beats: asWritten(first).slice(0, 120_000), notes: notes.map((n) => n.slice(0, 300)) } });
        const second = again.data.length ? fix(actAll(base, again.data)) : [];
        const left = second.length ? notesOn(withBeats(base, second), second, on.aspect).length : Infinity;
        if (left < notes.length) return { beats: second, offline: false, found, left };
      } catch {
        // The first pass stands.
      } finally {
        on.show?.(null);
      }
      return { beats: first, offline: false, found, left: notes.length };
    }
    if (!r.offline) problem = "The AI found no action it could place";
  } catch (e) {
    problem = e instanceof Error ? e.message : "The AI did not answer";
  }
  return { beats: actOut(base, readBeats(text, doc, who, start)), offline: true, problem };
}

/** One beat written again from its words. Locked layers stay exactly as they are. */
export async function rewriteBeat(doc: AnimDoc, b: Beat, text: string, on: Stage): Promise<Omit<Written, "beats"> & { beat: Beat | null; extra: Beat[] }> {
  const { beats, ...rest } = await writeBeats(doc, text, b.el, b.start, on, b);
  const mine = beats.filter((x) => x.el === b.el);
  // A walk up to the thing may come first. The action is what replaces the beat.
  const next = mine.find((x) => x.rig || x.poses) ?? mine[0];
  // The words may not say how it ends: the same move then keeps the ending it had.
  if (next && !next.poses && !next.rig && next.move === b.move && !next.settle.pose) next.settle = { ...next.settle, pose: b.settle.pose };
  // A line someone typed is never lost to a rewrite.
  if (next && !next.speech?.line && b.speech?.line) next.speech = b.speech;
  return { ...rest, beat: next ? keepLocked(b, { ...next, text, start: next.start, catchBy: next.catchBy ?? b.catchBy }) : null, extra: beats.filter((x) => x !== next) };
}

/** One pose of a beat drawn again from words. The others, and all the timing, stay as they are. */
export async function redrawPose(doc: AnimDoc, b: Beat, poseId: string, words: string, on: Stage): Promise<{ beat: Beat | null; problem?: string }> {
  const i = b.poses?.findIndex((p) => p.id === poseId) ?? -1;
  if (i < 0) return { beat: null };
  const old = b.poses![i];
  const at = Math.round(old.t * b.dur * 100) / 100;
  const { beats, offline, problem } = await writeBeats(doc, `Draw this beat again with every pose exactly as it is, except pose ${i + 1} ("${old.name}", at ${at} s). ${words.trim() ? `Change that pose like this: ${words.trim()}` : "Give that pose a stronger, clearer drawing that still leads into the next one."}\n\nThe beat now: ${asWritten([b])}`.slice(0, 3900), b.el, b.start, on, b);
  if (offline) return { beat: null, problem: problem ?? "Redrawing one pose needs an OpenAI key" };
  const next = beats.find((x) => x.el === b.el)?.poses;
  if (!next?.length) return { beat: null, problem: "The AI did not draw that pose" };
  // The drawing nearest in time takes the old one's place, and its timing.
  const best = next.length === b.poses!.length ? next[i] : next.reduce((a, p) => (Math.abs(p.t - old.t) < Math.abs(a.t - old.t) ? p : a));
  const poses = b.poses!.map((p, n) => (n === i ? { ...best, id: old.id, t: old.t, ease: old.ease, hold: old.hold } : p));
  return { beat: { ...b, poses } };
}
