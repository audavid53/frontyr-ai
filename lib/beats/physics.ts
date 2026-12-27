// What the real world does to drawn poses. Every rule works on the poses, before anything moves, and is mixed in
// by the beat's physics strength (0 leaves the drawing alone). In this order:
//   1. contacts lock: what touches something stays put and rests on its surface,
//   2. nothing goes through the floor or a solid thing,
//   3. a held pose stands over its feet,
//   4. in the air the hips fall the way gravity makes them.
// The fifth, carry-through (loose parts run on past a hard stop), happens in the engine, between the poses.
import type { Vec3 } from "@/lib/types";
import { BALLS, type Ball, type BodyKey } from "./types";

/** A block in the beat's own axes, body heights. */
export interface Solid {
  id: string;
  centre: Vec3;
  half: Vec3;
  /** Degrees, against the beat's axes. */
  yaw: number;
}

const RAD = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** How far each ball's middle stays from a surface. */
export const REST: Record<Ball, number> = { hips: 0.085, chest: 0.1, head: 0.1, handL: 0.03, handR: 0.03, footL: 0.03, footR: 0.03 };
const HANGS: Record<Ball, Ball[]> = { hips: ["chest", "head", "handL", "handR"], chest: ["head", "handL", "handR"], head: [], handL: [], handR: [], footL: [], footR: [] };
const turn = (v: Vec3, deg: number): Vec3 => {
  const s = Math.sin(deg * RAD);
  const c = Math.cos(deg * RAD);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
};
const inside = (o: Solid, p: Vec3): Vec3 => turn([p[0] - o.centre[0], p[1] - o.centre[1], p[2] - o.centre[2]], -o.yaw);
const outside = (o: Solid, q: Vec3): Vec3 => turn(q, o.yaw).map((v, i) => v + o.centre[i]) as Vec3;

/** The top of whatever is right under a point, or the floor. */
export function groundUnder(p: Vec3, solids: Solid[], reach = Infinity): number {
  return Math.max(0, ...solids.filter((o) => {
    const q = inside(o, p);
    const top = o.centre[1] + o.half[1];
    return Math.abs(q[0]) <= o.half[0] && Math.abs(q[2]) <= o.half[2] && top <= p[1] + 0.06 && p[1] - top < reach;
  }).map((o) => o.centre[1] + o.half[1]));
}

/** Out of the block by the shortest way; from its upper half, always up. */
function out(o: Solid, p: Vec3, r: number): Vec3 {
  const q = inside(o, p);
  const deep = o.half.map((h, i) => h + r - Math.abs(q[i]));
  if (deep.some((d) => d <= 0)) return p;
  // Beside or above it by less than its size is still outside: only the middle entering the block's sides counts there.
  if (Math.abs(q[0]) > o.half[0] && Math.abs(q[2]) > o.half[2]) return p;
  const up = q[1] > 0 && Math.abs(q[0]) < o.half[0] && Math.abs(q[2]) < o.half[2] && o.half[1] + r - q[1] < 0.3;
  const axis = up ? 1 : deep[0] < deep[2] ? 0 : 2;
  q[axis] = (q[axis] < 0 ? -1 : 1) * (o.half[axis] + r);
  return outside(o, q);
}

const move = (k: BodyKey, b: Ball, d: Vec3) => {
  for (const x of [b, ...HANGS[b].filter((h) => !k.contacts?.includes(h))]) k.balls[x] = k.balls[x].map((v, i) => v + d[i]) as Vec3;
};

