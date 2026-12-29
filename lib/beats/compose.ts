// Layout: placing the camera and the cast of one shot by composition rules, and checking the result.
// Everything is measured by projecting real positions through the shot's camera, never guessed.
import { clamp } from "@/lib/utils";
import type { Vec3 } from "@/lib/types";
import { ballAt, bodyAt, centreAt, rotY, spacingAt, type Compiled } from "./engine";
import { moveCamera, type Subject } from "./camera-moves";
import type { AnimDoc, AnimElement, CameraSetup, Composition, Shot, Size } from "./types";

const RAD = Math.PI / 180;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mixCam = (a: CameraSetup, b: CameraSetup, k: number): CameraSetup => ({ pos: add(a.pos, sub(b.pos, a.pos), k), target: add(a.target, sub(b.target, a.target), k), fov: a.fov + (b.fov - a.fov) * k, ...(a.roll || b.roll ? { roll: (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * k } : {}) });

export const COMPOSITION_INFO: Record<Composition, { label: string; blurb: string }> = {
  thirds: { label: "Rule of thirds", blurb: "The subject on a third, with space on the side they look or move to." },
  centre: { label: "Centred", blurb: "Dead centre. Formal, comic or confrontational." },
  lead: { label: "Lead room", blurb: "Near one edge with the whole path open in front." },
  hero: { label: "Hero, low", blurb: "Camera near the ground looking up. Power." },
  small: { label: "Small, high", blurb: "Camera above, subject low in a big frame. Vulnerable." },
  diagonal: { label: "Diagonal", blurb: "Three-quarter angle, so movement crosses the frame in depth." },
  "two-shot": { label: "Two-shot", blurb: "Both characters, balanced either side of the middle." },
  "over-shoulder": { label: "Over the shoulder", blurb: "Past one character onto the other." },
  free: { label: "By hand", blurb: "Exactly where you put it." },
};
export const SIZE_INFO: Record<Size, { label: string; frame: number; middle: number }> = {
  wide: { label: "Wide", frame: 2.5, middle: 0.62 },
  full: { label: "Full body", frame: 1.45, middle: 0.54 },
  medium: { label: "Waist up", frame: 0.8, middle: 0.72 },
  close: { label: "Close-up", frame: 0.44, middle: 0.86 },
};

interface Basis {
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
}
function basis(cam: CameraSetup): Basis {
  const fwd = unit(sub(cam.target, cam.pos));
  const right = unit(cross(fwd, Math.abs(fwd[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0]));
  return { fwd, right, up: cross(right, fwd) };
}

/** Where a point lands in the frame: x and y run −1…1 (right, up); depth in metres (≤ 0 is behind the camera). */
export function project(cam: CameraSetup, aspect: number, p: Vec3): { x: number; y: number; depth: number } {
  const b = basis(cam);
  const v = sub(p, cam.pos);
  const depth = dot(v, b.fwd);
  const h = Math.tan((cam.fov * RAD) / 2) * Math.max(1e-3, depth);
  return { x: dot(v, b.right) / (h * aspect), y: dot(v, b.up) / h, depth };
}

/** Slide the camera sideways and up, without turning it, until `p` sits at (x, y) in the frame. */
function frameAt(cam: CameraSetup, aspect: number, p: Vec3, x: number, y: number): CameraSetup {
  const b = basis(cam);
  const q = project(cam, aspect, p);
  const h = Math.tan((cam.fov * RAD) / 2) * q.depth;
  const move = add(add([0, 0, 0], b.right, (q.x - x) * h * aspect), b.up, (q.y - y) * h);
  return { ...cam, pos: add(cam.pos, move), target: add(cam.target, move) };
}

const heightOf = (e: AnimElement) => (e.kind === "character" ? e.height : e.size[1]);

/** The moment an element is drawn at, when it is not the moment on the clock: held drawings in the animatic (hold.ts). */
export type Drawn = (id: string, t: number) => number;

/** Who a camera move works around, a little late, as an operator would have it. */
function subjectAt(c: Compiled, shot: Shot, t: number, drawn?: Drawn): Subject | null {
  const id = shot.on[0] ?? c.doc.elements.find((e) => e.kind === "character")?.id;
  const el = c.doc.elements.find((e) => e.id === id);
  if (!el) return null;
  const late = drawn ? drawn(el.id, t) : Math.max(shot.start, t - 0.1);
  const [b, a] = [bodyAt(c, el.id, late), bodyAt(c, el.id, shot.start)];
  // Eyes and arms are part of the body: those two ride with it, not behind it.
  const now = shot.move!.id === "pov" ? bodyAt(c, el.id, t) : b;
  const centre = centreAt(c, el.id, late);
  if (!b || !a || !now) return { centre, head: centre, yaw: el.facing, headYaw: el.facing, headPitch: 0, height: el.size[1], first: centreAt(c, el.id, shot.start), firstYaw: el.facing };
  return { centre, head: now.balls.head.p, yaw: b.yaw, headYaw: now.headYaw, headPitch: now.headPitch, height: el.height, first: centreAt(c, el.id, shot.start), firstYaw: a.yaw };
}

/** The camera at a moment of its shot, with its move and its ride along with the subject. */
export function shotCamera(c: Compiled, shot: Shot, t: number, drawn?: Drawn): CameraSetup {
  const u = clamp((t - shot.start) / Math.max(0.05, shot.dur), 0, 1);
  const s = spacingAt(shot.spacing ?? "ease-in-out", u);
  if (shot.move) {
    const on = subjectAt(c, shot, clamp(t, shot.start, shot.start + shot.dur), drawn);
    if (on) return moveCamera(shot.camera, shot.move, s, u * shot.dur, on);
  }
  const cam = shot.cameraEnd ? mixCam(shot.camera, shot.cameraEnd, s) : shot.camera;
  if (!shot.follow || !shot.on[0] || !c.tracks.has(shot.on[0])) return cam;
  // It follows a little late, which reads as an operator and not as a rig bolted to the subject.
  const until = Math.min(t, shot.start + shot.dur);
  const now = centreAt(c, shot.on[0], drawn ? drawn(shot.on[0], until) : Math.max(shot.start, until - 0.12));
  const d = sub(now, centreAt(c, shot.on[0], shot.start));
  const k: Vec3 = [d[0] * shot.follow, d[1] * shot.follow * 0.35, d[2] * shot.follow];
  return { ...cam, pos: add(cam.pos, k), target: add(cam.target, k) };
}

const SAMPLES = [0, 0.25, 0.5, 0.75, 1];
const times = (s: Shot) => SAMPLES.map((u) => s.start + u * Math.max(0, s.dur - 0.01));

/** Work out the camera for the shot's rule, size and subjects. Keeps the side the camera is already on. */
export function compose(c: Compiled, shot: Shot, aspect: number): CameraSetup {
  if (shot.rule === "free") return shot.camera;
  const byId = new Map(c.doc.elements.map((e) => [e.id, e]));
  const main = byId.get(shot.on[0]) ?? c.doc.elements.find((e) => e.kind === "character") ?? c.doc.elements[0];
  if (!main) return shot.camera;
  const other = byId.get(shot.on[1] ?? "");
  const H = heightOf(main);
  const size = SIZE_INFO[shot.size];
  const fov = shot.size === "wide" ? 35 : shot.size === "close" ? 22 : 28;
  const foot = (e: AnimElement, t: number): Vec3 => {
    if (e.kind !== "character") return sub(centreAt(c, e.id, t), [0, e.size[1] / 2, 0]);
    const b = bodyAt(c, e.id, t)!;
    return b.root;
  };
  const ts = times(shot);
  const feet = ts.map((t) => foot(main, t));
  // A camera that does not follow has to hold the whole path; one that follows holds the start.
  // Someone dropping in from above, or leaving upward, is an entrance: it frames the ground they share with us.
  const floor = Math.min(...feet.map((p) => p[1]));
  const seen = shot.follow > 0.5 ? [feet[0]] : feet.filter((p) => p[1] - floor < 0.6 * H);
  const mid: Vec3 = [0, 1, 2].map((i) => (Math.min(...seen.map((p) => p[i])) + Math.max(...seen.map((p) => p[i]))) / 2) as Vec3;
  let az = Math.atan2(shot.camera.pos[0] - shot.camera.target[0], shot.camera.pos[2] - shot.camera.target[2]);
  let pitch = 4 * RAD;
  if (shot.rule === "hero") pitch = -9 * RAD;
  if (shot.rule === "small") pitch = 32 * RAD;
  if (shot.rule === "diagonal") {
    const travel = sub(feet.at(-1)!, feet[0]);
    const base = Math.hypot(travel[0], travel[2]) > 0.4 ? Math.atan2(travel[0], travel[2]) : (bodyAt(c, main.id, shot.start)?.yaw ?? main.facing) * RAD;
    az = base + 40 * RAD;
    pitch = 10 * RAD;
  }

  if (other && shot.rule === "two-shot") {
    const a = foot(main, shot.start);
    const b = foot(other, shot.start);
    const line = Math.atan2(b[0] - a[0], b[2] - a[2]);
    // Side on to the line between them, on whichever side the camera already is.
    const [p, q] = [line + Math.PI / 2, line - Math.PI / 2];
    az = Math.cos(p - az) > Math.cos(q - az) ? p : q;
    const gap = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const tall = Math.max(H, heightOf(other));
    const frame = Math.max(size.frame * tall, (gap / 0.8 / aspect) * 2);
    const m: Vec3 = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) + size.middle * tall, (a[2] + b[2]) / 2];
    return orbit(m, az, pitch, frame, fov);
  }
  if (other && shot.rule === "over-shoulder") {
    const a = foot(main, shot.start);
    const b = foot(other, shot.start);
    const n = unit([b[0] - a[0], 0, b[2] - a[2]]);
    // The shoulder nearest the camera, so that the answering shot stays on the same side of the two of them.
    const over: Vec3 = [n[2], 0, -n[0]];
    const near = dot(sub(shot.camera.pos, shot.camera.target), over) < 0 ? -1 : 1;
    // When the two stand close, step out sideways until the near head no longer covers the far one.
    const [back, gap] = [0.55 * heightOf(other), Math.hypot(b[0] - a[0], b[2] - a[2])];
    let out = 0.25 * heightOf(other);
    while (out < 1.5 && Math.atan(out / back) - Math.atan(out / (back + gap)) < 21 * RAD) out += 0.05;
    const eye: Vec3 = add(add(add(b, n, back), over, out * near), [0, heightOf(other) * 0.93, 0]);
    const cam: CameraSetup = { pos: eye, target: add(a, [0, H * 0.84, 0]), fov: 34 };
    return { ...cam, target: add(cam.target, basis(cam).right, 0.12 * near * Math.hypot(...sub(a, b))) };
  }

  const right: Vec3 = [Math.cos(az), 0, -Math.sin(az)];
  const span = Math.max(...seen.map((p) => dot(p, right))) - Math.min(...seen.map((p) => dot(p, right)));
  const rise = Math.max(...seen.map((p) => p[1])) - Math.min(...seen.map((p) => p[1]));
  // Up and down again within the shot: the arms go up too.
  const leap = Math.max(feet[0][1], feet.at(-1)![1]) - floor < 0.15 * H;
  // Only a path needs room around it. Somebody who stays put is framed as tight as the size says.
  const frame = Math.max(size.frame * H * (shot.rule === "small" ? 1.7 : 1), span > 0.15 ? (span + 0.7 * H) / (aspect * 0.62) : 0, rise > 0.1 ? rise + (leap ? 1.65 : 1.2) * H : 0);
  const focus = add(mid, [0, size.middle * H, 0]);
  const cam = orbit(focus, az, pitch, frame, fov);
  const travel = dot(sub(feet.at(-1)!, feet[0]), right);
  const face = main.kind === "character" ? dot(rotY([0, 0, 1], bodyAt(c, main.id, shot.start + shot.dur / 2)!.yaw), right) : 0;
  const heading = Math.abs(travel) > 0.25 ? Math.sign(travel) : Math.abs(face) > 0.25 ? Math.sign(face) : 0;
  const x = shot.rule === "centre" || shot.rule === "hero" ? 0 : shot.rule === "lead" ? -(heading || 1) * 0.5 : shot.rule === "small" ? -(heading || 1) / 3 : -(heading || 1) / 3;
  // A path across the frame already fills it: keep it inside instead of pushing it over.
  const room = Math.max(0, 1 - (span + 0.5 * H) / (frame * aspect));
  return frameAt(cam, aspect, focus, clamp(x, -room, room), shot.rule === "small" ? -0.25 : 0);
}

