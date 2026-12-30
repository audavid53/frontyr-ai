import { describe, expect, it } from "vitest";
import { ACTIONS, recipe, retime } from "@/lib/beats/actions";
import { mapBeats, mapRig, type BeatsAI } from "@/lib/beats/ai";
import { castFor } from "@/lib/beats/cast";
import { actOut, readBeats } from "@/lib/beats/direct";
import { ballAt, bodyAt, compile, phases, propAt } from "@/lib/beats/engine";
import { makeElement } from "@/lib/beats/make";
import { depthOf, nudge, nudgesIn, pullRig, setDepth } from "@/lib/beats/rig-edit";
import { runDoc } from "@/lib/beats/sample-run";
import { BALLS, emptyDoc, type AnimDoc } from "@/lib/beats/types";

/** A sentence on an empty stage, as the start page does it. */
function scene(say: string): AnimDoc {
  const d = emptyDoc();
  d.elements = castFor(say, d);
  d.beats = actOut(d, readBeats(say, d, d.elements[0].id, 0));
  return d;
}
const end = (d: AnimDoc) => Math.max(...d.beats.map((b) => b.start + b.dur));

describe("physical actions", () => {
  it("every action plays without a jump, a hole or a foot under the floor", () => {
    for (const id of Object.keys(ACTIONS)) {
      const d = emptyDoc();
      d.elements = [makeElement({ id: "a", kind: "character", name: "Mia" })];
      d.beats = actOut(d, [{ ...readBeats("jumps", d, "a", 0)[0], move: id, text: id, rig: recipe(id)! }]);
      const c = compile(d);
      let was = bodyAt(c, "a", 0, true)!;
      for (let t = 1 / 60; t < end(d) + 0.3; t += 1 / 60) {
        const s = bodyAt(c, "a", t, true)!;
        for (const b of BALLS) {
          expect(s.balls[b].p.every(Number.isFinite), `${id} ${b}`).toBe(true);
          expect(s.balls[b].p[1], `${id} ${b} at ${t}`).toBeGreaterThan(-0.02);
          expect(Math.hypot(...s.balls[b].p.map((v, i) => v - was.balls[b].p[i])), `${id} ${b} at ${t}`).toBeLessThan(0.75);
        }
        was = s;
      }
    }
  });
  it("lands on the crate, then on the ground behind it", () => {
    const d = scene("A robot jumps onto a crate, then backflips off it");
    expect(d.elements.map((e) => e.name)).toEqual(["Robot", "Crate"]);
    const c = compile(d);
    const [up, off] = [...d.beats].sort((a, b) => a.start - b.start);
    expect(off.rig?.flip).toBe("back");
    const on = bodyAt(c, up.el, off.start, true)!;
    expect(on.root[1]).toBeCloseTo(0.7, 1);
    const done = bodyAt(c, up.el, end(d), true)!;
    expect(done.root[1]).toBeCloseTo(0, 1);
    expect(done.balls.footL.p[1]).toBeLessThan(0.1);
    // Backwards is towards where it came from.
    expect(Math.hypot(done.root[0], done.root[2])).toBeLessThan(Math.hypot(on.root[0], on.root[2]) - 0.7);
  });
  it("throws over the shoulder, away from the body and not into the floor", () => {
    const d = scene("A girl throws a ball");
    const c = compile(d);
    const [girl, ball] = d.elements;
    const b = d.beats[0];
    const p = phases(b);
    let top = 0;
    for (let t = p.antic; t < p.antic + p.action; t += 1 / 48) top = Math.max(top, ballAt(c, girl.id, "handR", b.start + t)[1] - ballAt(c, girl.id, "chest", b.start + t)[1]);
    expect(top).toBeGreaterThan(0.6);
    const at = c.rigs.get(b.id)!.release!;
    expect(propAt(c, ball.id, at + 0.12).p[1]).toBeGreaterThan(0.4);
    expect(Math.hypot(propAt(c, ball.id, at + 0.5).p[0], propAt(c, ball.id, at + 0.5).p[2])).toBeGreaterThan(3);
  });
  it("kicks, pushes and carries on from one to the next", () => {
    for (const [say, far] of [["A knight kicks the ball", 1.5], ["A robot pushes a crate", 0.2]] as const) {
      const d = scene(say);
      const c = compile(d);
      const thing = d.elements[1];
      const p = propAt(c, thing.id, end(d) + 0.5).p;
      expect(Math.hypot(p[0] - thing.pos[0], p[2] - thing.pos[2]), say).toBeGreaterThan(far);
    }
  });
  it("a deeper wind-up jumps higher", () => {
    const d = scene("A man jumps");
    const rise = (depth: number) => {
      const x = structuredClone(d);
      x.beats[0].rig = { ...setDepth(d.beats[0].rig!, depth, 0.5), power: 1 };
      return compile(x).rigs.get(x.beats[0].id)!.facts.rise;
    };
    expect(rise(1)).toBeGreaterThan(rise(0.4) * 1.2);
    expect(depthOf(setDepth(d.beats[0].rig!, 0.5, 0.5))).toBeCloseTo(0.5, 1);
  });
});

