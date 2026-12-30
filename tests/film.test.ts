import { describe, expect, it } from "vitest";
import { isForce } from "@/lib/beats/actions";
import { applyStory } from "@/lib/film/apply";
import { emptyFilm, fitLine, isBehind, newScene, sceneLength, setBody } from "@/lib/film/film";
import { layOut, recut } from "@/lib/film/layout";
import { readStory } from "@/lib/film/read";
import { stretches, stretchKey, stretchPrompt, takeFor } from "@/lib/film/render";
import { keepSound } from "@/lib/film/sounds";
import { foley, FOLEY, type FoleyId } from "@/lib/film/foley";
import { blankAnimation } from "@/lib/beats/project";
import { heldTime } from "@/lib/beats/hold";
import { bodyAt, compile } from "@/lib/beats/engine";
import { clipStart, docEnd, emptyDoc } from "@/lib/beats/types";
import { makeBeat, makeElement } from "@/lib/beats/make";
import { migrateProject } from "@/lib/migrate";
import { emptyHistory, record, undo } from "@/lib/history";
import { readBody } from "@/lib/server/http";
import type { Project } from "@/lib/types";
import { z } from "zod";

const STORY = `Maya runs across the rooftop carrying a bowl of soup. She jumps over a crate and lands hard. A giant bear named Bo walks in from the left. Bo says "That soup is mine." Maya laughs.

Later, in the kitchen at night, Maya sits down on a chair. Bo sneaks up behind her.`;
const film = (text = STORY): Project => {
  const p = blankAnimation();
  applyStory(p, readStory(text));
  return p;
};
const laid = () => {
  const p = film();
  for (const s of p.film!.scenes) layOut(p, s);
  return p;
};

describe("words to a script", () => {
  it("splits a story into scenes, people, places and beats", () => {
    const s = readStory(STORY);
    expect(s.scenes.map((x) => x.place)).toEqual(["Rooftop", "Kitchen"]);
    expect(s.characters.map((c) => c.name)).toEqual(["Maya", "Bo"]);
    expect(s.characters[1].description).toBe("Giant bear");
    expect(s.scenes[0].beats.find((b) => b.lines.length)?.lines[0]).toMatchObject({ who: "Bo", text: "That soup is mine." });
    expect(s.scenes[0].beats[1].who).toEqual(["Maya"]);
  });
  it("has no limit on how long the film is", () => {
    const long = Array.from({ length: 120 }, (_, i) => `Scene ${i + 1}: Harbour ${i + 1}\nMia walks to the boat. Mia waves.`).join("\n");
    const p = film(long);
    expect(p.film!.scenes).toHaveLength(120);
  });
  it("gives a giant a heavy body and the sounds of its place", () => {
    const p = film();
    expect(p.characters.find((c) => c.name === "Bo")?.body?.mass).toBeGreaterThan(0.5);
    expect(p.film!.scenes[0].beats[0].sound).toMatch(/steps/i);
  });
});

describe("a script laid out as an animatic", () => {
  const p = laid();
  const [one] = p.film!.scenes;
  it("holds every beat as a drawing and covers the scene with shots", () => {
    expect(one.anim.beats.every((b) => b.held)).toBe(true);
    const shots = [...one.anim.shots].sort((a, b) => a.start - b.start);
    expect(shots[0].start).toBe(0);
    shots.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(shots[i].start + shots[i].dur, 3));
    expect(shots.at(-1)!.start + shots.at(-1)!.dur).toBeGreaterThanOrEqual(docEnd({ beats: one.anim.beats, shots: [] }) - 0.01);
    expect(shots.every((s) => s.why)).toBe(true);
  });
  it("ties the line and the sounds to what makes them, over the sound of the place", () => {
    const voice = one.anim.audio!.find((a) => a.kind === "voice")!;
    expect(one.anim.beats.find((b) => b.id === voice.tie)?.speech?.line).toBe(voice.text);
    expect(one.anim.audio!.filter((a) => a.kind === "effect").every((a) => a.tie)).toBe(true);
    expect(one.anim.audio!.some((a) => a.kind === "ambience")).toBe(true);
  });
  it("keeps whoever comes in away until they do", () => {
    const [maya, bo] = ["Maya", "Bo"].map((n) => one.anim.elements.find((e) => e.name === n)!);
    expect(Math.abs(bo.pos[0] - maya.pos[0])).toBeGreaterThan(5);
    const c = compile(one.anim);
    const line = one.anim.beats.find((b) => b.el === bo.id && b.speech)!;
    const apart = (t: number) => Math.abs(bodyAt(c, bo.id, t)!.root[0] - bodyAt(c, maya.id, t)!.root[0]);
    expect(apart(line.start)).toBeLessThan(4);
  });
  it("cuts a fast scene more often than a flowing one", () => {
    const count = (pace: "fast" | "slow") => {
      const s = { ...structuredClone(one), pace };
      recut(p, s);
      return s.anim.shots.length;
    };
    expect(count("fast")).toBeGreaterThan(count("slow"));
  });
  it("notices that the script has changed", () => {
    const s = structuredClone(one);
    expect(isBehind(s)).toBe(false);
    s.beats[0].action = "Maya crawls.";
    expect(isBehind(s)).toBe(true);
  });
  it("stands still while held, and moves once the hold is gone", () => {
    const b = one.anim.beats.find((x) => x.move === "run")!;
    const still = one.anim;
    const free = { ...still, beats: still.beats.map((x) => ({ ...x, held: undefined })) };
    const at = (d: typeof still, t: number) => bodyAt(compile(d), b.el, heldTime(d, t, b.el))!.root[0];
    const steps = (d: typeof still) => new Set(Array.from({ length: 24 }, (_, i) => at(d, b.start + (b.dur * i) / 24).toFixed(3))).size;
    expect(steps(still)).toBeLessThan(8);
    expect(steps(free)).toBeGreaterThan(15);
  });
});

