import { describe, expect, it } from "vitest";
import { CAMERA_SKILL } from "@/lib/beats/camera-skill";
import { compose, project } from "@/lib/beats/compose";
import { ballAt, compile } from "@/lib/beats/engine";
import { makeBeat, makeElement, makeShot } from "@/lib/beats/make";
import { cueFromWords, directShots, PACE_INFO, readShotNote, reviewSequence } from "@/lib/beats/shot-plan";
import { emptyDoc, type AnimDoc, type Beat } from "@/lib/beats/types";

const aspect = 16 / 9;
const cast = () => [makeElement({ id: "a", kind: "character", name: "Mia", height: 1.6, pos: [-0.5, 0, 0], facing: 90 }), makeElement({ id: "b", kind: "character", name: "Ben", height: 1.8, pos: [0.5, 0, 0], facing: -90 })];
const docOf = (beats: Beat[]): AnimDoc => ({ ...emptyDoc(), elements: cast(), beats });
const say = (el: string, start: number, dur: number, energy = 0.5) => makeBeat(el, "talk", start, { dur, speech: { line: "Some words.", energy } });
const words = (who: string, text: string, start: number, end: number, x: { line?: string; note?: string; with?: string[] } = {}) => cueFromWords({ who, text, start, end, ...x });
const talk = docOf([say("a", 0, 3), say("b", 3.2, 2), say("a", 5.4, 9), say("b", 14.6, 2.5, 0.9), say("a", 17.3, 2)]);

describe("from script to shots", () => {
  it("covers the scene from end to end, without gaps or overlaps", () => {
    const { shots } = directShots(talk, 0, 20, { aspect });
    expect(shots[0].start).toBe(0);
    shots.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(shots[i].start + shots[i].dur, 5));
    expect(shots.at(-1)!.start + shots.at(-1)!.dur).toBeCloseTo(20, 5);
  });
  it("cuts a fast scene every two to three seconds and lets a calm one flow", () => {
    const chase = Array.from({ length: 8 }, (_, i) => words(i % 2 ? "b" : "a", "sprints down the alley", i * 3, i * 3 + 3));
    const fast = directShots(docOf([]), 0, 24, { aspect, cues: chase });
    const calm = directShots(docOf([]), 0, 24, { aspect, cues: [words("a", "sits by the window", 0, 24)] });
    expect([fast.pace, calm.pace]).toEqual(["fast", "calm"]);
    const mean = 24 / fast.shots.length;
    expect(mean).toBeGreaterThan(1.8);
    expect(mean).toBeLessThan(3.1);
    expect(24 / calm.shots.length).toBeGreaterThan(5);
    expect(Math.max(...fast.shots.map((s) => s.dur))).toBeLessThanOrEqual(PACE_INFO.fast.most + PACE_INFO.fast.least);
  });
  it("lets a pace the director chose win", () => {
    const cues = [words("a", "sits by the window", 0, 24)];
    expect(directShots(docOf([]), 0, 24, { aspect, cues, pace: "tense" }).shots.length).toBeGreaterThan(directShots(docOf([]), 0, 24, { aspect, cues }).shots.length);
  });
  it("opens on the place, shows the listener in a long line, and goes closest on the strongest one", () => {
    const { shots, why } = directShots(talk, 0, 20, { aspect });
    expect([shots[0].size, shots[0].rule]).toEqual(["wide", "two-shot"]);
    expect(shots.some((s) => s.on[0] === "b" && s.start > 5.4 && s.start < 14)).toBe(true);
    expect(shots.find((s) => s.on[0] === "b" && s.start > 14)!.size).toBe("close");
    expect(shots.every((s) => why[s.id])).toBe(true);
  });
  it("has no jump cuts and keeps people on their sides", () => {
    const { shots } = directShots(talk, 0, 20, { aspect });
    expect(reviewSequence(talk, shots, aspect)).toEqual([]);
    const same = [0, 2].map((t) => ({ ...shots[1], id: `x${t}`, start: t, dur: 2 }));
    expect(reviewSequence(talk, same, aspect)[0].text).toMatch(/jump/);
  });
  it("follows the shot note in the script before its own rules", () => {
    expect(readShotNote("Low angle, slow push in, close on her face")).toEqual({ size: "close", rule: "hero", move: { id: "push-in", amount: 1 } });
    expect(readShotNote("something nice")).toEqual({});
    const { shots } = directShots(docOf([]), 0, 9, { aspect, opens: false, cues: [words("a", "looks up", 0, 4), words("b", "waits", 4, 9, { note: "high angle, wide" })] });
    expect([shots.at(-1)!.size, shots.at(-1)!.rule]).toEqual(["wide", "small"]);
  });
  it("cuts where people were moved to new marks, and keeps the marks", () => {
    const marks = { a: { pos: [3, 0, 0] as [number, number, number], facing: 0 } };
    const doc = { ...docOf([say("a", 0, 12)]), shots: [makeShot({ shots: [] }, 6, 6, ["a"], { marks })] };
    expect(directShots(doc, 0, 12, { aspect }).shots.find((s) => s.marks.a)).toMatchObject({ start: 6, marks });
  });
  it("plans any scene of a long film on its own, with nothing in it as well", () => {
    const late = docOf([say("a", 7200, 3), say("b", 7203, 3)]);
    const { shots } = directShots(late, 7200, 7206, { aspect });
    expect(shots[0].start).toBe(7200);
    expect(directShots(docOf([]), 0, 5, { aspect }).shots).toHaveLength(1);
    expect(directShots(docOf([]), 5, 5, { aspect }).shots).toEqual([]);
  });
  it("tells the AI the same numbers", () => {
    expect(CAMERA_SKILL).toContain(`Fast: ${PACE_INFO.fast.least}, ${PACE_INFO.fast.usual}, ${PACE_INFO.fast.most}`);
  });
});

describe("framing two people", () => {
  const d = docOf([]);
  const c = compile(d);
  const over = (on: string[]) => {
    const s = makeShot(d, 0, 2, on, { rule: "over-shoulder", size: "medium" });
    return compose(c, s, aspect);
  };
  it("keeps both on their sides when the answer is shot over the other shoulder", () => {
    const x = (cam: ReturnType<typeof over>, id: string) => project(cam, aspect, ballAt(c, id, "head", 0)).x;
    const [one, two] = [over(["a", "b"]), over(["b", "a"])];
    expect(x(one, "a")).toBeLessThan(x(one, "b"));
    expect(x(two, "a")).toBeLessThan(x(two, "b"));
    expect(x(one, "b") - x(one, "a")).toBeGreaterThan(0.5);
  });
  it("frames a close-up as close as it says", () => {
    const s = makeShot(d, 0, 2, ["a"], { size: "close" });
    s.camera = compose(c, s, aspect);
    const y = (b: "head" | "hips") => project(s.camera, aspect, ballAt(c, "a", b, 0)).y;
    expect(y("head")).toBeGreaterThan(0);
    expect(y("hips")).toBeLessThan(-1);
  });
});
