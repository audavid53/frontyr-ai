// The storyboard: a drawn frame for each spot of a scene that carries the story. It starts from the animatic, so the frame
// has the shot's own camera and staging, and is painted over with the real characters and place.
import { isForce } from "@/lib/beats/actions";
import { phases } from "@/lib/beats/engine";
import { moveOf } from "@/lib/beats/moves";
import type { AnimDoc, Beat, Shot } from "@/lib/beats/types";
import type { Project } from "@/lib/types";
import { picturesFor, stretchKey, type Picture } from "./render";
import type { Board, FilmScene } from "./types";

const r = (n: number) => Math.round(n * 1000) / 1000;
/** The drawing everybody remembers of a beat: the top of a jump, the hit, the middle of a line. */
function peak(b: Beat): number {
  const p = phases(b);
  return b.start + p.antic + p.action * (isForce(b) || moveOf(b.move).impact || moveOf(b.move).airborne ? 0.55 : 0.6);
}
const weight = (b: Beat) => (isForce(b) || moveOf(b.move).impact ? 3 : 1) + (b.speech?.line ? 1.5 : 0) + (b.poses ? 1 : 0) + b.feeling;

export interface Spot { id: string; shot: Shot; t: number; note: string }
/** One frame a shot, on the moment it is about. A long shot with more to tell gets up to three. */
export function keySpots(doc: AnimDoc): Spot[] {
  const name = (id: string) => doc.elements.find((e) => e.id === id)?.name ?? "";
  return [...doc.shots].filter((s) => s.dur > 0.05).sort((a, b) => a.start - b.start).flatMap((s) => {
    const inside = (t: number) => Math.min(s.start + s.dur - 0.06, Math.max(s.start + 0.04, t));
    const beats = doc.beats.filter((b) => !b.touches && b.start < s.start + s.dur - 0.1 && b.start + b.dur > s.start + 0.1).sort((a, b) => weight(b) - weight(a));
    const most = s.dur > 7 ? 3 : s.dur > 3.5 ? 2 : 1;
    const out: { t: number; note: string }[] = [];
    for (const b of beats) {
      const t = inside(peak(b));
      if (out.length < most && out.every((x) => Math.abs(x.t - t) > 1.2)) out.push({ t, note: `${name(b.el)}: ${b.speech?.line ? `“${b.speech.line}”` : b.label}` });
    }
    if (!out.length) out.push({ t: inside(s.start + s.dur * 0.4), note: s.name });
    return out.sort((a, b) => a.t - b.t).map((x, i) => ({ id: `${s.id}${i ? `.${i}` : ""}`, shot: s, t: r(x.t), note: x.note }));
  });
}
const shotOf = (doc: AnimDoc, t: number) => [...doc.shots].filter((s) => t >= s.start - 0.01 && t < s.start + s.dur + 0.01).at(-1);
export const boardKey = (doc: AnimDoc, t: number) => stretchKey(doc, { from: t - 0.02, to: t + 0.02 });
/** The frames of a scene in time order: those that were drawn or added, and a free place for every key spot without one. */
export function boardsOf(scene: Pick<FilmScene, "boards">, doc: AnimDoc): (Board & { spot?: Spot })[] {
  const spots = keySpots(doc);
  const own = (scene.boards ?? []).filter((b) => b.own || spots.some((s) => s.id === b.id));
  return [...own.map((b) => { const s = b.own ? undefined : spots.find((x) => x.id === b.id); return { ...b, t: s?.t ?? b.t, note: b.note || s?.note || "", spot: s }; }), ...spots.filter((s) => !own.some((b) => b.id === s.id)).map((s) => ({ id: s.id, t: s.t, note: s.note, spot: s }))].sort((a, b) => a.t - b.t);
}
/** The drawn frame that stands for this moment while the animatic plays. */
export function boardAt(list: Board[], doc: AnimDoc, t: number): Board | undefined {
  const s = shotOf(doc, t);
  if (!s) return undefined;
  const mine = list.filter((b) => b.url && b.t >= s.start - 0.02 && b.t <= s.start + s.dur + 0.02);
  // A frame holds from halfway after the one before it.
  return mine.find((b, i) => t < (mine[i + 1] ? (b.t + mine[i + 1].t) / 2 : Infinity));
}

export interface BoardAsk { prompt: string; pictures: Picture[] }
/** What the image model is told about one frame. Picture 1 is the still from the stage. */
export function boardAsk(p: Project, doc: AnimDoc, b: Pick<Board, "t" | "note">, most: number): BoardAsk {
  const s = shotOf(doc, b.t);
  const pictures = s ? picturesFor(p, doc, { id: s.id, from: b.t - 0.05, to: b.t + 0.05, shots: [s] }).slice(0, most) : [];
  const env = p.environments.find((e) => e.id === doc.envId);
  const now = doc.beats.filter((x) => b.t >= x.start - 0.05 && b.t <= x.start + x.dur + 0.05);
  const who = (id: string) => doc.elements.find((e) => e.id === id);
  const does = now.filter((x) => who(x.el)?.kind === "character").map((x) => `${who(x.el)!.name}: ${x.speech?.line ? `says “${x.speech.line}”` : x.action || x.text || x.label}${x.intent === "neutral" ? "" : `, ${x.intent}`}`);
  const cast = doc.elements.filter((e) => e.kind === "character").flatMap((e) => { const c = p.characters.find((k) => k.id === e.refId); return c && (s?.on.includes(e.id) || now.some((x) => x.el === e.id)) ? [`${e.name}: ${(c.prompt || c.appearance || c.description).slice(0, 260)}`] : []; });
  return {
    pictures,
    prompt: [pictures.map((x, i) => `Picture ${i + 2} is ${x.label}.`).join(" "), b.note ? `The moment: ${b.note}` : "", does.length ? `What happens: ${does.join("; ")}` : "", env ? `Place: ${env.name}. ${env.description} ${env.lighting}` : "", cast.length ? `Characters: ${cast.join(" | ")}` : ""].filter(Boolean).join("\n").slice(0, 3800),
  };
}
