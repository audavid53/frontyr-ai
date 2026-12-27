import { describe, expect, it } from "vitest";
import { mapBeats, type BeatsAI } from "@/lib/beats/ai";
import { compose, project, review } from "@/lib/beats/compose";
import { keepLocked, layOutScript, readBeats, suggest } from "@/lib/beats/direct";
import { ballAt, bodyAt, compile, dist, pathAt, phases, propAt, spacingAt } from "@/lib/beats/engine";
import { coverBeats, drawnAt, makeBeat, makeElement, makeShot } from "@/lib/beats/make";
import { MOVES } from "@/lib/beats/moves";
import { PALM_HEIGHT, PALM_TRACK, palmAt } from "@/lib/beats/reference-palm";
import { palmDoc } from "@/lib/beats/sample-palm";
import { BALLS, emptyDoc, SPACINGS, STYLES, type AnimDoc, type Ball } from "@/lib/beats/types";
import { labShortProject } from "@/lib/samples";

const person = (over = {}) => makeElement({ id: "a", kind: "character", name: "Mia", ...over });
const docOf = (over: Partial<AnimDoc>): AnimDoc => ({ ...emptyDoc(), elements: [person()], ...over });

describe("the palm tree lesson", () => {
  const c = compile(palmDoc());
  it("puts every tracked ball where it was measured, on average within 7% of the body's height", () => {
    const names: Record<string, (t: number) => number[]> = Object.fromEntries([...BALLS.filter((b) => b !== "chest").map((b) => [b, (t: number) => ballAt(c, "villager", b as Ball, t)]), ["nut", (t: number) => propAt(c, c.doc.elements.find((e) => e.name === "Coconut")!.id, t).p]]);
    for (const [name, at] of Object.entries(names)) {
      const off = PALM_TRACK.flatMap(([t]) => {
        const m = palmAt(t)?.[name as "hips"];
        const p = at(t);
        return m ? [Math.hypot(p[0] - m[0], p[1] - m[1]) / PALM_HEIGHT] : [];
      });
      expect(off.length, name).toBeGreaterThan(name === "nut" ? 7 : 10);
      expect(off.reduce((a, b) => a + b, 0) / off.length, name).toBeLessThan(0.07);
    }
  });
  it("is two main beats for the body, with the arm's toss overlapping the second", () => {
    const body = c.doc.beats.filter((b) => b.el === "villager" && MOVES.find((m) => m.id === b.move)!.region === "body");
    expect(body).toHaveLength(2);
    const toss = c.doc.beats.find((b) => b.el === "villager" && !body.includes(b))!;
    expect(toss.start).toBeLessThan(body[1].start + body[1].dur);
  });
});

describe("the engine", () => {
  it("gives the same pose for the same time, in any order", () => {
    const c = compile(palmDoc());
    const first = [0.3, 1.1, 1.7].map((t) => bodyAt(c, "villager", t));
    [2.9, 0].forEach((t) => bodyAt(c, "villager", t));
    expect([0.3, 1.1, 1.7].map((t) => bodyAt(compile(palmDoc()), "villager", t))).toEqual(first);
  });
  it("draws finite balls for every move, build and style, and ends where the path says", () => {
    for (const style of Object.keys(STYLES) as AnimDoc["style"][])
      for (const m of MOVES.filter((m) => m.region !== "prop")) {
        const b = makeBeat("a", m.id, 0.2);
        const c = compile(docOf({ style, beats: [b] }));
        for (let t = 0; t < b.dur + 1; t += 1 / 24) for (const x of BALLS) expect(ballAt(c, "a", x, t).every(Number.isFinite), `${m.id} ${x} ${t}`).toBe(true);
        const end = bodyAt(c, "a", b.start + b.dur + 1)!.root;
        if (m.region === "body") expect(dist(end, b.path.to), m.id).toBeLessThan(0.05);
      }
  });
  it("does not let a planted foot slip in a walk", () => {
    const b = makeBeat("a", "walk", 0);
    const c = compile(docOf({ beats: [b] }));
    const p = phases(b);
    let slip = 0;
    for (let t = p.antic + 0.1; t < p.dur - 0.2; t += 1 / 48) {
      const step = (x: Ball) => dist(ballAt(c, "a", x, t), ballAt(c, "a", x, t + 1 / 48));
      slip = Math.max(slip, Math.min(step("footL"), step("footR")));
    }
    expect(slip).toBeLessThan(0.02);
  });
  it("waves while walking: the arm beat moves the hand and leaves the feet alone", () => {
    const walk = makeBeat("a", "walk", 0);
    const plain = compile(docOf({ beats: [walk] }));
    const both = compile(docOf({ beats: [walk, makeBeat("a", "wave", 0.4)] }));
    expect(dist(ballAt(plain, "a", "footL", 1), ballAt(both, "a", "footL", 1))).toBeLessThan(1e-6);
    expect(Math.max(...(["handL", "handR"] as const).map((h) => dist(ballAt(plain, "a", h, 1), ballAt(both, "a", h, 1))))).toBeGreaterThan(0.2);
  });
  it("starts and ends every spacing and path at its ends", () => {
    for (const s of SPACINGS) expect([spacingAt(s, 0), spacingAt(s, 1)]).toEqual([0, 1]);
    const arc = { shape: "arc" as const, to: [2, 0, 0] as [number, number, number], height: 1, bend: 0 };
    expect(dist(pathAt(arc, 0), [0, 0, 0])).toBeLessThan(1e-6);
    expect(dist(pathAt(arc, 1), [2, 0, 0])).toBeLessThan(1e-6);
    expect(pathAt(arc, 0.5)[1]).toBeCloseTo(1, 1);
  });
  it("holds each drawing for two frames on twos, but never across a cut", () => {
    const shots = [makeShot({ shots: [] }, 0, 1, []), makeShot({ shots: [] }, 1.04, 1, [])];
    expect(drawnAt({ style: "feature", shots }, 0.53)).toBe(0.53);
    expect(drawnAt({ style: "anime", shots }, 0.54)).toBeCloseTo(0.5);
    expect(drawnAt({ style: "anime", shots }, 1.05)).toBe(1.04);
  });
});

