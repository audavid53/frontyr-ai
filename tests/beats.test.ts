import { describe, expect, it } from "vitest";
import { mapBeats, type BeatsAI } from "@/lib/beats/ai";
import { compose, project, review } from "@/lib/beats/compose";
import { keepLocked, layOutScript, readBeats, suggest } from "@/lib/beats/direct";
import { bow } from "@/lib/beats/arcs";
import { tick } from "@/lib/beats/clock";
import { critique } from "@/lib/beats/critique";
import { ballAt, bodyAt, compile, dist, faceAt, freeFrom, pathAt, phases, propAt, setFree, spacingAt } from "@/lib/beats/engine";
import { coverBeats, drawnAt, makeBeat, makeElement, makeShot } from "@/lib/beats/make";
import { MOVES } from "@/lib/beats/moves";
import { PALM_HEIGHT, PALM_TRACK, palmAt } from "@/lib/beats/reference-palm";
import { CHAIR_HEIGHT, CHAIR_OFFSET, CHAIR_TRACK, chairAt } from "@/lib/beats/reference-chair";
import { chairDoc } from "@/lib/beats/sample-chair";
import { sceneWords } from "@/lib/beats/scene-words";
import { speechPlan } from "@/lib/beats/speech";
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
    const one: BeatsAI["beats"][number] = { element: "a", move: "jump", label: "Jumps", start: -4, anticipationSeconds: 0.3, actionSeconds: 9999, settleSeconds: 0.2, anticipation: "", action: "", settle: "", endPose: "nonsense", path: { shape: "arc", to: { x: 1e9, y: 0, z: 0 }, height: 1, bend: 0 }, spacing: "ease-in-out", weight: 7, driver: "hips", force: "", secondaryAmount: 1, secondary: "", intent: "neutral", feeling: 1, turn: null, catchBy: null, touches: null, poses: null, rig: null, drawings: null, reading: "", arc: 0.6, speech: null, eyes: null, mouth: null };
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

describe("the seated speech lesson", () => {
  const c = compile(chairDoc());
  it("puts the head and the hand where they were measured, on average within 2% of the body's height", () => {
    const who = c.doc.beats.find((b) => b.speech)!.el;
    for (const b of ["head", "handR"] as const) {
      const off = CHAIR_TRACK.flatMap(([at]) => {
        const t = at + CHAIR_OFFSET;
        const m = chairAt(t)?.[b];
        if (!m) return [];
        const p = ballAt(c, who, b, t);
        return [Math.hypot(p[0] - m[0], p[1] - m[1]) / CHAIR_HEIGHT];
      });
      expect(off.length, b).toBeGreaterThan(10);
      expect(off.reduce((x, y) => x + y, 0) / off.length, b).toBeLessThan(0.02);
    }
  });
});

