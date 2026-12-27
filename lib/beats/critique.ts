// Watches a beat the way an animation supervisor would and says what is wrong, from the motion itself. The AI
// is given these notes and corrects its own work; the same notes are shown beside the beat.
import type { Vec3 } from "@/lib/types";
import { project, shotCamera } from "./compose";
import { ballAt, centreAt, dist, phases, type Compiled } from "./engine";
import { shotAt } from "./make";
import { moveOf } from "./moves";
import { BALL_LABEL, BALLS, type Ball, type Beat } from "./types";

export interface MotionNote {
  /** Seconds on the timeline. */
  t: number;
  text: string;
}

const FPS = 24;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Farthest distance from the straight line between the ends, as a share of its length. */
export function bend(ps: Vec3[]): { length: number; share: number } {
  const a = ps[0];
  const d = sub(ps.at(-1)!, a);
  const L = Math.hypot(...d);
  if (L < 1e-6) return { length: 0, share: 1 };
  let far = 0;
  for (const p of ps) {
    const v = sub(p, a);
    const k = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (L * L);
    far = Math.max(far, dist(v, [d[0] * k, d[1] * k, d[2] * k]));
  }
  return { length: L, share: far / L };
}

export function critique(c: Compiled, b: Beat, aspect: number): MotionNote[] {
  const el = c.doc.elements.find((e) => e.id === b.el);
  if (!el || el.kind !== "character") return [];
  const H = el.height;
  const m = moveOf(b.move);
  const dur = phases(b).dur;
  const n = Math.max(3, Math.min(480, Math.round(dur * FPS)));
  const at = (i: number) => b.start + (i / n) * dur;
  const all = Object.fromEntries(BALLS.map((x) => [x, Array.from({ length: n + 1 }, (_, i) => ballAt(c, el.id, x, at(i)))])) as Record<Ball, Vec3[]>;
  const notes: MotionNote[] = [];
  const name = (x: Ball) => BALL_LABEL[x].toLowerCase();
  const authored = !!b.free || !m.gait;

  // Arcs: each swing between two slow moments, seen from the ball it hangs on.
  const swings = (x: Ball, on: Ball) => {
    const rel = all[x].map((p, i) => sub(p, all[on][i]));
    const v = rel.slice(1).map((p, i) => dist(p, rel[i]));
    const out: { from: number; to: number; peak: number; speed: number; ps: Vec3[]; world: Vec3[] }[] = [];
    let from = 0;
    for (let i = 1; i < v.length; i++) {
      const rest = i === v.length - 1 || (v[i] <= v[i - 1] && v[i] < v[i + 1] && v[i] < 0.012 * H);
      if (!rest || i - from < 3) continue;
      const peak = v.slice(from, i + 1).reduce((a, s, k, l) => (s > l[a] ? k : a), 0) + from;
      out.push({ from, to: i, peak, speed: v[peak] / H, ps: rel.slice(from, i + 2), world: all[x].slice(from, i + 2) });
      from = i;
    }
    return out;
  };
  if (authored && b.spacing !== "snap-hold" && !m.airborne) {
    for (const [x, on] of [["handL", "chest"], ["handR", "chest"], ["head", "hips"]] as const)
      for (const s of swings(x, on)) {
        const k = bend(s.ps);
        // A hand that rests on something while the body leans is not travelling at all.
        const w = bend(s.world);
        if (Math.min(k.length, w.length) > 0.16 * H && Math.max(k.share, w.share) < 0.045) notes.push({ t: at(s.from), text: `The ${name(x)} travels ${(k.length / H).toFixed(2)} body heights in a straight line. Give it an arc.` });
      }
    // Everything peaking on the same frame is what makes a move look mechanical.
    const peaks = (["chest", "head", "handL", "handR"] as const).map((x) => swings(x, x === "chest" ? "hips" : x === "head" ? "chest" : "chest").sort((a, d) => d.speed - a.speed)[0]).filter((s) => s && s.speed > 0.016);
    if (peaks.length >= 3 && Math.max(...peaks.map((s) => s.peak)) - Math.min(...peaks.map((s) => s.peak)) <= 1) notes.push({ t: at(peaks[0].peak), text: "Chest, head and hands are all fastest on the same frame. Let one lead and the others arrive 2 to 5 frames later." });
  }

  // Feet.
  for (const x of ["footL", "footR"] as const) {
    let run = 0;
    for (let i = 1; i <= n && !m.gait && !m.airborne && !(b.free && b.path.shape !== "none"); i++) {
      const [p, q] = [all[x][i - 1], all[x][i]];
      const low = Math.min(all.footL[i][1], all.footR[i][1]);
      const slides = q[1] - low < 0.03 * H && q[1] < 0.07 * H + el.pos[1] && Math.hypot(q[0] - p[0], q[2] - p[2]) * (n / dur) > 0.35 * H;
      run = slides ? run + 1 : 0;
      if (run === 4 && b.path.shape === "none") {
        notes.push({ t: at(i), text: `The ${name(x)} slides along the ground. Keep its numbers the same while it carries weight, or lift it.` });
        break;
      }
    }
  }
  const once = (text: (i: number) => string | null) => {
    for (let i = 0; i <= n; i++) {
      const s = text(i);
      if (s) return void notes.push({ t: at(i), text: s });
    }
  };
  once((i) => {
    const x = BALLS.find((k) => all[k][i][1] < -0.02 * H);
    return x ? `The ${name(x)} goes under the floor.` : null;
  });
  once((i) => {
    const x = (["handL", "handR"] as const).find((k) => dist(all[k][i], all.chest[i]) > 0.64 * H);
    return x ? `The ${name(x)} is farther from the chest than the arm can reach.` : null;
  });
  once((i) => {
    const d = dist(all.hips[i], all.chest[i]) / H;
    return d > 0.37 ? "Hips and chest are pulled too far apart." : d < 0.08 ? "Hips and chest are crushed together." : null;
  });
  for (const o of c.doc.elements) {
    if (o.kind !== "prop" || o.attach || o.shape !== "box") continue;
    once((i) => {
      const p = centreAt(c, o.id, at(i));
      const r = -o.facing * (Math.PI / 180);
      const x = (["handL", "handR", "head", "chest", "footL", "footR"] as const).find((k) => {
        const d = sub(all[k][i], p);
        const q = [d[0] * Math.cos(r) + d[2] * Math.sin(r), d[1], -d[0] * Math.sin(r) + d[2] * Math.cos(r)];
        return q.every((v, a) => Math.abs(v) < o.size[a] / 2 - 0.02);
      });
      return x ? `The ${name(x)} goes through ${o.name}.` : null;
    });
  }

  // Life and framing.
  let still = 0;
  for (let i = 1; i <= n && m.id !== "idle"; i++) {
    still = BALLS.every((x) => dist(all[x][i], all[x][i - 1]) < 0.0004 * H) ? still + 1 : 0;
    if (still === Math.round(1.5 * FPS)) {
      notes.push({ t: at(i - still), text: "Everything stands dead still for more than a second. Let the hold drift a little." });
      break;
    }
  }
  const out = Array.from({ length: n + 1 }, (_, i) => i).filter((i) => {
    const shot = shotAt(c.doc, at(i));
    if (!shot) return false;
    const p = project(shotCamera(c, shot, at(i)), aspect, all.head[i]);
    return p.depth <= 0 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
  }).length;
  if (out > n * 0.35 && c.doc.shots.length) notes.push({ t: b.start, text: `The head is outside the picture for ${Math.round((out / (n + 1)) * 100)}% of the beat.` });
  return notes;
}
