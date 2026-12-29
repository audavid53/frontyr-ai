// Undo and redo for one project (pure; the store keeps one of these per open project, in memory).
// Snapshots are the store's own immutable project objects, so a step costs a reference, not a copy.
import { stageIndex, unlockedIndex } from "./stages";
import type { Film } from "./film/types";
import { PHASES, type Project } from "./types";

export interface History {
  past: Project[];
  future: Project[];
  /** When the last step was recorded: changes closer together than MERGE_MS are one step (typing, a slider drag). */
  at: number;
}

export const HISTORY_LIMIT = 60;
export const MERGE_MS = 600;

export const emptyHistory = (): History => ({ past: [], future: [], at: 0 });

/** Record `before` as the state to go back to. */
export function record(h: History, before: Project, now: number): History {
  const merge = h.past.length > 0 && now - h.at < MERGE_MS;
  return { past: merge ? h.past : [...h.past, before].slice(-HISTORY_LIMIT), future: [], at: now };
}

/**
 * A snapshot put back over the current project. Navigation and paid renders are not edits, so they
 * stay as they are now; if the snapshot locks the current stage, the user lands on the last open one.
 */
export function restore(snapshot: Project, current: Project): Project {
  const kept = new Set(current.render.segments.map((s) => s.id));
  const p: Project = {
    ...snapshot,
    phase: current.phase,
    render: { ...snapshot.render, segments: [...current.render.segments, ...snapshot.render.segments.filter((s) => !kept.has(s.id))] },
  };
  if (snapshot.film && current.film) p.film = keepPaid(snapshot.film, current.film);
  const open = unlockedIndex(p);
  if (stageIndex(p.phase) > open) p.phase = PHASES[open].id;
  return p;
}

/** Where you are in the film is not an edit, and what was paid for stays: takes, and recordings of the same words. */
function keepPaid(old: Film, now: Film): Film {
  const by = new Map(now.scenes.map((s) => [s.id, s]));
  return {
    ...old,
    step: now.step,
    scenes: old.scenes.map((s) => {
      const c = by.get(s.id);
      if (!c || c === s) return s;
      const takes = [...(c.takes ?? []), ...(s.takes ?? []).filter((t) => !c.takes?.some((x) => x.id === t.id))];
      const made = new Map((c.anim.audio ?? []).filter((a) => a.url).map((a) => [a.id, a]));
      const audio = s.anim.audio?.map((a) => {
        const m = !a.url ? made.get(a.id) : undefined;
        return m && m.text === a.text && m.voice === a.voice ? { ...a, url: m.url } : a;
      });
      return { ...s, picked: c.picked, ...(takes.length ? { takes } : {}), anim: audio ? { ...s.anim, audio } : s.anim };
    }),
  };
}

export function undo(h: History, current: Project): { history: History; project: Project } | null {
  const snapshot = h.past.at(-1);
  if (!snapshot) return null;
  return { history: { past: h.past.slice(0, -1), future: [current, ...h.future], at: 0 }, project: restore(snapshot, current) };
}

export function redo(h: History, current: Project): { history: History; project: Project } | null {
  const [snapshot, ...rest] = h.future;
  if (!snapshot) return null;
  return { history: { past: [...h.past, current], future: rest, at: 0 }, project: restore(snapshot, current) };
}
