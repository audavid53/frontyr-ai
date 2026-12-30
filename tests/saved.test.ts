import { describe, expect, it } from "vitest";
import { blankAnimation } from "@/lib/beats/project";
import { applyStory } from "@/lib/film/apply";
import { isBehind, makeCharacter, makePlace, setBody } from "@/lib/film/film";
import { layOut } from "@/lib/film/layout";
import { readStory } from "@/lib/film/read";
import { castWords } from "@/lib/film/write";
import { addCharacter, addScene, differs, fromCharacter, fromPlace, fromScene, makeSaved, startWith, unsaved, type Saved, type SavedCharacter, type SavedPlace, type SavedScene } from "@/lib/saved/items";
import { plan } from "@/lib/saved/sync";
import type { Project } from "@/lib/types";

const bolt = () => {
  const c = makeCharacter({ characters: [] }, "Bolt", "A small rusty robot");
  c.body = { mass: 0.9, squash: 0.2, loose: 1.6 };
  return makeSaved(fromCharacter(c), "lib_bolt") as SavedCharacter;
};
const harbour = () => makeSaved(fromPlace(makePlace({ environments: [] }, "Harbour", "A foggy harbour at night")), "lib_harbour") as SavedPlace;
const film = (text: string, items: Saved[] = []): Project => {
  const p = blankAnimation();
  startWith(p, items);
  applyStory(p, readStory(text, p.characters.map((c) => c.name)));
  return p;
};
/** What the database gives back: the same, with its keys in another order. */
const shuffled = <T,>(v: T): T => (Array.isArray(v) ? v.map(shuffled) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffled(x)])) : v) as T;

describe("a saved character in another film", () => {
  it("keeps its body, and is a copy of its own", () => {
    const item = bolt();
    const p = blankAnimation();
    const id = addCharacter(p, item);
    expect(p.characters[0]).toMatchObject({ id, name: "Bolt", savedAs: "lib_bolt", body: { mass: 0.9, squash: 0.2, loose: 1.6 } });
    setBody(p, id, { mass: 0.1 });
    expect(item.character.body?.mass).toBe(0.9);
    expect(addCharacter(p, item)).toBe(id);
    expect(p.characters).toHaveLength(1);
  });
  it("does not share a name with somebody else in the film", () => {
    const p = film("Bolt runs to the door.");
    addCharacter(p, bolt());
    expect(p.characters.map((c) => c.name)).toEqual(["Bolt", "Bolt 2"]);
    expect(new Set(p.characters.map((c) => c.id)).size).toBe(2);
  });
  it("knows when the film's copy has moved on, whatever order the keys are in", () => {
    const p = blankAnimation();
    addCharacter(p, bolt());
    expect(differs(fromCharacter(p.characters[0]), shuffled(bolt()))).toBe(false);
    setBody(p, p.characters[0].id, { mass: 0.3 });
    expect(differs(fromCharacter(p.characters[0]), bolt())).toBe(true);
  });
});

describe("a new film with a cast", () => {
  it("writes the brought character into the script instead of a new one", () => {
    const p = film("Bolt runs across the rooftop. Mia laughs.", [bolt()]);
    expect(p.characters.map((c) => c.name)).toEqual(["Bolt", "Mia"]);
    expect(p.film!.scenes[0].beats[0].who).toEqual([p.characters[0].id]);
    layOut(p, p.film!.scenes[0]);
    expect(p.film!.scenes[0].anim.elements.find((e) => e.refId === p.characters[0].id)).toMatchObject({ mass: 0.9, squash: 0.2, loose: 1.6 });
  });
  it("finds a name the reader would not take for one, and does not split it", () => {
    const c = makeSaved(fromCharacter(makeCharacter({ characters: [] }, "Captain Ama")), "lib_ama");
    expect(film("The rain falls. captain ama walks to the boat.", [c]).characters.map((x) => x.name)).toEqual(["Captain Ama"]);
  });
  it("makes the brought character the one a nameless story is about", () => {
    expect(film("She walks in and sits down.", [bolt()]).characters.map((c) => c.name)).toEqual(["Bolt"]);
  });
  it("tells the AI who and what was chosen", () => {
    const p = blankAnimation();
    expect(castWords(p)).toBe("");
    startWith(p, [bolt(), harbour()]);
    expect(castWords(p)).toMatch(/- Bolt: A small rusty robot[\s\S]*- Harbour: A foggy harbour/);
  });
  it("puts everybody on stage when there is no script", () => {
    const p = blankAnimation();
    startWith(p, [bolt(), harbour()], true);
    const [s] = p.film!.scenes;
    expect(s.anim.elements).toMatchObject([{ name: "Bolt", mass: 0.9, refId: p.characters[0].id }]);
    expect(s.anim.envId).toBe(p.environments[0].id);
  });
});

