"use client";
// Words in, beats out, in one pass. The AI is shown the scene (where everything is, and a picture of the shot) and writes
// everything that happens in it together: who acts, who answers, and what every object touches. Faults the motion check
// finds are put right here, at no cost. Without a key, or when the call fails,
// the built-in reader writes the beats. Either way they land on the timeline as ordinary, editable beats.
import { api } from "@/lib/api";
import { critique, tidy } from "@/lib/beats/critique";
import { closest, referenceWords } from "@/lib/beats/library";
import { actOut, keepLocked, readBeats } from "@/lib/beats/direct";
import { isAction } from "@/lib/beats/actions";
import { clashes, keepApart, onFloor, placesAt, setWords } from "@/lib/beats/contacts";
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
  env?: Pick<Environment, "name" | "objects" | "pieces">;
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
/** The motion as the AI wrote it, without the parts it has no use for. */
const asWritten = (beats: Beat[]) => JSON.stringify(beats.map(({ el, label, start, dur, antic, settle, move, poses, rig, on, path, turn, speech, intent, face, weight, spacing, arc, secondary, reading }) => ({ el, label, start, dur, antic: antic.secs, settle: settle.secs, move: rig ? "rig" : move, rig, drawings: on, reading, poses: poses?.map((p) => ({ ...p, id: undefined, at: Math.round(p.t * dur * 100) / 100, t: undefined })), path: poses || rig ? undefined : path, turn, speech, intent, face, weight, spacing: poses || rig ? undefined : spacing, arc, secondaryAmount: secondary.amount })));

/** What the AI is told about the stage, whatever is asked of it. */
function describe(base: AnimDoc, who: string, start: number, on: Stage, words: string) {
  const c = compile(base);
  const pieces = on.env?.pieces ?? [];
  return {
    c,
    ask: {
      start,
      style: base.style,
      who,
      elements: base.elements.filter((e) => e.shape !== "tree" || e.kind === "character").slice(0, 60).map((e) => ({ id: e.id, kind: e.kind, name: e.name.slice(0, 80), height: e.kind === "character" ? e.height : e.size[1], build: e.build, ...(e.manner ? { manner: e.manner } : {}), at: e.pos, facing: e.facing })),
      // Known pieces say where they are used; loose shapes only say where they are.
      scene: sceneWords(c, who, start, on.aspect, pieces.length ? undefined : on.env).slice(0, 16_000),
      set: setWords(pieces).slice(0, 12_000),
      references: closest(words, base.references).map(referenceWords).join("\n").slice(0, 4000),
    },
  };
}
/** The answer, held to the rules: physics, contacts, reach, arcs, and nobody inside anybody else. */
function settleDown(base: AnimDoc, data: Beat[], aspect: number) {
  const drawn = actAll(base, data);
  const c = compile(withBeats(base, drawn));
  const notes = new Map(drawn.map((b) => [b.id, critique(c, b, aspect)]));
  const found = [...notes.values()].reduce((n, x) => n + x.length, 0);
  const beats = keepApart(base, onFloor(base, found ? drawn.map((b) => tidy(b, notes.get(b.id)!)) : drawn));
  const after = compile(withBeats(base, beats));
  const [from, to] = [Math.min(...beats.map((b) => b.start)), Math.max(...beats.map((b) => b.start + b.dur))];
  return { beats, found, left: beats.reduce((n, b) => n + critique(after, b, aspect).length, 0) + clashes(after, from, to).length };
}

export async function writeBeats(doc: AnimDoc, text: string, who: string, start: number, on: Stage, rewrite?: Beat): Promise<Written> {
  const name = (id: string) => doc.elements.find((e) => e.id === id)?.name ?? id;
  const near = doc.beats.filter((b) => b.id !== rewrite?.id && Math.abs(b.start - start) < 12).sort((a, b) => a.start - b.start).slice(0, 14);
  const base = rewrite ? withBeats(doc, [], rewrite.id) : doc;
  let problem: string | undefined;
  try {
    on.step?.("Studying the scene");
    const { ask } = describe(base, who, start, on, `${text} ${doc.elements.find((e) => e.id === who)?.manner ?? ""}`);
    const view = await photograph([start]);
    on.step?.("Acting it out");
    const r = await api<{ offline: boolean; data: Beat[] }>("/api/ai/beats", { ...ask, text, around: near.map((b) => beatWords(b, name(b.el))).join("\n").slice(0, 12_000), ...(rewrite ? { rewrite: beatWords(rewrite, name(rewrite.el)).slice(0, 4000) } : {}), pictures: view ? [view] : [] });
    if (!r.offline && r.data.length) return { ...settleDown(base, r.data, on.aspect), offline: false };
    if (!r.offline) problem = "The AI found no action it could place";
  } catch (e) {
    problem = e instanceof Error ? e.message : "The AI did not answer";
  }
  return { beats: actOut(base, readBeats(text, doc, who, start)), offline: true, problem };
}

