// Making elements, beats and shots with sensible values already in them.
import { uid } from "@/lib/utils";
import type { Vec3 } from "@/lib/types";
import { heldTime } from "./hold";
import { moveOf } from "./moves";
import { docEnd, STYLES, type AnimDoc, type AnimElement, type Beat, type Shot } from "./types";

export const ELEMENT_COLORS = ["#ff7a59", "#3ba7f5", "#8b6cf6", "#ffb020", "#16b8a6", "#f25ca2", "#7ab82b", "#ff9f1c"];

export function makeElement(e: Partial<AnimElement> & Pick<AnimElement, "kind" | "name">): AnimElement {
  return { id: uid("el"), color: "#ff7a59", accent: "#f3c9a5", height: 1.7, build: "average", hair: e.kind === "character" ? "tuft" : "none", cloth: e.kind === "character" ? "outfit" : "none", shape: "box", size: [0.5, 0.5, 0.5], pos: [0, 0, 0], facing: 0, ...e };
}

export function makeBeat(el: string, moveId: string, start: number, over: Partial<Beat> = {}): Beat {
  const m = moveOf(moveId);
  return {
    id: uid("b"),
    el,
    move: m.id,
    text: "",
    label: m.label,
    start: Math.max(0, start),
    dur: m.dur,
    antic: { secs: m.antic, text: m.words.antic },
    action: `${m.words.action}.`,
    settle: { secs: m.settle, text: m.words.settle },
    path: { shape: m.path, to: [...m.to] as Vec3, height: m.height, bend: 0 },
    spacing: m.spacing,
    weight: 0.5,
    driver: m.driver,
    force: m.words.force,
    secondary: { amount: 0.6, text: "Head and hands arrive after the hips; hair and cloth swing past and settle." },
    intent: "neutral",
    feeling: 0.7,
    ...(m.region === "prop" || m.region === "voice" ? {} : { arc: 0.6 }),
    ...(m.id === "talk" ? { speech: { line: "", energy: 0.5 } } : {}),
    ...over,
  };
}

export function makeShot(doc: Pick<AnimDoc, "shots">, start: number, dur: number, on: string[], over: Partial<Shot> = {}): Shot {
  return { id: uid("s"), name: `Shot ${doc.shots.length + 1}`, start, dur, rule: "thirds", size: "full", on, camera: { pos: [0, 1.5, 7], target: [0, 1, 0], fov: 28 }, follow: 0, marks: {}, ...over };
}

export const shotAt = (doc: Pick<AnimDoc, "shots">, t: number): Shot | undefined => doc.shots.filter((s) => t >= s.start - 1e-6 && t < s.start + s.dur).at(-1) ?? undefined;
/** The shot playing now, or the nearest one before (its framing holds until the next). */
export const heldShot = (doc: Pick<AnimDoc, "shots">, t: number): Shot | undefined => shotAt(doc, t) ?? [...doc.shots].filter((s) => s.start <= t).sort((a, b) => a.start - b.start).at(-1) ?? doc.shots[0];
/** The moment the drawing on screen belongs to. On twos, a pose holds until the next drawing; a cut always starts a new one. */
export function drawnAt(doc: Pick<AnimDoc, "shots" | "style"> & Partial<Pick<AnimDoc, "beats" | "elements" | "hold">>, t: number, el?: string): number {
  if (el && doc.beats) {
    const held = heldTime({ ...doc, beats: doc.beats }, t, el);
    if (held !== t) return held;
  }
  const own = el ? doc.beats?.find((b) => b.on && b.el === el && t >= b.start && t < b.start + b.dur)?.on : undefined;
  const steps = own ? 24 / own : STYLES[doc.style].steps;
  if (!steps) return t;
  return Math.min(t, Math.max(Math.floor(t * steps + 1e-6) / steps, shotAt(doc, t)?.start ?? 0));
}
/** The last shot runs on until the last beat has settled, so new action is never played after the picture ends. */
export function coverBeats(doc: AnimDoc): void {
  const last = [...doc.shots].sort((a, b) => a.start - b.start).at(-1);
  const end = docEnd({ ...doc, shots: [] });
  if (last && last.start + last.dur < end) last.dur = Math.round((end + 0.4 - last.start) * 24) / 24;
}
