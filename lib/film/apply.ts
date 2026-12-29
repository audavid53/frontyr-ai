// A story, however it was written (by the AI, or read from the person's own words), put into the project: characters and
// places are matched by name and only new ones are added, and every beat gets a sound.
import { readBeats } from "@/lib/beats/direct";
import { emptyDoc } from "@/lib/beats/types";
import { makeElement } from "@/lib/beats/make";
import type { Project } from "@/lib/types";
import { uid } from "@/lib/utils";
import { makeCharacter, makePlace, newBeat, newScene } from "./film";
import type { ReadScene, ReadStory } from "./read";
import { foleyFor, groundOf, soundsOf } from "./sounds";
import { FOLEY } from "./foley";
import type { FilmScene, StoryBeat } from "./types";

const same = (a: string, b: string) => a.trim().toLowerCase().replace(/^the\s+/, "") === b.trim().toLowerCase().replace(/^the\s+/, "");

/** What an action sounds like, in words, before it is laid out: the moves in it, on the ground of its place. */
export function soundWords(action: string, place = ""): string {
  if (!action.trim()) return "";
  const el = makeElement({ kind: "character", name: "§", id: "x" });
  const doc = { ...emptyDoc(), elements: [el] };
  const heard = readBeats(action, doc, el.id, 0).flatMap((b) => soundsOf(b, undefined, groundOf(place)));
  const list = [...new Set(heard.map((h) => h.text))].filter((t, i, all) => all.length < 3 || !/whoosh/i.test(t) || i === 0).slice(0, 2);
  if (list.length) return list.map((t, i) => (i ? t[0].toLowerCase() + t.slice(1) : t)).join(", ");
  const id = foleyFor(action);
  return id ? FOLEY[id] : "";
}

function sceneFrom(p: Project, s: ReadScene): FilmScene {
  const idOf = (name: string) => p.characters.find((c) => same(c.name, name) || c.id === name)?.id;
  const place = p.environments.find((e) => same(e.name, s.place) || e.id === s.place)?.id;
  return newScene({ name: s.name || "Scene", summary: s.summary, pace: s.pace, place, beats: s.beats.map((b) => beatFrom(b, idOf, s.place)) });
}
export const beatFrom = (b: ReadScene["beats"][number], idOf: (name: string) => string | undefined, place: string): StoryBeat =>
  newBeat({
    action: b.action,
    sound: b.sound || soundWords(b.action, place),
    shot: b.shot,
    who: [...new Set([...b.who, ...b.lines.map((l) => l.who)].map(idOf).filter((x): x is string => !!x))],
    lines: b.lines.filter((l) => l.text.trim()).map((l) => ({ id: uid("ln"), who: idOf(l.who) ?? p0(b.who.map(idOf)) ?? "", text: l.text, delivery: l.delivery })),
  });
const p0 = (list: (string | undefined)[]) => list.find((x) => !!x);

/** Bring people and places in. Nobody is added twice. */
export function addWorld(p: Project, s: Pick<ReadStory, "characters" | "places">): void {
  for (const c of s.characters) if (c.name.trim() && !p.characters.some((x) => same(x.name, c.name))) p.characters.push(makeCharacter(p, c.name.trim().slice(0, 60), c.description));
  for (const e of s.places) if (e.name.trim() && e.name !== "Open stage" && !p.environments.some((x) => same(x.name, e.name))) p.environments.push(makePlace(p, e.name.trim().slice(0, 60), e.description));
}

/** The whole story as scenes of the film. `keep` puts them after the ones that are there. */
export function applyStory(p: Project, s: ReadStory, keep = false): string[] {
  addWorld(p, s);
  const made = s.scenes.map((x) => sceneFrom(p, x));
  const film = (p.film ??= { v: 1, step: "script", scenes: [] });
  film.scenes = keep ? [...film.scenes, ...made] : made.length ? made : [newScene({ name: "Scene 1" })];
  if (s.title && /^untitled/i.test(p.title)) p.title = s.title.slice(0, 80);
  return made.map((m) => m.id);
}
/** The beats of one scene written again. */
export function applyBeats(p: Project, sceneId: string, s: Pick<ReadStory, "characters" | "places"> & { beats: ReadScene["beats"] }): void {
  addWorld(p, s);
  const scene = p.film?.scenes.find((x) => x.id === sceneId);
  if (!scene) return;
  const place = p.environments.find((e) => e.id === scene.place)?.name ?? "";
  scene.beats = s.beats.map((b) => beatFrom(b, (name) => p.characters.find((c) => same(c.name, name) || c.id === name)?.id, place));
}