describe("sound that belongs to an action", () => {
  const doc = laid().film!.scenes[0].anim;
  const run = doc.beats.find((b) => b.move === "run")!;
  const steps = doc.audio!.find((a) => a.tie === run.id)!;
  it("goes along when the action is dragged", () => {
    const next = structuredClone(doc);
    next.beats.find((b) => b.id === run.id)!.start += 2;
    expect(clipStart(keepSound(doc, next), steps)).toBeCloseTo(clipStart(doc, steps) + 2, 5);
  });
  it("stretches with it and goes when it goes", () => {
    const longer = structuredClone(doc);
    longer.beats.find((b) => b.id === run.id)!.dur *= 2;
    expect(keepSound(doc, longer).audio!.find((a) => a.id === steps.id)!.dur).toBeCloseTo(steps.dur * 2, 3);
    const gone = { ...doc, beats: doc.beats.filter((b) => b.id !== run.id) };
    expect(keepSound(doc, gone).audio!.some((a) => a.tie === run.id)).toBe(false);
  });
  it("comes with a new action, and changes with the words of a line", () => {
    const more = { ...doc, beats: [...doc.beats, makeBeat(run.el, "walk", 40)] };
    expect(keepSound(doc, more, "Beach").audio!.length).toBeGreaterThan(doc.audio!.length);
    const said = structuredClone(doc);
    const line = said.audio!.find((a) => a.kind === "voice")!;
    line.url = "/media/x.mp3";
    const other = structuredClone(said);
    other.beats.find((b) => b.id === line.tie)!.speech!.line = "No, mine.";
    const after = keepSound(said, other).audio!.find((a) => a.id === line.id)!;
    expect([after.text, after.url]).toEqual(["No, mine.", undefined]);
  });
  it("makes room when a recording is longer than the guess", () => {
    const next = structuredClone(doc);
    const line = next.audio!.find((a) => a.kind === "voice")!;
    const b = next.beats.find((x) => x.id === line.tie)!;
    const later = next.beats.find((x) => x.start >= b.start + b.dur - 0.05)!;
    const was = later.start;
    fitLine(next, line.id, line.dur + 1);
    expect(later.start).toBeCloseTo(was + 1, 1);
  });
  it("has a stand-in for every kind of sound, never too loud", () => {
    for (const id of Object.keys(FOLEY) as FoleyId[]) {
      const d = foley(id, 0.8, 0.4);
      const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, id).toBeGreaterThan(0.01);
      expect(peak, id).toBeLessThanOrEqual(1);
    }
  });
});

describe("the body of a character", () => {
  it("is set once and used in every scene", () => {
    const p = laid();
    const maya = p.characters.find((c) => c.name === "Maya")!;
    const jump = (q: Project) => q.film!.scenes[0].anim.beats.find((b) => isForce(b) && b.el === q.film!.scenes[0].anim.elements.find((e) => e.refId === maya.id)!.id)!;
    const light = jump(p).dur;
    setBody(p, maya.id, { mass: 1, squash: 1.8 });
    for (const s of p.film!.scenes) expect(s.anim.elements.find((e) => e.refId === maya.id)).toMatchObject({ mass: 1, squash: 1.8 });
    expect(jump(p).dur).not.toBeCloseTo(light, 2);
  });
  it("stays rigid at no squash, and gives more when it is rubber", () => {
    const give = (squash: number) => {
      const el = makeElement({ kind: "character", id: "a", name: "A", squash });
      const c = compile({ ...emptyDoc(), elements: [el], beats: [makeBeat("a", "jump", 0)] });
      let most = 0;
      for (let t = 0; t < 2.5; t += 1 / 24) for (const b of Object.values(bodyAt(c, "a", t)!.balls)) most = Math.max(most, Math.abs((b as { squash?: number }).squash ?? 1) - 1, 1 - Math.abs((b as { squash?: number }).squash ?? 1));
      return most;
    };
    expect(give(2)).toBeGreaterThan(give(0));
  });
});

