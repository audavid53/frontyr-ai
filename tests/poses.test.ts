import { describe, expect, it } from "vitest";
import { actSit, findSeat, MANNERS } from "@/lib/beats/acting";
import { CAMERA_MOVE_INFO } from "@/lib/beats/camera-moves";
import { shotCamera } from "@/lib/beats/compose";
import { critique, tidy } from "@/lib/beats/critique";
import { actOut, easeByRole, readBeats } from "@/lib/beats/direct";
import { ballAt, bodyAt, compile, dist, limbs, phases, poseTimes } from "@/lib/beats/engine";
import { closest, measure } from "@/lib/beats/library";
import { makeBeat, makeElement, makeShot } from "@/lib/beats/make";
import { addPose, LAYER_HANDLES, posesFrom, pullHandle, rephase, setPoses, splitPoses } from "@/lib/beats/pose-tools";
import { reactions } from "@/lib/beats/react";
import { sitsDoc } from "@/lib/beats/sample-sits";
import { BALLS, CAMERA_MOVES, emptyDoc, type AnimDoc, type Ball, type Beat } from "@/lib/beats/types";

const person = (over = {}) => makeElement({ id: "a", kind: "character", name: "Mia", ...over });
const docOf = (over: Partial<AnimDoc> = {}): AnimDoc => ({ ...emptyDoc(), elements: [person()], ...over });
const chair = (z = 0) => [
  makeElement({ id: "seat", kind: "prop", name: "Chair", size: [0.48, 0.45, 0.46], pos: [0, 0, z] }),
  makeElement({ id: "back", kind: "prop", name: "Chair back", size: [0.48, 0.95, 0.05], pos: [0, 0, z - 0.25] }),
];
const seated = (manner?: string, text = "sits") => {
  const d = docOf({ elements: [person({ manner, pos: [0, 0, 0.45] }), ...chair()] });
  d.beats = [actSit(compile(d), makeBeat("a", "sit", 0, { text }))];
  return d;
};
/** The same beat on key poses. */
const posed = (move: string, over: Partial<Beat> = {}) => {
  const d = docOf({ beats: [makeBeat("a", move, 0, over)] });
  setPoses(d.beats[0], posesFrom(compile(d), d.beats[0])!);
  return d;
};