describe("Crate run sample", () => {
  it("is a chain of single actions that reaches the ball", () => {
    const d = runDoc();
    expect(d.beats.filter((b) => b.rig).length).toBeGreaterThanOrEqual(4);
    const c = compile(d);
    expect(propAt(c, "ball", end(d)).p[0]).toBeGreaterThan(6);
  });
});

describe("directing a physical action", () => {
  it("pulls one part and leaves the others", () => {
    const r = scene("A man punches").beats[0].rig!;
    const n = pullRig(r, "action", "handR", [0, 0.1, 0], 0.5);
    expect(n.action!.handR[1]).toBeCloseTo(r.action!.handR[1] + 0.1, 2);
    expect(n.action!.footL).toEqual(r.action!.footL);
    expect(n.windup).toEqual(r.windup);
    const moved = pullRig(r, "end", "base", [0.3, 5, 0.2], 0.5);
    expect(moved.end.footL[1]).toBe(r.end.footL[1]);
    expect(moved.end.hips[0]).toBeCloseTo(r.end.hips[0] + 0.3, 2);
  });
  it("reads short notes, and only those", () => {
    expect(nudgesIn("make it a bit bigger and snappier")).toEqual(["bigger", "snappier"]);
    expect(nudgesIn("Slower.")).toEqual(["slower"]);
    expect(nudgesIn("more")).toEqual(["bigger"]);
    expect(nudgesIn("jumps onto the table")).toBeNull();
    const b = scene("A man jumps").beats[0];
    expect(nudge(b, "bigger").rig!.power).toBeGreaterThan(b.rig!.power);
    expect(nudge(b, "slower").dur).toBeGreaterThan(b.dur);
  });
  it("keeps what follows behind a beat that takes longer", () => {
    const d = scene("A man jumps, then waves");
    const [a, z] = [...d.beats].sort((x, y) => x.start - y.start);
    const x = structuredClone(d);
    x.beats.find((b) => b.id === a.id)!.rig!.holds = { windup: 12 };
    const n = retime(x, [a.id]);
    expect(n.beats.find((b) => b.id === z.id)!.start).toBeGreaterThan(z.start + 0.3);
  });
});

describe("who a sentence brings on stage", () => {
  it("brings what is missing and nothing twice", () => {
    const d = emptyDoc();
    d.elements = castFor("A knight kicks the ball", d);
    expect(d.elements.map((e) => [e.name, e.kind])).toEqual([["Knight", "character"], ["Ball", "prop"]]);
    expect(castFor("the knight jumps over the ball", d)).toEqual([]);
    expect(castFor("he jumps onto a crate", d).map((e) => e.name)).toEqual(["Crate"]);
    expect(castFor("says “bring me a chair”", d)).toEqual([]);
    expect(castFor("jumps", emptyDoc())).toHaveLength(1);
  });
});

describe("physical actions from the AI", () => {
  const V = (x: number, y: number, z: number) => ({ x, y, z });
  const stance = (h: number) => ({ hips: V(0, h, 0), head: V(0, 9, 0), handL: V(0.2, 0.5, 0), handR: V(-0.2, 0.5, 0), footL: V(0.1, -1, 0), footR: V(-0.1, 0.03, 0), turn: NaN, look: null });
  it("clamps what it drew and drops objects it made up", () => {
    const r = mapRig({ start: null, power: 9, again: 99, air: false, windup: stance(0.3), action: null, end: stance(0.47), flip: "back", fall: false, snap: 7, holdWindup: 900, holdAction: 0, touch: { kind: "hit", limb: "handR", with: "ghost" } }, new Set(["ball"]));
    expect(r.touch).toBeUndefined();
    expect(r.flip).toBeUndefined();
    expect(r.snap).toBe(1);
    expect(r.power).toBe(2);
    expect(r.holds!.windup).toBe(24);
    expect(r.windup.footL[1]).toBeGreaterThan(0);
    expect(r.windup.turn).toBe(0);
    expect(r.windup.head[1] - r.windup.hips[1]).toBeLessThan(0.46);
  });
  it("becomes a beat the rig plays", () => {
    const one: BeatsAI["beats"][number] = { element: "a", move: "rig", rig: { start: null, power: 1, again: 0, air: true, windup: stance(0.28), action: null, end: stance(0.47), flip: null, fall: false, snap: 0.3, holdWindup: 2, holdAction: 0, touch: null }, drawings: 2, label: "Springs up", start: 0, anticipationSeconds: 0.3, actionSeconds: 0.5, settleSeconds: 0.4, anticipation: "", action: "", settle: "", endPose: null, path: { shape: "arc", to: { x: 3, y: 0, z: 0 }, height: 1, bend: 0 }, spacing: "ease-in-out", weight: 0.5, driver: "hips", force: "", secondaryAmount: 0.6, secondary: "", intent: "neutral", feeling: 0, turn: null, catchBy: null, touches: null, reading: "", speech: null, eyes: null, mouth: null };
    const [b] = mapBeats({ beats: [one] }, [makeElement({ id: "a", kind: "character", name: "Mia" })], "springs up");
    expect(b.rig?.air).toBe(true);
    expect(b.on).toBe(2);
    expect(b.path.shape).toBe("none");
  });
});