describe("handing shots to a video model", () => {
  const p = laid();
  const s = p.film!.scenes[0];
  it("cuts the scene into whole shots a clip can hold", () => {
    const list = stretches(s.anim);
    expect(list[0].from).toBe(0);
    list.forEach((x, i) => {
      expect(x.to - x.from).toBeLessThanOrEqual(15.01);
      if (i) expect(x.from).toBeCloseTo(list[i - 1].to, 3);
    });
    const long = stretches({ shots: [{ ...s.anim.shots[0], start: 0, dur: 40 }] });
    expect(long.length).toBeGreaterThan(2);
    expect(new Set(long.map((x) => x.id)).size).toBe(long.length);
  });
  it("tells when a take is out of date, and plays the one that was picked", () => {
    const [x] = stretches(s.anim);
    const other = structuredClone(s.anim);
    other.beats[0].dur += 0.4;
    expect(stretchKey(other, x)).not.toBe(stretchKey(s.anim, x));
    const take = (id: string, at: number, url?: string) => ({ id, shot: x.id, from: x.from, to: x.to, model: "h3-lite-480", key: "", at, videoUrl: url });
    const takes = [take("a", 1, "/a"), take("b", 2, "/b"), take("c", 3)];
    expect(takeFor({ takes }, x.id)?.id).toBe("b");
    expect(takeFor({ takes, picked: { [x.id]: "a" } }, x.id)?.id).toBe("a");
    expect(takeFor({ takes, picked: { [x.id]: "none" } }, x.id)).toBeUndefined();
  });
  it("names the pictures in the order they are sent and keeps to the limit", () => {
    const [x] = stretches(s.anim);
    const words = stretchPrompt(p, s.anim, x, { pictures: ["Maya", "the place, Rooftop"], video: true, frame: false, limit: 3000 });
    expect(words).toContain("@Video1");
    expect(words).toContain("@Image2 is the place, Rooftop.");
    expect(words.length).toBeLessThanOrEqual(3000);
  });
});

describe("projects from before", () => {
  it("keep what was animated, as the first scene, already in motion", () => {
    const p = blankAnimation();
    delete p.film;
    const el = makeElement({ kind: "character", id: "a", name: "A" });
    p.anim = { ...emptyDoc(), elements: [el], beats: [makeBeat("a", "jump", 0)] };
    migrateProject(p);
    const { anim, film: made } = p as Project;
    expect(anim).toBeUndefined();
    expect(made?.step).toBe("motion");
    expect(made?.scenes[0].anim.beats[0].held).toBeUndefined();
  });
  it("undo never takes away a paid take, or moves you to another step", () => {
    const p = laid();
    const now = structuredClone(p);
    now.film!.step = "export";
    now.film!.scenes[0].takes = [{ id: "t", shot: "x", from: 0, to: 4, model: "m", key: "", at: 1, videoUrl: "/v" }];
    const back = undo(record(emptyHistory(), p, 1), now)!.project;
    expect([back.film!.step, back.film!.scenes[0].takes?.length]).toEqual(["export", 1]);
  });
  it("estimates a scene that is not laid out", () => {
    expect(sceneLength(newScene())).toBe(0);
    expect(sceneLength(film().film!.scenes[0])).toBeGreaterThan(8);
    expect(emptyFilm().scenes).toHaveLength(1);
  });
});

describe("sending a long film to the cloud", () => {
  const body = z.object({ title: z.string() }).loose();
  const zipped = async (text: string) => new Request("http://x/", { method: "PUT", headers: { "x-body": "gzip" }, body: await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob() });
  it("unpacks it, and refuses what is broken or far too big", async () => {
    expect(await readBody(await zipped(JSON.stringify({ title: "é film", pad: "x".repeat(8_000_000) })), body)).toMatchObject({ title: "é film" });
    await expect(readBody(await zipped("y".repeat(60_000_000)), body)).rejects.toMatchObject({ status: 413 });
    await expect(readBody(new Request("http://x/", { method: "PUT", headers: { "x-body": "gzip" }, body: "nope" }), body)).rejects.toMatchObject({ status: 400 });
  });
});
