// The library: characters, places and whole scenes that belong to the person, not to one film. An item is a copy, so a film
// can change its Maya without touching anybody else's. `savedAs` on the copy in a film remembers which item it is.
// Pure: the store calls these inside an update.
import { free, layoutKey, slug, withBody } from "@/lib/film/film";
import { elementFromCharacter } from "@/lib/beats/direct";
import type { FilmScene } from "@/lib/film/types";
import type { Character, Environment, Project } from "@/lib/types";
import { uid } from "@/lib/utils";

interface Base {
  /** Item format. */
  v: 1;
  id: string;
  name: string;
  updatedAt: string;
  /** The account it belongs to, once it has been in the cloud. */
  owner?: string;
}
export type SavedCharacter = Base & { kind: "character"; character: Character };
export type SavedPlace = Base & { kind: "place"; place: Environment };
/** A scene brings everybody in it and the place it happens in. */
export type SavedScene = Base & { kind: "scene"; scene: FilmScene; characters: Character[]; place?: Environment };
export type Saved = SavedCharacter | SavedPlace | SavedScene;
export type SavedKind = Saved["kind"];
export const KINDS: SavedKind[] = ["character", "place", "scene"];

type Content = { kind: "character"; name: string; character: Character } | { kind: "place"; name: string; place: Environment } | { kind: "scene"; name: string; scene: FilmScene; characters: Character[]; place?: Environment };

/** `n`: their place in the cast. It gave them their skin, which now goes with them. */
const character = (c: Character, n: number): Character => ({ ...structuredClone(c), tone: c.tone ?? n, savedAs: undefined });
const place = (e: Environment): Environment => ({ ...structuredClone(e), oldSets: undefined, approved: undefined, savedAs: undefined });

export const fromCharacter = (c: Character, n = 0): Content => ({ kind: "character", name: c.name, character: character(c, n) });
export const fromPlace = (e: Environment): Content => ({ kind: "place", name: e.name, place: place(e) });
/** Rendered takes stay behind: they belong to the film they were made for. */
export function fromScene(p: Pick<Project, "characters" | "environments">, s: FilmScene): Content {
  const ids = new Set([...s.beats.flatMap((b) => [...b.who, ...b.lines.map((l) => l.who)]), ...s.anim.elements.map((e) => e.refId ?? "")]);
  const at = p.environments.find((e) => e.id === (s.place ?? s.anim.envId));
  // Who they are in the library is kept here, so that the same person is found again in the next film.
  return { kind: "scene", name: s.name, scene: { ...structuredClone(s), takes: undefined, picked: undefined, savedAs: undefined }, characters: p.characters.map((c, n) => ({ ...character(c, n), savedAs: c.savedAs })).filter((c) => ids.has(c.id)), place: at && { ...place(at), savedAs: at.savedAs } };
}

export const makeSaved = (content: Content, id = uid("lib"), owner?: string): Saved => ({ v: 1, id, owner, updatedAt: new Date().toISOString(), ...content }) as Saved;

/** The same text whatever order the keys come in: the database does not keep it. */
const flat = (v: unknown): unknown => (Array.isArray(v) ? v.map(flat) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, flat(x)])) : v);
const text = (c: Content) => {
  const strip = <T extends { id: string }>(x: T | undefined) => x && { ...x, id: "", savedAs: undefined };
  if (c.kind === "character") return JSON.stringify(flat(strip(c.character)));
  if (c.kind === "place") return JSON.stringify(flat(strip(c.place)));
  // Ids differ from film to film, so people are named instead.
  const names = new Map(c.characters.map((x) => [x.id, `@${x.name}`]));
  if (c.place) names.set(c.place.id, `@${c.place.name}`);
  const named = JSON.stringify(flat({ ...strip(c.scene), laid: undefined, anim: { ...c.scene.anim, sky: "", floor: "" } }), (k, v) => (["refId", "who", "place", "envId"].includes(k) && typeof v === "string" ? (names.get(v) ?? v) : k === "who" && Array.isArray(v) ? v.map((x) => names.get(x) ?? x) : v));
  return named;
};
/** The copy in the film says something else than the library does. */
export const differs = (now: Content, item: Saved) => now.kind === item.kind && text(now) !== text(item);

