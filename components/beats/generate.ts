"use client";
// Words in, beats out: the AI beat writer when the server has a key, the built-in reader when it does not
// or when the call fails. Either way the beats land on the timeline as ordinary, editable beats.
import { api } from "@/lib/api";
import { keepLocked, readBeats } from "@/lib/beats/direct";
import type { AnimDoc, Beat } from "@/lib/beats/types";
import { beatWords } from "@/lib/beats/words";

export interface Written {
  beats: Beat[];
  /** The built-in reader wrote them. */
  offline: boolean;
  problem?: string;
}

export async function writeBeats(doc: AnimDoc, text: string, who: string, start: number, rewrite?: Beat): Promise<Written> {
  const name = (id: string) => doc.elements.find((e) => e.id === id)?.name ?? id;
  const near = doc.beats.filter((b) => b.id !== rewrite?.id && Math.abs(b.start - start) < 12).sort((a, b) => a.start - b.start).slice(0, 14);
  let problem: string | undefined;
  try {
    const r = await api<{ offline: boolean; data: Beat[] }>("/api/ai/beats", {
      text,
      start,
      style: doc.style,
      who,
      elements: doc.elements.filter((e) => e.shape !== "tree" || e.kind === "character").slice(0, 60).map((e) => ({ id: e.id, kind: e.kind, name: e.name.slice(0, 80), height: e.kind === "character" ? e.height : e.size[1], build: e.build, at: e.pos, facing: e.facing })),
      around: near.map((b) => beatWords(b, name(b.el))).join("\n").slice(0, 12_000),
      ...(rewrite ? { rewrite: beatWords(rewrite, name(rewrite.el)).slice(0, 4000) } : {}),
    });
    if (!r.offline && r.data.length) return { beats: r.data, offline: false };
    if (!r.offline) problem = "The AI found no action it could place";
  } catch (e) {
    problem = e instanceof Error ? e.message : "The AI did not answer";
  }
  return { beats: readBeats(text, doc, who, start), offline: true, problem };
}

/** One beat written again from its words. Locked layers stay exactly as they are. */
export async function rewriteBeat(doc: AnimDoc, b: Beat, text: string): Promise<{ beat: Beat | null; offline: boolean; problem?: string }> {
  const r = await writeBeats(doc, text, b.el, b.start, b);
  const next = r.beats.find((x) => x.el === b.el);
  // The words may not say how it ends: the same move then keeps the ending it had.
  if (next && next.move === b.move && !next.settle.pose) next.settle = { ...next.settle, pose: b.settle.pose };
  return { beat: next ? keepLocked(b, { ...next, text, start: b.start, catchBy: next.catchBy ?? b.catchBy }) : null, offline: r.offline, problem: r.problem };
}