function orbit(focus: Vec3, az: number, pitch: number, frame: number, fov: number): CameraSetup {
  const d = frame / 2 / Math.tan((fov * RAD) / 2);
  const pos: Vec3 = [focus[0] + Math.sin(az) * Math.cos(pitch) * d, focus[1] + Math.sin(pitch) * d, focus[2] + Math.cos(az) * Math.cos(pitch) * d];
  if (pos[1] < 0.12) pos[1] = 0.12;
  return { pos, target: focus, fov };
}

/** Stand the shot's cast so they read: two face each other, three or more make a triangle with depth. */
export function arrange(doc: AnimDoc, shot: Shot): Shot["marks"] {
  const cast = [...new Set([...shot.on, ...Object.keys(shot.marks)])].map((id) => doc.elements.find((e) => e.id === id)).filter((e): e is AnimElement => e?.kind === "character");
  const ids = cast.length ? cast : doc.elements.filter((e) => e.kind === "character");
  const marks: Shot["marks"] = { ...shot.marks };
  if (!ids.length) return marks;
  const at = marks[ids[0].id]?.pos ?? ids[0].pos;
  const put = (e: AnimElement, x: number, z: number, facing: number) => (marks[e.id] = { ...marks[e.id], pos: [at[0] + x, marks[e.id]?.pos[1] ?? e.pos[1], at[2] + z], facing });
  if (ids.length === 1) put(ids[0], 0, 0, 20);
  else if (ids.length === 2) {
    const gap = 0.45 * (ids[0].height + ids[1].height);
    put(ids[0], 0, 0, 62);
    put(ids[1], gap, 0, -62);
  } else
    ids.forEach((e, i) => {
      if (i === 0) return put(e, 0, 0, 10);
      const row = Math.ceil(i / 2);
      const s = i % 2 ? 1 : -1;
      put(e, s * row * 1.05 * e.height * 0.8, -row * 0.75, -s * 32);
    });
  return marks;
}