describe("key poses", () => {
  it("hold a ready-made move in a handful of drawings", () => {
    for (const move of ["crouch", "pick", "jump", "kneel"]) {
      const was = docOf({ beats: [makeBeat("a", move, 0)] });
      const now = posed(move);
      const [a, b] = [compile(was), compile(now)];
      expect(now.beats[0].poses!.length, move).toBeLessThanOrEqual(8);
      let off = 0;
      for (let i = 0; i <= 30; i++) for (const x of ["hips", "head"] as const) off += dist(ballAt(a, "a", x, (was.beats[0].dur * i) / 30), ballAt(b, "a", x, (was.beats[0].dur * i) / 30)) / 62 / 1.7;
      expect(off, move).toBeLessThan(0.05);
    }
  });
  it("never jump between frames", () => {
    const d = seated("elegant");
    const c = compile(d);
    for (const x of BALLS) for (let t = 0; t < d.beats[0].dur + 0.3; t += 1 / 60) expect(dist(ballAt(c, "a", x, t), ballAt(c, "a", x, t + 1 / 60)), `${x} ${t}`).toBeLessThan(0.14);
  });
  it("travel into each pose with that pose's own easing", () => {
    const d = posed("crouch");
    const poses = d.beats[0].poses!;
    const half = (ease: "ease-in" | "ease-out") => {
      poses.forEach((k) => ((k.ease = ease), (k.stretch = 0)));
      const c = compile(d);
      const i = poses.reduce((m, k, n) => (n && Math.abs(k.balls.hips[1] - poses[n - 1].balls.hips[1]) > Math.abs(poses[m].balls.hips[1] - poses[m - 1].balls.hips[1]) ? n : m), 1);
      const ts = poseTimes(d.beats[0]);
      const y = (t: number) => bodyAt(c, "a", t, true)!.balls.hips.p[1];
      const [a, z] = [ts[i - 1].t + ts[i - 1].hold, ts[i].t];
      return (y((a + z) / 2) - y(a)) / (y(z) - y(a));
    };
    expect(half("ease-out")).toBeGreaterThan(half("ease-in") + 0.2);
  });
  it("can be added, split and given another wind-up without changing the drawings", () => {
    const d = seated();
    const b = d.beats[0];
    const c = compile(d);
    const at = b.poses![1].t * b.dur + 0.08;
    expect(addPose(c, b, at)!.length).toBe(b.poses!.length + 1);
    const [one, two] = splitPoses(c, b, 1)!;
    expect(one.at(-1)!.t).toBe(1);
    const e = structuredClone(d);
    e.beats = [{ ...b, dur: 1, poses: one, antic: { ...b.antic, secs: 0 }, settle: { ...b.settle, secs: 0 } }, { ...b, id: "two", start: 1, dur: b.dur - 1, poses: two, antic: { ...b.antic, secs: 0 }, settle: { ...b.settle, secs: 0 } }];
    const g = compile(e);
    expect(dist(ballAt(c, "a", "hips", b.dur), ballAt(g, "a", "hips", b.dur))).toBeLessThan(0.03);
    const before = JSON.stringify(b.poses!.map((k) => k.balls));
    rephase(b, b.antic.secs * 1.5, b.settle.secs);
    expect(JSON.stringify(b.poses!.map((k) => k.balls))).toBe(before);
    expect(b.poses!.every((k, i, l) => !i || k.t > l[i - 1].t)).toBe(true);
  });
  it("give the driver no constant spacing in acting", () => {
    expect(easeByRole(seated().beats[0]).some((k) => k.ease === "constant")).toBe(false);
  });
});

describe("the pose tool", () => {
  const d = seated();
  const body = bodyAt(compile(d), "a", d.beats[0].dur, true)!;
  const key = d.beats[0].poses!.at(-1)!;
  const moved = (h: Parameters<typeof pullHandle>[1]) => {
    const k = pullHandle(key, h, [0.03, 0.04, 0.02], body);
    return { k, balls: BALLS.filter((x) => dist(k.balls[x], key.balls[x]) > 1e-6) };
  };
  it("keeps elbows and knees apart from hands and feet", () => {
    expect(LAYER_HANDLES.bends.some((h) => (BALLS as readonly string[]).includes(h))).toBe(false);
    for (const h of LAYER_HANDLES.bends) {
      expect(moved(h).balls, h).toEqual([]);
      expect(moved(h).k.bends![h as "kneeL"], h).toBeTruthy();
    }
    for (const h of LAYER_HANDLES.ends) expect(moved(h).balls, h).toEqual([h]);
  });
  it("turns a knee to where it was pulled and leaves the foot down", () => {
    const e = structuredClone(d);
    const p = e.beats[0].poses!.at(-1)!;
    e.beats[0].poses![e.beats[0].poses!.length - 1] = pullHandle(p, "kneeL", [0.15, 0, 0], body);
    const now = bodyAt(compile(e), "a", e.beats[0].dur, true)!;
    expect(limbs(now).kneeL[0]).toBeGreaterThan(limbs(body).kneeL[0] + 0.04);
    expect(dist(now.balls.footL.p, body.balls.footL.p)).toBeLessThan(0.005);
  });
  it("does not stretch a neck", () => {
    const k = pullHandle(key, "head", [0, 1, 0], body);
    expect(dist(k.balls.head, k.balls.chest)).toBeLessThan(0.29);
  });
});