/** The poses as the world would allow them. `gravity` is in body heights a second, squared. */
export function clean(drawn: BodyKey[], solids: Solid[], secs: number, gravity: number, strength: number): BodyKey[] {
  if (strength <= 0 || !drawn.length) return drawn;
  const keys = structuredClone(drawn);
  const touches = (k: BodyKey, b: Ball) => !!k.contacts?.includes(b);
  for (const [i, k] of keys.entries()) {
    // 1. What is said to touch comes to rest on the nearest surface under it.
    for (const b of ["hips", "footL", "footR", "handL", "handR"] as const) {
      if (!touches(k, b)) continue;
      const p = k.balls[b];
      const top = groundUnder([p[0], p[1] + 0.06, p[2]], solids) + REST[b];
      const near = b === "hips" ? 0.14 : 0.1;
      if (Math.abs(top - p[1]) < near) move(k, b, [0, top - p[1], 0]);
    }
    // A foot that hardly shifts between two poses was never lifted.
    const before = keys[i - 1];
    for (const b of ["footL", "footR"] as const) {
      const [p, q] = [before?.balls[b], k.balls[b]];
      if (p && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.05 && q[1] < 0.06 + groundUnder(q, solids)) k.balls[b] = [...p];
    }
    // 2. Nothing goes through anything.
    for (const b of BALLS) {
      let p = k.balls[b];
      for (const o of solids) p = out(o, p, REST[b]);
      p = [p[0], Math.max(p[1], REST[b]), p[2]];
      const d = p.map((v, n) => v - k.balls[b][n]) as Vec3;
      if (Math.hypot(...d) > 1e-4) move(k, b, d);
    }
    // 3. A pose that is held on its feet has its weight over them.
    const feet = (["footL", "footR"] as const).filter((b) => k.balls[b][1] < 0.07 + groundUnder(k.balls[b], solids));
    const held = k.hold > 0.12 || i === keys.length - 1;
    const leaning = touches(k, "hips") || touches(k, "handL") || touches(k, "handR") || k.balls.hips[1] < 0.24;
    if (held && feet.length && !leaning) {
      for (const n of [0, 2] as const) {
        const weight = k.balls.hips[n] * 0.5 + k.balls.chest[n] * 0.32 + k.balls.head[n] * 0.18;
        const at = feet.map((b) => k.balls[b][n]);
        // A bent knee behind carries weight too, so the reach backwards is a little longer.
        const over = weight - clamp(weight, Math.min(...at) - 0.05, Math.max(...at) + 0.09);
        if (Math.abs(over) > 0.005) move(k, "hips", n ? [0, 0, -over] : [-over, 0, 0]);
      }
    }
  }
  // 4. Between the pose that leaves the ground and the one that finds it again, the hips follow a throw.
  const flying = (k: BodyKey) => !k.contacts?.length && (["footL", "footR"] as const).every((b) => k.balls[b][1] > 0.09 + groundUnder(k.balls[b], solids)) && k.balls.hips[1] > 0.3 + groundUnder(k.balls.hips, solids);
  for (let i = 1; i < keys.length - 1; i++) {
    if (!flying(keys[i])) continue;
    const a = i - 1;
    let z = i;
    while (z < keys.length - 1 && flying(keys[z])) z++;
    if (!flying(keys[z])) {
      const from = keys[a].t * secs + keys[a].hold;
      const T = keys[z].t * secs - from;
      for (let j = i; j < z; j++) {
        const t = keys[j].t * secs - from;
        const y0 = keys[a].balls.hips[1];
        const y = y0 + ((keys[z].balls.hips[1] - y0) * t) / T + (gravity / 2) * t * (T - t);
        const d: Vec3 = [0, clamp(y - keys[j].balls.hips[1], -0.4, 0.6), 0];
        for (const b of BALLS) keys[j].balls[b] = keys[j].balls[b].map((v, n) => v + d[n]) as Vec3;
        keys[j].hold = 0;
        keys[j].ease = y >= keys[j - 1].balls.hips[1] ? "ease-out" : "ease-in";
      }
      keys[z].ease = "ease-in";
    }
    i = z;
  }
  const k = clamp(strength, 0, 1);
  return keys.map((x, i) => ({
    ...x,
    ease: k >= 0.5 ? x.ease : drawn[i].ease,
    hold: k >= 0.5 ? x.hold : drawn[i].hold,
    balls: Object.fromEntries(BALLS.map((b) => [b, drawn[i].balls[b].map((v, n) => v + (x.balls[b][n] - v) * k)])) as Record<Ball, Vec3>,
  }));
}