describe("free motion", () => {
  const free = {
    balls: {
      head: [{ t: 0.3, p: [0, 0.92, 0.03] }, { t: 0.6, p: [-0.12, 0.8, 0.08] }, { t: 1, p: [-0.2, 0.88, 0.05] }],
      handR: [{ t: 0.25, p: [-0.1, 0.5, 0.2] }, { t: 0.5, p: [-0.3, 0.42, 0.28] }, { t: 0.75, p: [-0.45, 0.7, 0.2] }, { t: 1, p: [-0.3, 0.5, 0.2] }],
    },
  } as NonNullable<AnimDoc["beats"][number]["free"]>;
  const doc = () => {
    const walk = makeBeat("a", "walk", 0);
    const act = makeBeat("a", "idle", walk.dur, { dur: 2 });
    setFree(act, free);
    return docOf({ beats: [walk, act] });
  };
  it("sets off from wherever the last beat ended and never pops", () => {
    const d = doc();
    const c = compile(d);
    for (const b of BALLS)
      for (let t = d.beats[1].start - 0.2; t < d.beats[1].start + 2.3; t += 1 / 60) expect(dist(ballAt(c, "a", b, t), ballAt(c, "a", b, t + 1 / 60)), `${b} ${t}`).toBeLessThan(0.12);
  });
  it("goes through the keys it was given", () => {
    const d = docOf({ beats: [makeBeat("a", "idle", 0, { dur: 2 })] });
    setFree(d.beats[0], free);
    const c = compile(d);
    const H = d.elements[0].height;
    for (const k of free.balls.handR!) {
      const p = ballAt(c, "a", "handR", k.t * 2).map((v) => v / H);
      const yaw = (d.elements[0].facing * Math.PI) / 180;
      const want = [k.p[0] * Math.cos(yaw) + k.p[2] * Math.sin(yaw), k.p[1], -k.p[0] * Math.sin(yaw) + k.p[2] * Math.cos(yaw)];
      const at = d.elements[0].pos.map((v) => v / H);
      expect(Math.hypot(...p.map((v, i) => v - at[i] - want[i]))).toBeLessThan(0.06);
    }
  });
  it("can take over from a ready-made move without changing how it looks", () => {
    const d = docOf({ beats: [makeBeat("a", "jump", 0)] });
    const c = compile(d);
    const f = freeFrom(c, d.beats[0])!;
    const e = structuredClone(d);
    setFree(e.beats[0], f);
    const g = compile(e);
    for (const b of BALLS) {
      let sum = 0;
      for (let i = 0; i <= 40; i++) sum += dist(ballAt(c, "a", b, (d.beats[0].dur * i) / 40), ballAt(g, "a", b, (d.beats[0].dur * i) / 40));
      expect(sum / 41, b).toBeLessThan(0.05);
    }
  });
  it("keeps the AI's numbers inside a body's limits", () => {
    const at = (x: number, y: number, z: number) => ({ x, y, z });
    const flat = { up: 0, forward: 0 };
    const pose = { name: "Reaches", at: 0.8, ease: "ease-out" as const, hold: 0.2, hips: at(0, 0.47, 0), chest: at(0, 0.68, 0), head: at(0, 0.89, 0), handL: at(0.2, 0.44, 0), handR: at(-0.3, 0.7, 0.2), footL: at(0.1, 0.03, 0), footR: at(-0.1, -5, 0), contacts: ["footL" as const], shoulderL: { up: 4, forward: 0 }, shoulderR: flat, stretch: 9, turn: 0, twist: 0, look: { yaw: 400, pitch: 0 }, elbowL: at(0, 0, -3), elbowR: null, kneeL: null, kneeR: null };
    const one: BeatsAI["beats"][number] = { element: "a", move: "poses", label: "Reaches", start: 0, anticipationSeconds: 0.2, actionSeconds: 1, settleSeconds: 0.3, anticipation: "", action: "", settle: "", endPose: null, path: { shape: "arc", to: { x: 3, y: 0, z: 0 }, height: 1, bend: 0 }, spacing: "ease-in-out", weight: 0.5, driver: "chest", force: "", secondaryAmount: 1, secondary: "", intent: "neutral", feeling: 1, turn: null, catchBy: null, touches: null, arc: 0.6, rig: null, drawings: null, reading: "She wants the jar.", speech: { line: "Hello there", energy: 4, aim: "tease" }, eyes: "happy", mouth: null, poses: [pose, { ...pose, at: 0.1 }] };
    const [b] = mapBeats({ beats: [one] }, [{ id: "a", kind: "character" }], "x");
    expect(b.poses!.map((k) => k.t < 0.7)).toEqual([true, true]);
    expect(b.poses![0].t).toBeLessThan(b.poses![1].t);
    const k = b.poses![1];
    expect([k.stretch, k.shoulders!.L[0], k.balls.footR[1] >= 0, Math.abs(k.look![0]) <= 120]).toEqual([1, 0.09, true, true]);
    expect(k.bends!.elbowL).toEqual([0, 0, -1]);
    expect([b.path.shape, b.speech!.energy, b.speech!.aim, b.face!.eyes, b.reading]).toEqual(["none", 1, "tease", "happy", "She wants the jar."]);
  });
  it("bends a straight line and leaves its ends alone", () => {
    const at = bow([0, 1], [[0, 0, 0], [1, 0, 0]], null, 1);
    expect(Math.hypot(at(0.5)[1], at(0.5)[2])).toBeGreaterThan(0.03);
    for (const t of [0, 1]) expect(Math.hypot(...at(t))).toBeLessThan(1e-9);
  });
});

