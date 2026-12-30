// What one beat does to everything else on the stage. Contact is worked out by itself in the engine. Acting is
// not: other people's reactions are offered as beats and wait for somebody to want them.
import type { Vec3 } from "@/lib/types";
import { ballAt, bodyAt, centreAt, dist, phases, propAt, type Compiled } from "./engine";
import { makeBeat } from "./make";
import { moveOf } from "./moves";
import { physical } from "./physical";
import { stage, mannerOf, type Step } from "./acting";
import { BALLS, type Beat } from "./types";

export interface Reaction {
  /** Stays the same while the beat does, so a dismissed one stays away. */
  id: string;
  who: string;
  text: string;
  beat: Beat;
  /** What follows on from it. */
  more?: Beat[];
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** What one beat sets off in the others, each as a beat of its own on the rig. */
export function reactions(c: Compiled, b: Beat): Reaction[] {
  return offers(c, b).map((r) => {
    const [first, ...more] = physical(c.doc, r.beat);
    return { ...r, beat: first, ...(more.length ? { more } : {}) };
  });
}
function offers(c: Compiled, b: Beat): Reaction[] {
  const actor = c.doc.elements.find((e) => e.id === b.el);
  if (!actor) return [];
  const p = phases(b);
  const n = Math.max(6, Math.min(240, Math.round(p.dur * 24)));
  const when = (i: number) => b.start + (i / n) * p.dur;
  const path = Array.from({ length: n + 1 }, (_, i) => centreAt(c, b.el, when(i)));
  // The loudest moment: a hit, else where the middle of the body is fastest.
  const speeds = path.slice(1).map((q, i) => (dist(q, path[i]) * n) / p.dur);
  const fastest = speeds.indexOf(Math.max(...speeds)) + 1;
  const track = c.tracks.get(b.el);
  const hit = track?.impacts.filter((i) => i.t >= b.start && i.t <= b.start + p.dur).sort((x, y) => y.strength - x.strength)[0];
  const loud = (hit?.strength ?? 0) > 0.45 || Math.max(...speeds) > 2.6 || (b.speech?.energy ?? 0) > 0.8;
  const at = hit?.t ?? when(fastest);
  const out: Reaction[] = [];
  const busy = (id: string, from: number, to: number) => c.doc.beats.some((x) => x.el === id && x.start < to && x.start + x.dur > from);

  for (const o of c.doc.elements) {
    if (o.id === b.el) continue;
    if (o.kind === "character") {
      const s = bodyAt(c, o.id, at);
      if (!s) continue;
      const v = sub(centreAt(c, b.el, at), s.balls.head.p);
      const far = Math.hypot(v[0], v[2]);
      if (far > 6 || busy(o.id, at - 0.1, at + 1.1)) continue;
      const side = ((((Math.atan2(v[0], v[2]) * 180) / Math.PI - s.yaw + 540) % 360) + 360) % 360 - 180;
      const look = Math.max(-75, Math.min(75, side)) * 0.85;
      const down = Math.max(-25, Math.min(35, (Math.atan2(-v[1], far) * 180) / Math.PI));
      if (loud && far < 3.2) {
        out.push({ id: `${b.id}:startle:${o.id}`, who: o.name, text: `${o.name} starts at it, then looks`, beat: startle(c, o.id, at + 0.08, look, down) });
      } else {
        const beat = makeBeat(o.id, "look", at + (b.speech ? 0.35 : 0.22), { label: `Looks at ${actor.name}`, text: `${o.name} notices ${actor.name}.`, dur: Math.min(3, Math.max(1.2, b.start + p.dur - at)) });
        out.push({ id: `${b.id}:look:${o.id}`, who: o.name, text: `${o.name} looks over at ${actor.name}`, beat: notice(c, o.id, beat, look, down) });
      }
    } else if (!o.attach && o.shape !== "tree" && Math.max(...o.size) < 1.3 && actor.kind === "character" && !busy(o.id, at - 0.2, at + 0.8)) {
      const mid = propAt(c, o.id, b.start);
      const r = Math.max(o.size[0], o.size[2]) / 2;
      // A ball that comes into it from the side, at speed, sends it off.
      for (let i = 1; i <= n; i++) {
        const x = BALLS.find((k) => {
          const [q, z] = [ballAt(c, b.el, k, when(i)), ballAt(c, b.el, k, when(i - 1))];
          const d = sub(q, mid.p);
          const go = sub(q, z);
          return Math.hypot(d[0], d[2]) < r + 0.08 && Math.abs(d[1]) < o.size[1] / 2 + 0.03 && (Math.hypot(go[0], go[2]) * n) / p.dur > 1.4;
        });
        if (!x) continue;
        const go = sub(ballAt(c, b.el, x, when(i)), ballAt(c, b.el, x, when(i - 1)));
        const l = Math.hypot(go[0], go[2]) || 1;
        const push = Math.min(1.2, ((l * n) / p.dur) * 0.16);
        out.push({ id: `${b.id}:knock:${o.id}`, who: o.name, text: `${o.name} is knocked away`, beat: makeBeat(o.id, o.shape === "sphere" ? "prop-roll" : "prop-move", when(i), { label: "Knocked away", text: `Knocked by ${actor.name}.`, dur: 0.6, antic: { secs: 0, text: "" }, settle: { secs: 0.1, text: "Stops." }, spacing: "ease-out", path: { shape: "straight", to: [(go[0] / l) * push, 0, (go[2] / l) * push], height: 0, bend: 0 } }) });
        break;
      }
    }
  }
  return out.slice(0, 6);
}

/** Poses that start from however the character is standing or sitting now, moved by small amounts. */
function fromHere(c: Compiled, id: string, beat: Beat, make: (hips: Vec3) => (Pick<Step, "at" | "name" | "ease" | "hold" | "look" | "sh" | "stretch"> & { shift?: Vec3; chest?: Vec3; head?: Vec3; hands?: Vec3 })[]): Beat {
  const s = bodyAt(c, id, beat.start);
  const el = c.doc.elements.find((e) => e.id === id)!;
  if (!s) return beat;
  const yaw = (s.yaw * Math.PI) / 180;
  const local = (p: Vec3): Vec3 => {
    const d = sub(p, s.root).map((v) => v / el.height) as Vec3;
    return [d[0] * Math.cos(yaw) - d[2] * Math.sin(yaw), d[1], d[0] * Math.sin(yaw) + d[2] * Math.cos(yaw)];
  };
  const here = Object.fromEntries(BALLS.map((x) => [x, local(s.balls[x].p)])) as Record<(typeof BALLS)[number], Vec3>;
  const seated = here.hips[1] < 0.42;
  const list = make(here.hips);
  const add = (a: Vec3, d: Vec3 = [0, 0, 0]) => a.map((v, i) => Math.round((v + d[i]) * 1000) / 1000) as Vec3;
  const poses = stage(list.map(({ at, name, ease, hold, look, sh, stretch }) => ({ at, name, ease, hold, look, sh, stretch })), beat.dur).map((k, i) => {
    const m = list[i];
    const hips = add(here.hips, seated ? undefined : m.shift);
    const chest = add(add(here.chest, m.shift), m.chest);
    return { ...k, balls: { ...here, hips, chest, head: add(add(add(here.head, m.shift), m.chest), m.head), handL: add(add(here.handL, m.shift), m.hands), handR: add(add(here.handR, m.shift), m.hands && [-m.hands[0], m.hands[1], m.hands[2]]) }, contacts: [...(["footL", "footR"] as const), ...(seated ? (["hips"] as const) : [])] };
  });
  const who = mannerOf(el.manner);
  return { ...beat, free: undefined, poses, drawnFor: beat.intent, physics: 0.5, arc: 0.5, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, weight: who.weight };
}

function startle(c: Compiled, id: string, at: number, yaw: number, pitch: number): Beat {
  const b = makeBeat(id, "idle", at, { label: "Starts, then looks", text: "Startled by it, then looks to see what it was.", dur: 1.5, antic: { secs: 0.1, text: "Curls in for a blink." }, action: "Jumps back, shoulders up to the ears, and hangs there.", settle: { secs: 0.7, text: "The shoulders come down once the eyes have understood." }, driver: "chest", intent: "neutral", face: { eyes: "shock", mouth: "oh" } });
  return fromHere(c, id, b, () => [
    { name: "Curls in", at: 0.1, ease: "ease-out", stretch: -0.6, sh: [0.03, 0.04], look: [0, 12], chest: [0, -0.02, 0.02] },
    { name: "Thrown back", at: 0.24, ease: "ease-out", hold: 0.32, stretch: 0.6, sh: [0.075, 0], look: [yaw * 0.4, -10], shift: [0, 0.01, -0.03], chest: [0, 0.01, -0.05], head: [0, 0.01, -0.03], hands: [0.09, 0.16, 0.06] },
    { name: "Looks", at: 0.85, ease: "ease-in-out", hold: 0.6, stretch: 0, sh: [0.02, 0.01], look: [yaw, pitch], chest: [0, 0, -0.01], head: [0, 0, 0.01], hands: [0.02, 0.03, 0.03] },
  ]);
}
function notice(c: Compiled, id: string, b: Beat, yaw: number, pitch: number): Beat {
  return fromHere(c, id, { ...b, move: "idle", antic: { secs: 0.12, text: "The eyes go first." }, action: "Turns the head to look.", settle: { secs: b.dur * 0.4, text: "Stays with it." } }, () => [
    { name: "Eyes go", at: 0.14, ease: "ease-out", look: [yaw * 0.2, pitch + 9], head: [0, -0.008, 0.005] },
    { name: "Head follows", at: 0.45, ease: "ease-in-out", hold: Math.max(0.1, b.dur - 0.55), look: [yaw, pitch], sh: [0.006, 0], chest: [Math.sign(yaw) * 0.008, 0, 0.008], head: [Math.sign(yaw) * 0.01, 0, 0.012] },
  ]);
}
export const canReact = (b: Beat) => moveOf(b.move).id !== "idle" || !!b.poses || !!b.speech;
