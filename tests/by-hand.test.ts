import { describe, expect, it } from "vitest";
import { change, goBy, insertBeat, newBeat, ownerOf, posed, pull, wayOf, written } from "@/lib/beats/by-hand";
import { bodyAt, compile } from "@/lib/beats/engine";
import { makeElement, makeShot } from "@/lib/beats/make";
import { shotFrom } from "@/lib/beats/shot-words";
import { emptyDoc, type AnimDoc, type Beat } from "@/lib/beats/types";

const stage = (beats: Beat[] = []): AnimDoc => ({ ...emptyDoc(), elements: [makeElement({ id: "a", kind: "character", name: "Mia" })], beats });
const start = () => {
  const d = stage();
  return stage([newBeat(d, "a", 0)]);
};
const at = (d: AnimDoc, t: number) => bodyAt(compile(d), "a", t, true)!;
const only = (d: AnimDoc, i = 0) => d.beats[i];

describe("a beat made by hand", () => {
  it("starts and ends as the character stands, and only holds what physics starts from", () => {
    const d = start();
    const b = only(d);
    expect([b.poses, b.keys, b.free, b.rig!.auto]).toEqual([undefined, undefined, undefined, true]);
    const [p, q] = [at(d, 0).balls.hips.p, at(d, b.dur).balls.hips.p];
    expect(Math.hypot(...p.map((v, i) => v - q[i]))).toBeLessThan(0.06);
  });
  it("gets from the first pose to the last by physics: it winds up, and it never moves at one speed", () => {
    let d = start();
    d = change(d, only(d).id, (b) => posed(compile(d), b, "end", "sit"));
    const b = only(d);
    expect(b.label).toBe("Sitting");
    const ys = Array.from({ length: Math.round(b.dur * 24) }, (_, i) => at(d, i / 24).balls.hips.p[1]);
    expect(ys.at(-1)!).toBeLessThan(ys[0] * 0.75);
    const steps = ys.slice(1).map((y, i) => Math.abs(y - ys[i]));
    const line = Math.abs(ys.at(-1)! - ys[0]) / steps.length;
    expect(Math.max(...steps)).toBeGreaterThan(line * 1.6);
  });
  it("works the wind-up out again when the last pose changes, until somebody pulls it", () => {
    let d = start();
    const id = only(d).id;
    const before = written(compile(d), only(d)).windup.hips;
    d = change(d, id, (b) => pull(compile(d), b, "end", "base", [0, 0, 1.2]));
    const auto = written(compile(d), only(d)).windup.hips;
    expect(auto[2]).toBeLessThan(before[2] - 0.02);
    d = change(d, id, (b) => pull(compile(d), b, "windup", "hips", [0, -0.2, 0]));
    expect(only(d).rig!.auto).toBeUndefined();
    const mine = only(d).rig!.windup.hips;
    expect(mine[1]).toBeLessThan(auto[1]);
    d = change(d, id, (b) => pull(compile(d), b, "end", "base", [0, 0, 0.4]));
    expect(only(d).rig!.windup.hips).toEqual(mine);
  });
  it("takes a first pose of its own", () => {
    let d = start();
    d = change(d, only(d).id, (b) => posed(compile(d), b, "start", "crouch"));
    expect(at(d, 0).balls.hips.p[1]).toBeLessThan(at(start(), 0).balls.hips.p[1] - 0.15);
  });
  it("shares the pose between two beats", () => {
    let d = start();
    d = change(d, only(d).id, (b) => posed(compile(d), b, "end", "crouch"));
    d.beats.push(newBeat(d, "a", only(d).dur));
    expect(ownerOf(d, only(d, 1), "start")).toMatchObject({ beat: { id: only(d).id }, tab: "end" });
    // It carries on from the crouch.
    expect(only(d, 1).rig!.end.hips[1]).toBeCloseTo(only(d).rig!.end.hips[1], 1);
  });
  it("gets to the same place walking, running or jumping", () => {
    let d = start();
    const id = only(d).id;
    d = change(d, id, (b) => pull(compile(d), b, "end", "base", [1.5, 0, 2]));
    for (const way of ["walk", "jump", "run", "ground"] as const) {
      d = change(d, id, (b) => goBy(compile(d), b, way));
      const b = only(d);
      expect(wayOf(b)).toBe(way);
      const p = at(d, b.dur).balls;
      const mid = [0, 2].map((i) => (p.footL.p[i] + p.footR.p[i]) / 2);
      expect(Math.hypot(mid[0] - 1.5, mid[1] - 2), way).toBeLessThan(0.25);
      const top = Math.max(...Array.from({ length: 40 }, (_, i) => Math.min(...(["footL", "footR"] as const).map((f) => at(d, (b.dur * i) / 40).balls[f].p[1]))));
      if (way === "jump") expect(top).toBeGreaterThan(0.2);
    }
  });
  it("makes a walk last as long as its way when the end is pulled further", () => {
    let d = start();
    const id = only(d).id;
    d = change(d, id, (b) => goBy(compile(d), b, "walk"));
    const was = only(d).dur;
    d = change(d, id, (b) => pull(compile(d), b, "end", "base", [0, 0, 2]));
    expect(only(d).dur).toBeGreaterThan(was * 1.4);
  });
});

describe("a shot changed by words", () => {
  const shot = makeShot({ shots: [] }, 0, 2, ["a"]);
  it("reads the size, the place in the picture and the move", () => {
    expect(shotFrom("close-up on a third, push in slowly", shot)).toMatchObject({ size: "close", rule: "thirds", move: { id: "push-in", amount: 0.6 } });
    expect(shotFrom("wide, camera follows", shot)).toMatchObject({ size: "wide", move: { id: "side-tracking" } });
  });
  it("leaves it alone when nothing is said about the camera, or one person is asked to be two", () => {
    expect(shotFrom("she is happy", shot)).toBeNull();
    expect(shotFrom("two-shot", shot)).toBeNull();
  });
});

describe("putting a beat between others", () => {
  it("starts after what is going on and moves the rest along", () => {
    let d = start();
    d = { ...d, beats: [{ ...only(d), id: "one", dur: 1 }, { ...only(d), id: "two", start: 1.2, dur: 1 }] };
    const out = insertBeat(d, "a", 0.5, "new");
    const [one, two, mine] = ["one", "two", "new"].map((id) => out.beats.find((b) => b.id === id)!);
    expect([one.start, mine.start]).toEqual([0, 1]);
    expect(two.start).toBeCloseTo(mine.start + mine.dur, 2);
  });
  it("only adds one after the last", () => expect(insertBeat(start(), "a", 9, "new").beats.map((b) => b.start)).toEqual([0, 9]));
});
