// Small helpers around the film and its scenes. Pure: the store calls them inside an update.
import { retime } from "@/lib/beats/actions";
import { clipStart, docEnd, emptyDoc, type AnimDoc, type AnimElement } from "@/lib/beats/types";
import type { Character, Environment, Project, ScriptBlock } from "@/lib/types";
import { clamp, uid } from "@/lib/utils";
import type { Film, FilmScene, StoryBeat } from "./types";

const COLORS = ["#ff7a59", "#3ba7f5", "#8b6cf6", "#f25ca2", "#16b8a6", "#ff9f1c", "#7ab82b", "#5b7fd6"];

export const newScene = (over: Partial<FilmScene> = {}): FilmScene => ({ id: uid("sc"), name: "New scene", summary: "", pace: "steady", beats: [], anim: emptyDoc(), ...over });
export const newBeat = (over: Partial<StoryBeat> = {}): StoryBeat => ({ id: uid("sb"), action: "", who: [], sound: "", lines: [], shot: "", ...over });
export const emptyFilm = (): Film => ({ v: 1, step: "script", scenes: [newScene({ name: "Scene 1" })] });

/** Seconds of a scene. One that has not been laid out yet is estimated from its script. */
export const sceneLength = (s: Pick<FilmScene, "anim" | "beats">): number => docEnd(s.anim) || s.beats.reduce((t, b) => t + 2.5 + b.lines.reduce((n, l) => n + 0.8 + l.text.split(/\s+/).length / 2.6, 0), 0);
export const filmLength = (f: Film) => f.scenes.reduce((t, s) => t + sceneLength(s), 0);
export const sceneById = (p: Pick<Project, "film">, id: string) => p.film?.scenes.find((s) => s.id === id);