describe("a plain “sits”", () => {
  it("lands on the seat in every manner, and no two manners look alike", () => {
    const ends = MANNERS.map((m) => {
      const d = seated(m.id);
      const c = compile(d);
      const b = d.beats[0];
      const s = bodyAt(c, "a", b.dur)!;
      expect(s.balls.hips.p[1], m.id).toBeCloseTo(0.45 + 0.085 * 1.7, 1);
      expect(Math.abs(s.balls.hips.p[2]), m.id).toBeLessThan(0.2);
      expect(b.poses!.length, m.id).toBeLessThanOrEqual(8);
      expect(b.poses!.some((k) => (k.stretch ?? 0) < -0.3), `${m.id} squashes`).toBe(true);
      expect(critique(c, b, 16 / 9).filter((n) => /through|under|reach|crushed|knee/.test(n.text)), m.id).toEqual([]);
      return [b.dur, b.poses![0].t, ...s.balls.chest.p, ...s.balls.head.p, ...s.balls.handR.p];
    });
    for (let i = 0; i < ends.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(...ends[i].map((v, n) => v - ends[j][n])), `${MANNERS[i].id} ${MANNERS[j].id}`).toBeGreaterThan(0.1);
  });
  it("listens to the words, then the character, then the build", () => {
    const secs = (manner?: string, text?: string) => seated(manner, text).beats[0].dur;
    expect(secs("tough", "sits, exhausted")).toBe(secs("worn"));
    expect(secs("worn")).not.toBe(secs());
  });
  it("takes the chair behind it, not the table in front", () => {
    const d = docOf({ elements: [person({ pos: [0, 0, 0.45] }), ...chair(), makeElement({ id: "t", kind: "prop", name: "Table", size: [0.9, 0.6, 0.45], pos: [0, 0, 0.85] })] });
    const b = actSit(compile(d), makeBeat("a", "sit", 0, { text: "sits" }));
    expect(b.poses!.at(-1)!.balls.hips[2]).toBeLessThan(-0.15);
    expect(findSeat([])).toBeNull();
  });
  it("comes out of plain words", () => {
    const d = docOf({ elements: [person({ pos: [0, 0, 0.45] }), ...chair()] });
    const [b] = actOut(d, readBeats("Mia sits down, tired", d, "a", 0));
    // Directed as a first pose, a wind-up and a last pose. The physics has the rest.
    expect([!!b.rig, b.poses]).toEqual([true, undefined]);
    expect(b.rig!.end.hips[1]).toBeLessThan(0.42);
    expect(b.reading).toContain("worn out");
  });
});

describe("the eight sits", () => {
  const d = sitsDoc();
  const c = compile(d);
  it("run as one project on the physics: one shot each, nobody going through anything", () => {
    expect([d.beats.filter((b) => !b.rig && b.poses).length, d.shots.length]).toEqual([0, 8]);
    for (const b of d.beats) expect(critique(c, b, 16 / 9).filter((n) => !/same frame/.test(n.text)).map((n) => `${b.id} ${n.text}`)).toEqual([]);
  });
});

describe("physics clean-up", () => {
  it("lifts a hand out of a block, more with more strength, and leaves the drawing alone", () => {
    const d = docOf({ elements: [person(), makeElement({ id: "box", kind: "prop", name: "Box", size: [1, 0.8, 0.5], pos: [0, 0, 0.6] })], beats: [makeBeat("a", "idle", 0, { dur: 1 })] });
    const b = d.beats[0];
    setPoses(b, posesFrom(compile(d), b)!);
    b.poses!.forEach((k) => (k.balls.handR = [-0.1, 0.4, 0.3]));
    const drawn = JSON.stringify(b.poses);
    const y = (p: number) => ((b.physics = p), ballAt(compile(d), "a", "handR", 1)[1]);
    const [off, half, full] = [y(0), y(0.5), y(1)];
    expect(half).toBeGreaterThan(off + 0.02);
    expect(full).toBeGreaterThan(0.78);
    expect(JSON.stringify(b.poses)).toBe(drawn);
  });
});

