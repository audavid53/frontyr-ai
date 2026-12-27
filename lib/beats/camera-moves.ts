// Ready-made camera moves. Each one starts from the camera the shot was composed with, so the framing you chose is
// where it begins, and works from the real position of whoever the shot is about.
import type { Vec3 } from "@/lib/types";
import type { CameraMove, CameraMoveId, CameraSetup } from "./types";

const RAD = Math.PI / 180;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => add(a, sub(b, a), k);
const ahead = (yaw: number): Vec3 => [Math.sin(yaw * RAD), 0, Math.cos(yaw * RAD)];

export const CAMERA_MOVE_INFO: Record<CameraMoveId, { label: string; blurb: string; words: string }> = {
  "push-in": { label: "Push in", blurb: "Straight towards the subject. A thought lands.", words: "The camera pushes in on the subject" },
  "pull-back": { label: "Pull back", blurb: "Away from the subject. They are left alone with it.", words: "The camera pulls back from the subject" },
  "close-up": { label: "Close-up", blurb: "Ends on the face.", words: "The camera moves in to a close-up of the face" },
  "side-tracking": { label: "Side tracking", blurb: "Beside a traveller, at their pace. Slides sideways when nobody travels.", words: "The camera tracks sideways alongside the subject" },
  "backward-tracking": { label: "Backward tracking", blurb: "In front of the subject, moving back as they come.", words: "The camera tracks backwards in front of the subject as they come towards it" },
  "vertical-arc": { label: "Vertical arc", blurb: "Up and over, still looking at them.", words: "The camera rises in a vertical arc over the subject" },
  "arc-180": { label: "180° arc", blurb: "Half way round. A change of mind, or of power.", words: "The camera arcs 180 degrees around the subject" },
  "arc-360": { label: "360° arc", blurb: "All the way round. The world turns about them.", words: "The camera circles the subject once, 360 degrees" },
  pendulum: { label: "Pendulum swing", blurb: "Swings from side to side past the subject, highest at the ends.", words: "The camera swings from side to side like a pendulum" },
  "crane-down": { label: "Crane down", blurb: "Comes down from high above to the framing you chose.", words: "The camera cranes down from high above to the subject" },
  drone: { label: "Drone", blurb: "Lifts off and away until the place is bigger than the person.", words: "The camera lifts off and flies up and away, like a drone" },
  fpv: { label: "FPV", blurb: "A racing drone: dives in low, banks and shoots past.", words: "A fast first-person drone flight dives in low, banks and shoots past the subject" },
  pov: { label: "POV", blurb: "Through the subject's own eyes.", words: "We see through the subject's own eyes" },
  selfie: { label: "Selfie", blurb: "At arm's length, held by the subject.", words: "The subject films themselves at arm's length" },
};

export interface Subject {
  /** Middle, head, facing of body and head (degrees), height. */
  centre: Vec3;
  head: Vec3;
  yaw: number;
  headYaw: number;
  headPitch: number;
  height: number;
  /** Middle when the shot opens. */
  first: Vec3;
  firstYaw: number;
}

/** Around `about`, by turns in degrees, at `far` times the distance. */
function round(cam: CameraSetup, about: Vec3, az: number, pitch: number, far = 1): CameraSetup {
  const v = sub(cam.pos, about);
  const d = Math.hypot(...v);
  const a = Math.atan2(v[0], v[2]) + az * RAD;
  const p = Math.min(86 * RAD, Math.max(-20 * RAD, Math.asin(v[1] / Math.max(1e-6, d)) + pitch * RAD));
  const r = d * far;
  const pos: Vec3 = [about[0] + Math.sin(a) * Math.cos(p) * r, Math.max(0.12, about[1] + Math.sin(p) * r), about[2] + Math.cos(a) * Math.cos(p) * r];
  // The subject keeps its place in the frame: the aim turns with the camera.
  const t = sub(cam.target, about);
  const c = Math.cos(az * RAD);
  const s = Math.sin(az * RAD);
  return { ...cam, pos, target: add(about, [t[0] * c + t[2] * s, t[1], -t[0] * s + t[2] * c]) };
}