/** What the layout of a scene depends on. When it no longer matches, the script has moved on. */
export const layoutKey = (s: Pick<FilmScene, "beats" | "place" | "pace">) => {
  const text = JSON.stringify([s.place ?? "", s.pace, s.beats.map((b) => [b.action, b.who, b.sound, b.shot, b.lines.map((l) => [l.who, l.text, l.delivery])])]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}-${text.length}`;
};
export const isLaid = (s: FilmScene) => s.anim.beats.length > 0 || s.anim.elements.length > 0;
/** Laid out by the app, and the script has changed since. */
export const isBehind = (s: FilmScene) => !!s.laid && s.laid !== layoutKey(s);

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "x";
export const free = (id: string, taken: { id: string }[]) => {
  let out = id;
  for (let i = 2; taken.some((x) => x.id === out); i++) out = `${id}-${i}`;
  return out;
};

export function makeCharacter(p: Pick<Project, "characters">, name: string, description = "", role = "Character"): Character {
  const color = COLORS[p.characters.length % COLORS.length];
  const words = `${name} ${description}`.toLowerCase();
  const robot = /\brobot|android/.test(words);
  const small = /\b(?:child|kid|boy|girl|toddler|little)\b/.test(words);
  const big = /\b(?:giant|monster|ogre|huge|big|heavy|fat|wrestler|bear|elephant|gorilla|hippo)\b/.test(words);
  return {
    id: free(slug(name), p.characters), name, color, role, description, appearance: description, personality: "", want: "", need: "", flaw: "", arc: "", voice: "", prompt: description || name,
    // The words already say something about the body.
    ...(big ? { body: { mass: 0.8 } } : small ? { body: { mass: 0.3 } } : {}),
    blockout: { kind: robot ? "robot" : "humanoid", height: small ? 1.2 : big ? 2 : 1.7, build: big ? "stocky" : small ? "slim" : "average", head: robot ? "box" : "sphere", body: "capsule", color, accent: "#f1f5f9", eyes: 2 },
  };
}

/** Sky and floor that suit the words, so a place reads as itself before it has a picture. */
const LOOKS: [RegExp, string, string][] = [
  [/space|galaxy|moon|star/, "#1c2340", "#8d93a8"],
  [/night|dark|midnight/, "#2b3558", "#5c6684"],
  [/beach|desert|sand|dune/, "#cfe9f5", "#ecd9a8"],
  [/snow|ice|frozen|winter/, "#dfeaf4", "#f4f8fc"],
  [/forest|jungle|woods|tree/, "#cfe3d2", "#8fb06a"],
  [/street|city|road|alley|rooftop|roof|town|parking/, "#d5dde8", "#a9aeb8"],
  [/cave|dungeon|basement|tunnel/, "#4b4650", "#77707a"],
  [/lab|ship|station|hospital|office/, "#e4ecf2", "#c5d0d8"],
  [/kitchen|room|house|home|cafe|shop|school|hall|library|bar/, "#f3e6d3", "#c79f74"],
];
export function makePlace(p: Pick<Project, "environments">, name: string, description = ""): Environment {
  const words = `${name} ${description}`.toLowerCase();
  const [, skyColor, floorColor] = LOOKS.find(([re]) => re.test(words)) ?? [null, "#dbe9ef", "#cddcae"];
  return { id: free(slug(name), p.environments), name, description, mood: "", lighting: "", timeOfDay: /night/.test(words) ? "Night" : "", prompt: description || name, size: [14, 14], floorColor, skyColor, objects: [] };
}

/* ───────────── the body of a character ───────────── */

export type Body = { mass?: number; squash?: number; loose?: number };
/** Set the weight, squash or looseness of a character everywhere they appear. Physical actions take the time the new weight needs. */
export function setBody(p: Project, characterId: string, body: Body): void {
  const c = p.characters.find((x) => x.id === characterId);
  if (!c) return;
  c.body = { ...c.body, ...body };
  for (const s of p.film?.scenes ?? []) s.anim = withBody(s.anim, (e) => e.refId === characterId, c.body);
}
/** Gives a character a voice. Lines already recorded in the old one have to be said again. */
export function setVoice(p: Project, characterId: string, voice: string): void {
  const c = p.characters.find((x) => x.id === characterId);
  if (!c || c.elevenVoice === voice) return;
  c.elevenVoice = voice;
  for (const s of p.film?.scenes ?? []) for (const a of s.anim.audio ?? []) if (a.kind === "voice" && !a.voice && s.anim.elements.find((e) => e.id === a.who)?.refId === characterId) a.url = undefined;
}
export function setTune(p: Project, characterId: string, tune: Character["voiceTune"]): void {
  const c = p.characters.find((x) => x.id === characterId);
  if (c) c.voiceTune = { ...c.voiceTune, ...tune };
}
export function withBody(doc: AnimDoc, is: (e: AnimElement) => boolean, body: Body): AnimDoc {
  const ids = new Set(doc.elements.filter(is).map((e) => e.id));
  if (!ids.size) return doc;
  const next = { ...doc, elements: doc.elements.map((e) => (ids.has(e.id) ? { ...e, ...body } : e)) };
  const heavier = doc.elements.some((e) => ids.has(e.id) && ((e.mass ?? 0.5) !== (body.mass ?? e.mass ?? 0.5) || (e.loose ?? 1) !== (body.loose ?? e.loose ?? 1)));
  return heavier ? settle(doc, retime(next, doc.beats.filter((b) => b.rig && ids.has(b.el)).map((b) => b.id))) : next;
}

/* ───────────── sound that stays with its action ───────────── */

/** After any change to a scene: a sound goes when its action goes, and stretches when it stretches. */
export function settle(before: AnimDoc, after: AnimDoc): AnimDoc {
  if (!after.audio?.length) return after;
  const was = new Map(before.beats.map((b) => [b.id, b]));
  const now = new Map(after.beats.map((b) => [b.id, b]));
  const kept = new Map(before.audio?.map((a) => [a.id, a]));
  const end = docEnd(after);
  const audio = after.audio
    .filter((a) => !a.tie || now.has(a.tie))
    .map((a) => {
      if (a.kind === "ambience" && a.auto && end) return Math.abs(a.dur - end) < 0.01 ? a : { ...a, dur: end };
      const [x, y, old] = [a.tie && was.get(a.tie), a.tie && now.get(a.tie), kept.get(a.id)];
      // Only a clip nobody touched in the same change follows the stretch.
      if (!x || !y || !old || Math.abs(x.dur - y.dur) < 0.005 || old.at !== a.at || old.dur !== a.dur) return a;
      const k = y.dur / x.dur;
      return { ...a, at: a.at * k, dur: a.url ? a.dur : Math.max(0.1, a.dur * k) };
    });
  return { ...after, audio };
}

/** A spoken line gets its real length: the mouth moves for as long as the recording runs, and what follows moves along. */
export function fitLine(doc: AnimDoc, clipId: string, secs: number): void {
  const a = doc.audio?.find((x) => x.id === clipId);
  if (!a || !(secs > 0)) return;
  a.dur = secs;
  const b = doc.beats.find((x) => x.id === a.tie);
  if (a.kind !== "voice" || !b?.speech) return;
  const dur = Math.round((a.at + secs + b.settle.secs) * 100) / 100;
  const by = dur - b.dur;
  const end = b.start + b.dur;
  b.dur = dur;
  if (Math.abs(by) < 0.02) return;
  // Everything that waited for the line keeps waiting for it.
  for (const x of doc.beats) if (x.id !== b.id && x.start >= end - 0.06) x.start = Math.max(0, x.start + by);
  for (const x of doc.audio ?? []) if (!x.tie && !x.auto && x.at >= end - 0.06) x.at += by;
  for (const s of doc.shots) {
    if (s.start >= end - 0.06) s.start += by;
    else if (s.start + s.dur >= end - 0.06) s.dur = Math.max(0.3, s.dur + by);
  }
}

/** Put the sounds of a scene in the order they are heard. */
export const heard = (doc: AnimDoc) => (doc.audio ?? []).map((a) => ({ a, t: clipStart(doc, a) })).sort((x, y) => x.t - y.t);

/* ───────────── projects made before films had scenes ───────────── */

function beatsFrom(blocks: ScriptBlock[]): StoryBeat[] {
  const out: StoryBeat[] = [];
  for (const b of blocks) {
    if (b.kind === "action") out.push(newBeat({ action: b.text }));
    else if (b.kind === "sound") {
      if (!out.length) out.push(newBeat());
      out.at(-1)!.sound = [out.at(-1)!.sound, b.text].filter(Boolean).join(", ");
    } else {
      if (!out.length) out.push(newBeat());
      out.at(-1)!.lines.push(...b.characterIds.map((who) => ({ id: uid("ln"), who, text: b.text, delivery: b.delivery })));
      for (const id of b.characterIds) if (!out.at(-1)!.who.includes(id)) out.at(-1)!.who.push(id);
    }
  }
  return out;
}

/** The scenes of an animation project that kept one timeline. What was animated stays as it is. */
export function filmFrom(p: Pick<Project, "anim" | "script" | "environments">): Film {
  const scenes = (p.script ?? []).flatMap((b) => b.scenes.map((s, i) => newScene({ name: b.scenes.length > 1 ? `${b.title} ${i + 1}` : b.title || "Scene", summary: i ? "" : b.summary, place: p.environments.some((e) => e.id === s.environmentId) ? s.environmentId : undefined, beats: beatsFrom(s.blocks) })));
  const doc = p.anim;
  if (doc && (doc.elements.length || doc.beats.length)) {
    const one = newScene({ name: scenes[0]?.name ?? "Scene 1", place: doc.envId ?? scenes[0]?.place, summary: scenes[0]?.summary ?? "", beats: scenes.flatMap((s) => s.beats), anim: doc });
    // A story told in beats that were only ever animated is read back from them.
    if (!one.beats.length) one.beats = [...doc.beats].sort((a, b) => a.start - b.start).slice(0, 60).map((b) => newBeat({ action: b.speech?.line ? "" : b.text || b.label, lines: b.speech?.line ? [{ id: uid("ln"), who: "", text: b.speech.line, delivery: "" }] : [] }));
    return { v: 1, step: "motion", scenes: [one] };
  }
  return scenes.length ? { v: 1, step: "script", scenes } : { ...emptyFilm(), step: "script" };
}

/** Shares of the film: where a scene begins, and which scene a moment belongs to. */
export function offsets(f: Film): { scene: FilmScene; from: number; to: number }[] {
  let t = 0;
  return f.scenes.map((scene) => {
    const from = t;
    t += sceneLength(scene);
    return { scene, from, to: t };
  });
}
export const near = (v: number | undefined, d: number) => clamp(v ?? d, 0, 2);