describe("kneeling", () => {
  it("puts a knee on the floor", () => {
    for (const [move, both] of [["kneel", false], ["kneel-both", true]] as const) {
      const d = docOf({ beats: [makeBeat("a", move, 0)] });
      const s = limbs(bodyAt(compile(d), "a", d.beats[0].dur)!);
      const down = [s.kneeL[1], s.kneeR[1]].filter((y) => y < 0.16).length;
      expect(down, move).toBe(both ? 2 : 1);
      expect(critique(compile(d), d.beats[0], 1.7).filter((n) => /knee/.test(n.text))).toEqual([]);
    }
  });
  it("tells a floating knee and puts it right without the AI", () => {
    const d = posed("kneel");
    const b = d.beats[0];
    for (const k of b.poses!.slice(-2)) for (const x of BALLS) if (!x.startsWith("foot")) k.balls[x as Ball][1] += 0.06;
    const notes = critique(compile(d), b, 1.7);
    if (notes.some((n) => /knee hangs/.test(n.text))) {
      d.beats = [tidy(b, notes)];
      expect(critique(compile(d), d.beats[0], 1.7).filter((n) => /knee hangs/.test(n.text))).toEqual([]);
    } else expect.fail("the floating knee was not seen");
  });
});

describe("spacing", () => {
  it("changes every move, crouching included", () => {
    for (const move of ["crouch", "pick", "kneel"]) {
      const at = (spacing: Beat["spacing"]) => {
        const d = docOf({ beats: [makeBeat("a", move, 0, { spacing })] });
        const p = phases(d.beats[0]);
        return ballAt(compile(d), "a", "chest", p.antic + p.action * 0.5);
      };
      expect(dist(at("ease-in"), at("ease-out")), move).toBeGreaterThan(0.03);
    }
  });
});

describe("camera moves", () => {
  const d = docOf({ beats: [makeBeat("a", "walk", 0)] });
  const c = compile(d);
  it("all look at something, keep above the floor and never jump", () => {
    for (const id of CAMERA_MOVES) {
      expect(CAMERA_MOVE_INFO[id].label).toBeTruthy();
      const s = makeShot(d, 0, 2, ["a"], { move: { id, amount: 1 } });
      let last = shotCamera(c, s, 0);
      const first = last;
      let far = 0;
      for (let t = 1 / 48; t < 2; t += 1 / 48) {
        const now = shotCamera(c, s, t);
        expect([...now.pos, ...now.target, now.fov].every(Number.isFinite), id).toBe(true);
        expect(now.pos[1], id).toBeGreaterThan(0.05);
        expect(dist(now.pos, last.pos), `${id} ${t}`).toBeLessThan(1.6);
        far = Math.max(far, dist(now.pos, first.pos));
        last = now;
      }
      expect(far, id).toBeGreaterThan(0.1);
    }
  });
  it("share their travel out by the shot's spacing, and can run backwards", () => {
    const still = docOf();
    const k = compile(still);
    const at = (over: object, t: number) => shotCamera(k, makeShot(still, 0, 2, ["a"], { move: { id: "push-in", amount: 1 }, ...over }), t).pos[2];
    expect(at({ spacing: "ease-out" }, 0.6)).toBeLessThan(at({ spacing: "ease-in" }, 0.6) - 0.1);
    expect(at({ move: { id: "push-in", amount: 1, reverse: true } }, 0)).toBeCloseTo(at({}, 1.999), 1);
  });
});

describe("references and reactions", () => {
  it("measures a beat and finds it again by its words", () => {
    const d = seated("worn", "sits, exhausted");
    d.beats[0].label = "Collapses";
    const m = measure(compile(d), d.beats[0]);
    expect(m.secs.ready + m.secs.move + m.secs.rest).toBeCloseTo(d.beats[0].dur, 1);
    expect(m.name).toContain("Collapses");
    expect(closest("collapses exhausted", [m])[0].id).toBe(m.id);
  });
  it("offers what the others could do and adds nothing by itself", () => {
    const d = docOf({ elements: [person(), person({ id: "b", name: "Bo", pos: [1.6, 0, 0] })], beats: [makeBeat("a", "talk", 0, { dur: 2, speech: { line: "WATCH OUT!", energy: 1 } })] });
    const list = reactions(compile(d), d.beats[0]);
    expect(list.some((r) => r.beat.el === "b")).toBe(true);
    expect(d.beats).toHaveLength(1);
  });
});
