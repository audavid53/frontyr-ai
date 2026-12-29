// The static animatic: a beat that has no motion yet is shown as the one or two drawings that tell it. The beats are
// real, with their travel and their physics; only the clock of whoever performs them is stopped at the telling moment.
import { phases } from "./engine";
import { moveOf } from "./moves";
import type { AnimDoc, Beat } from "./types";

/** Longer than this, a beat gets a second drawing: where it ends. */
const TWO = 1.1;

/** The drawings of a held beat, as moments of the beat and how long each is shown, in seconds from its start. */
export function drawings(b: Beat): { from: number; at: number }[] {
  const p = phases(b);
  const done = p.antic + p.action;
  const m = moveOf(b.move);
  const telling = m.region !== "body" && m.region !== "prop" ? p.antic + p.action * 0.5 : p.antic + p.action * (m.airborne || b.rig?.air ? 0.45 : m.gait ? 0.4 : 0.92);
  return p.dur > TWO && m.region !== "voice" ? [{ from: 0, at: telling }, { from: Math.min(done, p.dur * 0.6), at: p.dur }] : [{ from: 0, at: telling }];
}

export const isHeld = (doc: Pick<AnimDoc, "hold">, b: Pick<Beat, "held">) => !!doc.hold || !!b.held;

/** Everything that moves an element: its own beats, and for an object also those of whoever handles it. */
function moving(doc: Pick<AnimDoc, "beats"> & Partial<Pick<AnimDoc, "elements">>, el: string): (b: Beat) => boolean {
  const e = doc.elements?.find((x) => x.id === el);
  if (e?.kind !== "prop") return (b) => b.el === el;
  return (b) => b.el === el || b.rig?.touch?.with === el || b.el === e.attach?.to;
}

/** The moment an element is drawn at: its own time, or the drawing that is being held. */
export function heldTime(doc: Pick<AnimDoc, "beats" | "hold"> & Partial<Pick<AnimDoc, "elements">>, t: number, el: string): number {
  if (!doc.hold && !doc.beats.some((b) => b.held)) return t;
  const mine = moving(doc, el);
  let on: Beat | undefined;
  for (const b of doc.beats) if (b.start <= t + 1e-6 && mine(b) && (!on || b.start > on.start || (b.start === on.start && b.dur < on.dur))) on = b;
  if (!on || !isHeld(doc, on)) return t;
  // Words over an action that is still going show the action, at the moment of the words.
  const past = t - on.start;
  let at = 0;
  for (const d of drawings(on)) if (d.from <= past + 1e-6) at = d.at;
  return on.start + at;
}