describe("a saved scene in another film", () => {
  const from = film('Maya runs across the rooftop. A giant bear named Bo walks in. Bo says "That is mine."');
  layOut(from, from.film!.scenes[0]);
  const item = makeSaved(fromScene(from, from.film!.scenes[0]), "lib_scene") as SavedScene;
  it("brings its people, its place and its animation", () => {
    const p = film("Tom sits down in the kitchen.");
    const id = addScene(p, item, p.film!.scenes[0].id)!;
    const s = p.film!.scenes[1];
    expect(s.id).toBe(id);
    expect(p.characters.map((c) => c.name)).toEqual(["Tom", "Maya", "Bo"]);
    const known = new Set(p.characters.map((c) => c.id));
    expect(s.beats.flatMap((b) => [...b.who, ...b.lines.map((l) => l.who)]).every((x) => known.has(x))).toBe(true);
    expect(s.anim.elements.filter((e) => e.kind === "character").every((e) => known.has(e.refId!))).toBe(true);
    expect(p.environments.find((e) => e.id === s.place)?.name).toBe("Rooftop");
    expect(s.anim.beats).toHaveLength(from.film!.scenes[0].anim.beats.length);
    expect(isBehind(s)).toBe(false);
    expect(differs(fromScene(p, s), item)).toBe(false);
  });
  it("lets somebody who is in the film already play themselves, with their own body", () => {
    const p = film("Maya sits down in the kitchen.");
    setBody(p, p.characters[0].id, { mass: 0.95 });
    addScene(p, item);
    expect(p.characters.map((c) => c.name)).toEqual(["Maya", "Bo"]);
    expect(p.film!.scenes[1].anim.elements.find((e) => e.name === "Maya")).toMatchObject({ refId: p.characters[0].id, mass: 0.95 });
  });
  it("does not mix people up when their ids are swapped in the other film", () => {
    const p = blankAnimation();
    p.characters.push({ ...makeCharacter(p, "Bo"), id: "maya" }, { ...makeCharacter(p, "Maya"), id: "bo" });
    addScene(p, item);
    for (const e of p.film!.scenes[0].anim.elements.filter((x) => x.kind === "character")) expect(p.characters.find((c) => c.id === e.refId)?.name).toBe(e.name);
    expect(p.film!.scenes).toHaveLength(1);
  });
});

it("gives somebody the same skin in every film", () => {
  const a = film("Tom runs. Mia laughs.");
  const mia = makeSaved(fromCharacter(a.characters[1], 1), "lib_mia");
  const b = film("Mia waves.", [mia]);
  const skin = (p: Project) => { layOut(p, p.film!.scenes[0]); return p.film!.scenes[0].anim.elements.find((e) => e.name === "Mia")!.color; };
  expect(skin(b)).toBe(skin(a));
});

it("lists what is only in a film so far, once", () => {
  const a = film("Bolt runs. Mia laughs.");
  const b = film("Mia waves.");
  expect(unsaved([a, b], [bolt()], "character").map((l) => l.content.name)).toEqual(["Mia"]);
});

describe("the library on two devices", () => {
  const at = (id: string, updatedAt: string, owner?: string): Saved => ({ ...bolt(), id, updatedAt, owner });
  const [early, late] = ["2026-12-30T08:00:00.000Z", "2026-12-30T09:00:00.000Z"];
  it("lets the newer side win, item by item", () => {
    const items = Object.fromEntries([at("new", early), at("mine", late), at("theirs", early), at("same", early), at("dead", early)].map((i) => [i.id, i]));
    const row = (id: string, updated_at: string, deleted = false) => ({ id, updated_at, deleted });
    expect(plan("me", items, { gone: { at: late }, never: { at: late } }, [row("mine", early), row("theirs", late), row("same", "2026-12-30T08:00:00+00:00"), row("dead", late, true), row("gone", early), row("far", early)])).toEqual({ pull: ["theirs", "far"], drop: ["dead"], push: ["new", "mine"], bury: ["gone"] });
  });
  it("never sends one account's items to another", () => {
    expect(plan("me", { a: at("a", late, "you") }, { b: { at: late, owner: "you" } }, [{ id: "b", updated_at: early, deleted: false }])).toMatchObject({ push: [], bury: [] });
  });
});
