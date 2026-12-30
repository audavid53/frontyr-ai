import { describe, expect, it } from "vitest";
import { actOut } from "@/lib/beats/direct";
import { bodyAt, compile, phases } from "@/lib/beats/engine";
import { makeBeat, makeElement } from "@/lib/beats/make";
import { MOVES } from "@/lib/beats/moves";
import { allPhysical } from "@/lib/beats/physical";
import { posesFrom, setPoses } from "@/lib/beats/pose-tools";
import { BALLS, emptyDoc, type AnimDoc, type Beat } from "@/lib/beats/types";

const stage = (beats: Beat[] = [], up = 0): AnimDoc => ({ ...emptyDoc(), elements: [makeElement({ id: "a", kind: "character", name: "Mia", pos: [0, up, 0] })], beats });

describe("every beat of a character runs on the physics", () => {
  for (const m of MOVES.filter((x) => x.region !== "prop"))
    it(`${m.label}: only its poses are given, and it stays above the floor`, () => {
      // What comes down starts high enough to come down from.
      const up = Math.max(0, -m.to[1]);
      const beats = actOut(stage([], up), [makeBeat("a", m.id, 0)]);
      expect(beats.filter((b) => !b.rig || b.poses || b.keys || b.free).map((b) => b.label)).toEqual([]);
      const d = stage(beats, up);
      const c = compile(d);
      for (const b of beats) {
        expect(phases(b).antic, "wind-up").toBeGreaterThan(0);
        for (let t = 0; t <= b.dur; t += 1 / 12) {
          const s = bodyAt(c, "a", b.start + t, true)!;
          for (const x of BALLS) {
            expect(s.balls[x].p.every(Number.isFinite)).toBe(true);
            expect(s.balls[x].p[1], `${x} at ${t.toFixed(2)}`).toBeGreaterThan(0.02);
          }
        }
      }
    });
  it("hands beats that were drawn in key poses to the rig, and leaves locked ones alone", () => {
    const d = stage([makeBeat("a", "cheer", 0), makeBeat("a", "sit", 4)]);
    for (const b of d.beats) setPoses(b, posesFrom(compile(d), b)!);
    const out = allPhysical(d);
    expect(out.beats.some((b) => b.poses)).toBe(false);
    expect(out.beats.every((b) => b.rig)).toBe(true);
    d.beats[0].locks = ["pose"];
    expect(allPhysical(d).beats.find((b) => b.id === d.beats[0].id)!.poses).toBeDefined();
  });
});