/* ───────────── into a film ───────────── */

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Scripts find people by name, so no two in one film share one. */
const nameFree = (name: string, taken: { name: string }[]) => {
  let out = name;
  for (let i = 2; taken.some((x) => same(x.name, out)); i++) out = `${name} ${i}`;
  return out;
};
function bring<T extends { id: string; name: string; savedAs?: string }>(list: T[], x: T, savedAs?: string): string {
  const have = savedAs && list.find((y) => y.savedAs === savedAs);
  if (have) return have.id;
  const name = nameFree(x.name, list);
  const copy = { ...structuredClone(x), id: free(slug(name), list), name, savedAs };
  list.push(copy);
  return copy.id;
}
/** Puts a saved character or place into a film once. Returns its id there. */
export const addCharacter = (p: Pick<Project, "characters">, item: SavedCharacter) => bring(p.characters, item.character, item.id);
export const addPlace = (p: Pick<Project, "environments">, item: SavedPlace) => bring(p.environments, item.place, item.id);

/** Puts a saved scene after another one, with its people and its place. Somebody who is in the film already plays themselves. */
export function addScene(p: Project, item: SavedScene, after?: string): string | null {
  if (!p.film) return null;
  const ids = new Map<string, string>();
  for (const c of item.characters) ids.set(c.id, (p.characters.find((x) => (c.savedAs && x.savedAs === c.savedAs) || same(x.name, c.name)) ?? { id: bring(p.characters, c, c.savedAs) }).id);
  const home = item.place;
  const at = home && (p.environments.find((x) => (home.savedAs && x.savedAs === home.savedAs) || same(x.name, home.name))?.id ?? bring(p.environments, home, home.savedAs));
  const old = item.scene;
  const s: FilmScene = structuredClone(old);
  const to = (id: string) => ids.get(id) ?? "";
  s.id = uid("sc");
  s.savedAs = item.id;
  s.place = old.place && at;
  for (const b of s.beats) {
    b.who = b.who.map(to).filter(Boolean);
    for (const l of b.lines) l.who = to(l.who);
  }
  s.anim.envId = old.anim.envId && at;
  const set = p.environments.find((e) => e.id === s.anim.envId);
  if (set) Object.assign(s.anim, { sky: set.skyColor, floor: set.floorColor });
  for (const [from, id] of ids) {
    const c = p.characters.find((x) => x.id === id)!;
    const mine = (e: { refId?: string }) => e.refId === from;
    if (c.body) s.anim = withBody(s.anim, mine, c.body);
    s.anim.elements = s.anim.elements.map((e) => (mine(e) ? { ...e, name: c.name } : e));
  }
  // In one go, after everybody was found by the id they had.
  s.anim.elements = s.anim.elements.map((e) => (e.refId ? { ...e, refId: ids.get(e.refId) } : e));
  // Only the ids changed, not what the script says.
  if (old.laid) s.laid = old.laid === layoutKey(old) ? layoutKey(s) : old.laid;
  const list = p.film.scenes;
  // A film nobody has written in yet starts with it.
  if (list.length === 1 && !list[0].beats.length && !list[0].summary && !list[0].anim.elements.length && !list[0].anim.beats.length) list.splice(0, 1, s);
  else list.splice(after ? list.findIndex((x) => x.id === after) + 1 || list.length : list.length, 0, s);
  return s.id;
}

/** A new film begins with these. `onStage` is for one that starts without a script: everybody is standing there already. */
export function startWith(p: Project, items: Saved[], onStage = false): void {
  for (const i of items) {
    if (i.kind === "character") addCharacter(p, i);
    else if (i.kind === "place") addPlace(p, i);
  }
  const s = p.film?.scenes[0];
  if (!onStage || !s) return;
  const at = p.environments[0];
  if (at) {
    s.place = at.id;
    Object.assign(s.anim, { envId: at.id, sky: at.skyColor, floor: at.floorColor });
  }
  p.characters.forEach((c, n) => {
    const e = elementFromCharacter(p, c.id, n);
    // The first two face each other, seen a little from the front.
    if (e) s.anim.elements.push({ ...e, ...(n < 2 ? { pos: [n * 1.9, 0, 0], facing: n ? -65 : 65 } : {}), ...c.body });
  });
}

/* ───────────── what is not in it yet ───────────── */

export interface Loose {
  /** Where it is now. */
  project: string;
  film: string;
  content: Content;
  id: string;
}
/** Characters and places of the person's films that the library does not have, the newest film first. */
export function unsaved(projects: Project[], items: Saved[], kind: SavedKind): Loose[] {
  if (kind === "scene") return [];
  const seen = new Set<string>();
  const out: Loose[] = [];
  for (const p of [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    for (const [n, x] of (kind === "character" ? p.characters : p.environments).entries()) {
      const key = x.name.trim().toLowerCase();
      if (!key || seen.has(key) || (x.savedAs && items.some((i) => i.id === x.savedAs)) || items.some((i) => i.kind === kind && same(i.name, x.name))) continue;
      seen.add(key);
      out.push({ project: p.id, film: p.title, id: x.id, content: kind === "character" ? fromCharacter(x as Character, n) : fromPlace(x as Environment) });
    }
  return out;
}