describe("directing", () => {
  const cast = { elements: [person(), makeElement({ id: "b", kind: "character", name: "Bo" }), makeElement({ id: "c", kind: "prop", name: "Ball" })] };
  it("reads several people and overlaps from one sentence", () => {
    const r = readBeats("Mia runs 6 m to the left, jumps high and lands in a crouch. Bo waves while the ball rolls", cast, "a", 2);
    expect(r.map((b) => `${b.el}:${b.move}`)).toEqual(expect.arrayContaining(["a:run", "a:jump", "b:wave", "c:prop-roll"]));
    expect(r.find((b) => b.move === "run")!.path.to[0]).toBeCloseTo(-6);
    const [wave, roll] = ["wave", "prop-roll"].map((m) => r.find((b) => b.move === m)!);
    expect(roll.start).toBeLessThan(wave.start + wave.dur);
    expect(readBeats("the weather is nice", cast, "a", 0)).toEqual([]);
  });
  it("uses a length written in the words", () => {
    const r = readBeats("character jumps and lands in a crouch 3.0sec", cast, "a", 0);
    expect(r).toHaveLength(1);
    expect(r[0].dur).toBeCloseTo(3, 1);
  });
  it("keeps locked layers when a beat is written again, and suggests one layer at a time", () => {
    const old = { ...makeBeat("a", "jump", 1), locks: ["timing" as const, "intent" as const], intent: "panicked" as const, dur: 0.77 };
    const kept = keepLocked(old, makeBeat("a", "walk", 1));
    expect([kept.dur, kept.intent, kept.move]).toEqual([0.77, "panicked", "walk"]);
    const s = suggest(makeBeat("a", "jump", 1), "timing", person(), 1);
    expect(s.path).toEqual(makeBeat("a", "jump", 1).path);
  });
  it("lays a script out as people, shots and beats", () => {
    const r = layOutScript(labShortProject(), emptyDoc());
    expect(r.doc.shots.length).toBeGreaterThan(3);
    expect(r.beats).toBe(r.doc.beats.length);
    expect(r.doc.beats.every((b) => r.doc.elements.some((e) => e.id === b.el))).toBe(true);
  });
  it("runs the last shot on to cover new beats", () => {
    const d = docOf({ shots: [makeShot({ shots: [] }, 0, 2, ["a"])], beats: [makeBeat("a", "walk", 5)] });
    coverBeats(d);
    expect(d.shots[0].dur).toBeGreaterThan(5 + d.beats[0].dur);
  });
  it("drops what the AI cannot name and clamps the rest", () => {
    const one: BeatsAI["beats"][number] = { element: "a", move: "jump", label: "Jumps", start: -4, anticipationSeconds: 0.3, actionSeconds: 9999, settleSeconds: 0.2, anticipation: "", action: "", settle: "", endPose: "nonsense", path: { shape: "arc", to: { x: 1e9, y: 0, z: 0 }, height: 1, bend: 0 }, spacing: "ease-in-out", weight: 7, driver: "hips", force: "", secondaryAmount: 1, secondary: "", intent: "neutral", feeling: 1, turn: null, catchBy: null, keys: null };
    const out = mapBeats({ beats: [one, { ...one, element: "nobody" }, { ...one, move: "teleport" }] }, cast.elements, "x");
    expect(out).toHaveLength(1);
    expect(out[0].start).toBe(0);
    expect(out[0].dur).toBeLessThanOrEqual(60);
    expect(out[0].path.to[0]).toBeLessThanOrEqual(60);
    expect([out[0].weight, out[0].settle.pose]).toEqual([1, undefined]);
  });
});

describe("layout", () => {
  it("puts the subject on a third, and in the middle when asked", () => {
    const at = (rule: "thirds" | "centre") => {
      const shot = makeShot({ shots: [] }, 0, 2, ["a"], { rule });
      const d = docOf({ shots: [shot] });
      const c = compile(d);
      return Math.abs(project(compose(c, shot, 16 / 9), 16 / 9, ballAt(c, "a", "hips", 1)).x);
    };
    expect(at("thirds")).toBeCloseTo(1 / 3, 1);
    expect(at("centre")).toBeLessThan(0.05);
  });
  it("frames the landing when someone drops in from above", () => {
    const d = palmDoc();
    const shot = { ...d.shots[0], rule: "hero" as const };
    const c = compile(d);
    shot.camera = compose(c, shot, 16 / 9);
    const [head, foot] = (["head", "footL"] as const).map((b) => project(shot.camera, 16 / 9, ballAt(c, "villager", b, 2.8)).y);
    expect(head - foot).toBeGreaterThan(0.9);
    expect(review(c, shot, 16 / 9).length).toBeGreaterThan(1);
  });
});