/** The beats that are written together: everything that starts in one shot, and whatever overlaps it. */
export function shotGroups(doc: AnimDoc, beats: Beat[]): Beat[][] {
  const shotOf = (t: number) => doc.shots.findIndex((s) => t >= s.start - 0.02 && t < s.start + s.dur - 0.02);
  const isProp = (b: Beat) => doc.elements.find((e) => e.id === b.el)?.kind === "prop";
  const out: Beat[][] = [];
  let end = -1;
  let shot = -2;
  for (const b of [...beats].sort((a, c) => a.start - c.start || Number(isProp(a)) - Number(isProp(c)))) {
    const g = out.at(-1);
    const n = shotOf(b.start);
    if (g && g.length < 16 && (n === shot || b.start < end - 0.05)) g.push(b);
    else (out.push([b]), (shot = n), (end = 0));
    // A ball in play for the whole scene does not tie all its shots together.
    if (!isProp(b)) end = Math.max(end, b.start + b.dur);
  }
  return out;
}

/** Everything one shot shows, written in one go. Beats keep their ids where they can, so sounds and cuts stay with them. */
export async function writeShot(doc: AnimDoc, group: Beat[], on: Stage, view?: string | null): Promise<Written> {
  const ids = new Set(group.map((b) => b.id));
  const base: AnimDoc = { ...doc, beats: doc.beats.filter((b) => !ids.has(b.id)) };
  const name = (id: string) => doc.elements.find((e) => e.id === id)?.name ?? id;
  const start = Math.min(...group.map((b) => b.start));
  const lead = group.find((b) => doc.elements.find((e) => e.id === b.el)?.kind === "character") ?? group[0];
  const words = group.map((b) => `${name(b.el)}: ${b.text || b.label}`).join("\n");
  try {
    const { c, ask } = describe(base, lead.el, start, on, words);
    const near = base.beats.filter((b) => Math.abs(b.start - start) < 8).sort((a, b) => a.start - b.start).slice(0, 10);
    const r = await api<{ offline: boolean; data: Beat[] }>("/api/ai/beats", {
      ...ask, text: words.slice(0, 4000), around: near.map((b) => beatWords(b, name(b.el))).join("\n").slice(0, 12_000), pictures: view ? [view] : [],
      shot: { beats: group.slice(0, 24).map((b) => ({ el: b.el, start: b.start, dur: b.dur, text: (b.speech?.line ? `says “${b.speech.line}”. ${b.text}` : b.text || b.label).slice(0, 1000) })), places: placesAt(c, start).slice(0, 8000) },
    });
    if (r.offline) return { beats: [], offline: true };
    if (!r.data.length) return { beats: [], offline: true, problem: "The AI found no action it could place" };
    const { beats, ...rest } = settleDown(base, r.data, on.aspect);
    const left = [...group];
    const kept = beats.map((b) => {
      const same = left.filter((x) => x.el === b.el).sort((x, y) => Math.abs(x.start - b.start) - Math.abs(y.start - b.start))[0];
      if (!same) return { ...b, from: group[0].from };
      left.splice(left.indexOf(same), 1);
      return { ...keepLocked(same, { ...b, text: same.text || b.text, speech: b.speech?.line ? b.speech : same.speech ?? b.speech }), from: same.from };
    });
    // A line somebody has to say is never lost, and neither is a ball that was in play.
    return { ...rest, beats: [...kept, ...left.filter((x) => x.speech?.line || x.touches).map((x) => ({ ...x, held: undefined }))], offline: false };
  } catch (e) {
    return { beats: [], offline: true, problem: e instanceof Error ? e.message : "The AI did not answer" };
  }
}
/** A picture of the stage at this moment, for the request that comes later. */
export const viewAt = (t: number) => photograph([t]);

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