describe("the motion check", () => {
  const act = (handR: number[][]) => {
    const d = docOf({ beats: [makeBeat("a", "idle", 0, { dur: 1.5 })] });
    setFree(d.beats[0], { balls: { handR: handR.map(([t, x, y, z]) => ({ t, p: [x, y, z] })) } } as Parameters<typeof setFree>[1]);
    return critique(compile(d), d.beats[0], 16 / 9).map((n) => n.text);
  };
  it("sees a hand under the floor and an arm that is too long", () => {
    expect(act([[0.5, -0.2, 0.2, 0.2], [1, -0.2, -0.3, 0.1]]).join()).toContain("under the floor");
    expect(act([[0.5, -0.8, 0.9, 0.2], [1, -1.4, 1, 0.1]]).join()).toContain("farther from the chest");
  });
  it("finds a straight swing and accepts the same swing in an arc", () => {
    const hold = [0.15, -0.21, 0.44, 0.05];
    const line = act([hold, [0.4, -0.22, 0.6, 0.23], [0.55, -0.24, 0.75, 0.4], [0.7, -0.26, 0.9, 0.55], [1, -0.26, 0.9, 0.55]]);
    const arc = act([hold, [0.4, -0.4, 0.5, 0.2], [0.55, -0.48, 0.7, 0.28], [0.7, -0.3, 0.95, 0.3], [1, -0.28, 0.93, 0.3]]);
    expect(line.join()).toContain("straight line");
    expect(arc.join()).not.toContain("straight line");
  });
});

describe("speech", () => {
  it("turns quoted words into a spoken beat, full stops and all", () => {
    const beats = readBeats('Mia walks to the door, then says "Wait. That was EASY!"', docOf({}), "a", 0);
    expect(beats.at(-1)!.move).toBe("talk");
    expect(beats.at(-1)!.speech!.line).toBe("Wait. That was EASY!");
  });
  it("leans on the word in capitals", () => {
    const p = speechPlan("That was EASY for me", 2, 0.5);
    expect(p.syllables.length).toBeGreaterThan(4);
    expect(p.accents.map((a) => a.word)).toEqual(["EASY"]);
  });
  it("moves the mouth and shows a chosen face", () => {
    const d = docOf({ beats: [makeBeat("a", "talk", 0, { dur: 3, speech: { line: "What a beautiful morning to go home", energy: 0.8 }, face: { eyes: "happy" } })] });
    const c = compile(d);
    const mouths = new Set(Array.from({ length: 60 }, (_, i) => faceAt(c, "a", i / 20).mouth));
    expect(mouths.size).toBeGreaterThan(3);
    expect(faceAt(c, "a", 1).eyes).toBe("happy");
  });
});

describe("what the AI is told about the scene", () => {
  it("places things from the actor's side", () => {
    const d = docOf({ elements: [person(), makeElement({ id: "t", kind: "prop", name: "Table", pos: [0, 0, 2] })] });
    const words = sceneWords(compile(d), "a", 0, 16 / 9);
    expect(words).toContain("- Table");
    expect(words).toContain("handR");
  });
});

describe("play", () => {
  const beat = { start: 2, dur: 1 };
  it("loops just the selected beat, from wherever the playhead was", () => {
    expect(tick(0, 0.1, 9, true, true, beat)).toBe(2);
    expect(tick(6, 0.1, 9, true, true, beat)).toBe(2);
    expect(tick(2.5, 0.1, 9, true, false, beat)).toBeCloseTo(2.6);
    expect(tick(2.95, 0.1, 9, true, false, beat)).toBe(2);
  });
  it("plays the beat once when looping is off, and again on the next press", () => {
    expect(tick(2.95, 0.1, 9, false, false, beat)).toBeNull();
    expect(tick(2.95, 0.1, 9, false, true, beat)).toBe(2);
  });
  it("plays everything when no beat is selected", () => {
    expect(tick(2.95, 0.1, 9, true, false)).toBeCloseTo(3.05);
    expect(tick(8.95, 0.1, 9, true, false)).toBe(0);
    expect(tick(8.95, 0.1, 9, false, false)).toBeNull();
    expect(tick(0, 0.1, 0, true, true)).toBeNull();
  });
});