/** The camera after `s` (0…1) of its move, `secs` into the shot. */
export function moveCamera(base: CameraSetup, move: CameraMove, s0: number, secs: number, on: Subject): CameraSetup {
  const s = move.reverse ? 1 - s0 : s0;
  const k = move.amount;
  const H = on.height;
  const about = on.centre;
  const went = sub(on.centre, on.first);
  const along = { ...base, pos: add(base.pos, went), target: add(base.target, went) };
  switch (move.id) {
    case "push-in":
      return { ...base, pos: lerp(base.target, base.pos, 1 - Math.min(0.85, 0.4 * k) * s) };
    case "pull-back":
      return { ...base, pos: lerp(base.target, base.pos, 1 + 0.6 * k * s) };
    case "close-up": {
      const d = (0.46 * H) / 2 / Math.tan((base.fov * RAD) / 2);
      const v = sub(base.pos, base.target);
      const l = Math.hypot(...v) || 1;
      const face = add(on.head, [0, 0.01 * H, 0]);
      const u = s * Math.min(1, k);
      return { ...base, pos: lerp(base.pos, add(face, v, d / l), u), target: lerp(base.target, face, u) };
    }
    case "side-tracking": {
      const far = Math.hypot(went[0], went[2]);
      const v = sub(base.target, base.pos);
      const l = Math.hypot(v[0], v[2]) || 1;
      // Nobody travels: the camera itself slides past them.
      const slide = far > 0.3 ? 0 : (s - 0.5) * 1.1 * H * k;
      const right: Vec3 = [-v[2] / l, 0, v[0] / l];
      return { ...along, pos: add(along.pos, right, slide), target: add(along.target, right, slide * 0.75) };
    }
    case "backward-tracking": {
      const d = Math.max(1.1 * H, Math.hypot(...sub(base.pos, base.target)) * 0.8);
      const f = ahead(on.firstYaw);
      const still = Math.hypot(went[0], went[2]) < 0.3;
      const from = add(on.centre, [0, 0.3 * H, 0]);
      return { ...base, pos: add(add(from, f, d * (1 + (still ? 0.5 * k * s : 0))), [0, 0.12 * H, 0]), target: from };
    }
    case "vertical-arc":
      return round(along, about, 0, 62 * k * s);
    case "arc-180":
      return round(along, about, 180 * k * s, 0);
    case "arc-360":
      return round(along, about, 360 * k * s, 0);
    case "pendulum": {
      const a = Math.sin(2 * Math.PI * s);
      return { ...round(along, about, 26 * k * a, 7 * k * a * a), roll: -5 * k * a };
    }
    case "crane-down":
      return round(along, about, 0, 48 * k * (1 - s), 1 + 0.5 * k * (1 - s));
    case "drone":
      return round(along, about, 24 * k * s, 30 * k * s, 1 + 1.9 * k * s);
    case "fpv": {
      // In from far and high, low past the subject's side, out behind it.
      const v = sub(base.pos, base.target);
      const l = Math.hypot(v[0], v[2]) || 1;
      const f: Vec3 = [-v[0] / l, 0, -v[2] / l];
      const side: Vec3 = [f[2], 0, -f[0]];
      const at = (u: number): Vec3 => {
        const z = (-2.6 + 4.2 * u) * H * Math.max(0.5, k);
        const x = (0.95 * Math.sin(Math.PI * u * 1.15) - 0.1) * H * 0.8;
        const y = (1.9 * (1 - u) ** 2 + 0.42 + 0.9 * Math.max(0, u - 0.7)) * H;
        return add(add([about[0], Math.max(0.15, y), about[2]], f, z), side, x);
      };
      const pos = at(s);
      const fly = sub(at(s + 0.05), pos);
      const fl = Math.hypot(...fly) || 1;
      const nose = add(pos, fly, 3 / fl);
      const see = Math.max(0, 1 - Math.max(0, s - 0.45) * 5);
      return { pos, target: lerp(nose, add(about, [0, 0.15 * H, 0]), see * 0.85), fov: Math.max(base.fov, 62), roll: Math.cos(Math.PI * s * 1.15) * 17 * k };
    }
    case "pov": {
      const f = ahead(on.headYaw);
      const eye = add(add(on.head, f, 0.12 * H), [0, 0.02 * H, 0]);
      return { pos: eye, target: add(eye, [f[0], -Math.tan(on.headPitch * RAD), f[2]], 3), fov: 58 };
    }
    case "selfie": {
      const f = ahead(on.yaw);
      const side: Vec3 = [-f[2], 0, f[0]];
      const wobble = (hz: number, n: number) => Math.sin(secs * hz * 6.283 + n) * 0.006 * H;
      const pos = add(add(add(on.head, f, 0.5 * H), side, 0.14 * H), [wobble(0.7, 0), 0.1 * H + wobble(0.9, 2), wobble(0.5, 4)]);
      return { pos, target: add(on.head, side, -0.02 * H), fov: 52, roll: 4 + wobble(0.6, 1) * 90 };
    }
  }
}
