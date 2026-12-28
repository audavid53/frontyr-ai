// Watches a beat the way an animation supervisor would and says what is wrong, from the motion itself. The AI
// is given these notes and corrects its own work; the same notes are shown beside the beat.
import type { Vec3 } from "@/lib/types";
import { project, shotCamera } from "./compose";
import { ballAt, bodyAt, centreAt, dist, limbs, phases, type Compiled } from "./engine";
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
  const authored = !b.rig && (!!b.free || !!b.poses || !m.gait);

  const f = c.rigs.get(b.id)?.facts;
  if (b.rig && f) {
    // Balance, arcs and lag come out of the springs. What can go wrong is that the action does not do its job.
    if (b.rig.air && !f.air) notes.push({ t: b.start, text: "The wind-up stores too little energy to leave the ground. Sink deeper." });
    if (f.short > 0.02) notes.push({ t: b.start, text: `The jump lands ${f.short.toFixed(2)} body heights short of its end pose. Sink deeper in the wind-up or end closer.` });
    if (f.miss) notes.push({ t: b.start, text: "The hand or foot never meets the object. Put the action pose on it." });
  }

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
  if (authored && (b.poses || b.spacing !== "snap-hold") && !m.airborne) {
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
    for (let i = 1; i <= n && !b.rig && !m.gait && !m.airborne && !(b.free && b.path.shape !== "none"); i++) {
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
  // A foot behind low hips is a kneel: its knee has to be on something.
  once((i) => {
    if (b.rig || m.gait || m.airborne) return null;
    const s = bodyAt(c, el.id, at(i));
    if (!s || dist(all.hips[Math.min(n, i + 4)], all.hips[Math.max(0, i - 4)]) > 0.008 * H) return null;
    const l = limbs(s);
    const [sin, cos] = [Math.sin((s.yaw * Math.PI) / 180), Math.cos((s.yaw * Math.PI) / 180)];
    const side = (["L", "R"] as const).find((k) => {
      const f = sub(all[`foot${k}`][i], all.hips[i]);
      const knee = l[`knee${k}`];
      return f[1] < -0.12 * H && (f[0] * sin + f[2] * cos) / H < -0.13 && (all.hips[i][1] - s.root[1]) / H < 0.36 && knee[1] - s.root[1] > 0.075 * H && !c.doc.elements.some((o) => o.kind === "prop" && Math.abs(o.pos[1] + o.size[1] - knee[1]) < 0.09 * H && Math.hypot(o.pos[0] - knee[0], o.pos[2] - knee[2]) < Math.max(o.size[0], o.size[2]));
    });
    return side ? `The ${side === "L" ? "left" : "right"} knee hangs in the air. Lower the hips to .28 or bring the foot closer.` : null;
  });
  if ((b.poses?.length ?? 0) > 8) notes.push({ t: b.start, text: `${b.poses!.length} key poses is a lot for one beat. Keep the 3 to 6 that tell it, or split the beat.` });
  for (const o of c.doc.elements) {
    if (o.kind !== "prop" || o.attach || o.shape !== "box" || b.rig?.touch?.with === o.id) continue;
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
    const looks = (k: number) => bodyAt(c, el.id, at(k))!;
    const quiet = BALLS.every((x) => dist(all[x][i], all[x][i - 1]) < 0.00003 * H) && Math.abs(looks(i).headYaw - looks(i - 1).headYaw) < 0.05;
    still = quiet ? still + 1 : 0;
    if (still === Math.round(2.5 * FPS)) {
      notes.push({ t: at(i - still), text: "Everything stands dead still for more than two seconds. Let the hold drift a little." });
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

/** What code can put right by itself, without asking the AI to draw anything again. */
export function tidy(b: Beat, notes: MotionNote[]): Beat {
  if (!b.poses || !notes.length) return b;
  const out = structuredClone(b);
  const poses = out.poses!;
  const has = (re: RegExp) => notes.some((n) => re.test(n.text));
  if (has(/under the floor|goes through|slides along|knee hangs/)) out.physics = 1;
  if (has(/straight line/)) out.arc = Math.max(out.arc ?? 0, 0.9);
  if (has(/same frame/)) out.secondary.amount = Math.max(out.secondary.amount, 0.8);
  if (has(/knee hangs/))
    for (const k of poses) {
      const back = (["footL", "footR"] as const).filter((x) => k.balls[x][2] < k.balls.hips[2] - 0.13);
      const drop = k.balls.hips[1] - 0.29;
      if (!back.length || drop <= 0 || drop > 0.12) continue;
      for (const x of BALLS) if (!x.startsWith("foot") && !k.contacts?.includes(x)) k.balls[x][1] -= drop;
    }
  if (has(/arm can reach|too far apart|crushed/))
    for (const k of poses) {
      const reach = (x: Ball, on: Ball, low: number, high: number) => {
        const d = sub(k.balls[x], k.balls[on]);
        const l = Math.hypot(...d) || 1;
        const to = Math.min(high, Math.max(low, l));
        if (to !== l) k.balls[x] = k.balls[on].map((v, i) => v + (d[i] / l) * to) as Vec3;
      };
      reach("chest", "hips", 0.13, 0.28);
      reach("head", "chest", 0.13, 0.28);
      for (const h of ["handL", "handR"] as const) reach(h, "chest", 0, 0.5);
    }
  return out;
}