export interface LayoutNote {
  ok: boolean;
  text: string;
}

/** What a layout artist would say about the shot, from what the camera really sees. */
export function review(c: Compiled, shot: Shot, aspect: number, before?: Shot): LayoutNote[] {
  const notes: LayoutNote[] = [];
  const main = c.doc.elements.find((e) => e.id === shot.on[0]);
  if (!main) return [{ ok: false, text: "Pick who this shot is about." }];
  const H = heightOf(main);
  const head = (id: string, t: number): Vec3 => (c.tracks.get(id)?.kind === "character" ? ballAt(c, id, "head", t) : centreAt(c, id, t));
  const ts = times(shot);
  const seen = ts.map((t) => {
    const cam = shotCamera(c, shot, t);
    return { m: project(cam, aspect, centreAt(c, main.id, t)), h: project(cam, aspect, add(head(main.id, t), [0, H * 0.1, 0])) };
  });
  const out = seen.filter((s) => s.m.depth <= 0 || Math.abs(s.m.x) > 1 || Math.abs(s.m.y) > 1).length;
  notes.push(out ? { ok: false, text: out === seen.length ? `${main.name} is never in frame.` : `${main.name} is out of frame for part of the shot. Fine for an entrance or an exit.` } : { ok: true, text: `${main.name} stays in frame.` });
  const end = seen.at(-1)!;
  const third = Math.abs(Math.abs(end.m.x) - 1 / 3);
  if (shot.rule !== "centre" && shot.rule !== "hero" && shot.rule !== "over-shoulder" && shot.rule !== "two-shot") notes.push({ ok: third < 0.14, text: third < 0.14 ? "The subject ends on a third." : `The subject ends ${Math.abs(end.m.x) < 0.15 ? "in the middle" : "between the middle and a third"}.` });
  if (end.m.depth > 0) {
    if (end.h.y > 1) notes.push({ ok: shot.size === "close", text: "The top of the head is cut off." });
    else if (end.h.y < 0.2 && shot.size !== "wide" && shot.rule !== "small") notes.push({ ok: false, text: "A lot of empty space above the head." });
    else notes.push({ ok: true, text: "Head room is comfortable." });
  }
  const cam = shotCamera(c, shot, ts[2]);
  const rest = c.doc.elements.filter((e) => e.kind === "character" && e.id !== main.id).map((e) => ({ e, p: project(cam, aspect, head(e.id, ts[2])) })).filter((x) => x.p.depth > 0 && Math.abs(x.p.x) < 1 && Math.abs(x.p.y) < 1);
  const mine = project(cam, aspect, head(main.id, ts[2]));
  for (const { e, p } of rest) if (Math.hypot((p.x - mine.x) * aspect, p.y - mine.y) < 0.16 && shot.rule !== "over-shoulder") notes.push({ ok: false, text: `${e.name} and ${main.name} overlap. Move one sideways.` });
  if (cam.pos[1] < 0.05) notes.push({ ok: false, text: "The camera is under the floor." });
  if (before && before.on[0] && Math.abs(before.start + before.dur - shot.start) < 0.1) {
    // The line of action: movement must not flip direction on screen across the cut.
    const dir = (s: Shot, a: number, b: number) => {
      const k = shotCamera(c, s, a);
      return project(k, aspect, centreAt(c, main.id, b)).x - project(k, aspect, centreAt(c, main.id, a)).x;
    };
    const was = dir(before, Math.max(before.start, shot.start - 0.4), shot.start - 0.01);
    const now = dir(shot, shot.start, Math.min(shot.start + 0.4, shot.start + shot.dur));
    if (Math.abs(was) > 0.05 && Math.abs(now) > 0.05) notes.push(was * now > 0 ? { ok: true, text: "Travel keeps its direction across the cut." } : { ok: false, text: "Travel flips direction across the cut. Put the camera on the other side." });
  }
  return notes;
}
