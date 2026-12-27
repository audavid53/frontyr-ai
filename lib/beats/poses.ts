// Key poses as seven balls, in body heights: x = its left, y = up, z = forward, from the floor point
// between the feet. The ones marked (measured) were read frame by frame from the tracked balls of the
// palm tree shot in the "everything is a bouncing ball" lesson.
import type { Vec3 } from "@/lib/types";
import { BALLS, type Ball, type Shoulder } from "./types";

export interface Pose {
  balls: Record<Ball, Vec3>;
  /** Shoulders turned against the hips, degrees. */
  twist: number;
  /** Head turned and tipped against the chest, degrees. */
  look: [number, number];
  shoulders?: { L: Shoulder; R: Shoulder };
}

const pose = (hips: Vec3, chest: Vec3, head: Vec3, handL: Vec3, handR: Vec3, footL: Vec3, footR: Vec3, twist = 0, look: [number, number] = [0, 0]): Pose => ({ balls: { hips, chest, head, handL, handR, footL, footR }, twist, look });

export const POSES = {
  stand: pose([0, 0.47, 0], [0, 0.68, 0], [0, 0.89, 0.02], [0.21, 0.44, 0.05], [-0.21, 0.44, 0.05], [0.1, 0.03, 0.03], [-0.1, 0.03, 0.03]),
  crouch: pose([0, 0.27, -0.09], [0, 0.46, 0.04], [0, 0.66, 0.1], [0.2, 0.3, 0.14], [-0.2, 0.3, 0.14], [0.13, 0.03, 0.03], [-0.13, 0.03, 0.03]),
  "wind-up": pose([0, 0.29, -0.1], [0, 0.45, 0.08], [0, 0.63, 0.17], [0.2, 0.46, -0.27], [-0.2, 0.46, -0.27], [0.1, 0.03, 0.02], [-0.1, 0.03, 0.02]),
  stretch: pose([0, 0.53, 0.05], [0, 0.77, 0.07], [0, 0.99, 0.08], [0.15, 1.12, 0.12], [-0.15, 1.12, 0.12], [0.07, 0.03, -0.07], [-0.07, 0.03, -0.07]),
  tuck: pose([0, 0.47, 0], [0, 0.66, 0.06], [0, 0.87, 0.11], [0.29, 0.75, 0.13], [-0.29, 0.75, 0.13], [0.11, 0.23, 0.08], [-0.11, 0.2, 0]),
  reach: pose([0, 0.47, -0.05], [0, 0.68, -0.01], [0, 0.89, 0.02], [0.31, 0.7, 0.09], [-0.31, 0.7, 0.09], [0.1, 0.03, 0.12], [-0.1, 0.05, 0.08]),
  sit: pose([0, 0.29, -0.12], [0, 0.5, -0.12], [0, 0.71, -0.09], [0.13, 0.32, 0.08], [-0.13, 0.32, 0.08], [0.1, 0.03, 0.17], [-0.1, 0.03, 0.17]),
  "sit-arms": pose([0, 0.29, -0.12], [0, 0.5, -0.12], [0.02, 0.71, -0.09], [0.388, 0.325, 0.12], [-0.388, 0.322, 0.12], [0.12, 0.03, 0.17], [-0.12, 0.03, 0.17]),
  "sit-back": pose([0, 0.4, -0.13], [0, 0.56, 0.05], [0, 0.75, 0.13], [0.16, 0.36, 0.17], [-0.16, 0.36, 0.17], [0.1, 0.03, 0.12], [-0.1, 0.03, 0.12]),
  kneel: pose([0, 0.29, -0.03], [0, 0.5, 0], [0, 0.71, 0.03], [0.16, 0.33, 0.14], [-0.16, 0.33, 0.14], [0.1, 0.03, 0.18], [-0.1, 0.03, -0.22]),
  "kneel-both": pose([0, 0.28, 0], [0, 0.49, 0.01], [0, 0.7, 0.03], [0.14, 0.27, 0.08], [-0.14, 0.27, 0.08], [0.09, 0.03, -0.22], [-0.09, 0.03, -0.22]),
  "kneel-low": pose([0, 0.36, -0.06], [0, 0.55, 0.05], [0, 0.74, 0.12], [0.17, 0.36, 0.2], [-0.2, 0.4, 0.06], [0.1, 0.03, 0.17], [-0.1, 0.03, -0.2]),
  lie: pose([0, 0.12, 0], [0, 0.12, -0.23], [0, 0.12, -0.45], [0.23, 0.07, -0.08], [-0.23, 0.07, -0.08], [0.09, 0.07, 0.45], [-0.09, 0.07, 0.45]),
  cheer: pose([0, 0.49, 0.02], [0, 0.71, -0.01], [0, 0.92, -0.02], [0.24, 1.1, 0.05], [-0.24, 1.1, 0.05], [0.14, 0.03, 0.02], [-0.14, 0.03, 0.02], 0, [0, -14]),
  point: pose([0, 0.46, 0], [0.01, 0.67, 0.03], [0.01, 0.88, 0.06], [0.12, 0.68, 0.44], [-0.22, 0.45, -0.03], [0.12, 0.03, 0.12], [-0.1, 0.03, -0.08], -18, [14, 0]),
  shrug: { ...pose([0, 0.46, 0], [0, 0.67, -0.01], [0, 0.86, 0.03], [0.32, 0.6, 0.14], [-0.32, 0.6, 0.14], [0.11, 0.03, 0.03], [-0.11, 0.03, 0.03], 0, [0, 6]), shoulders: { L: [0.05, 0.01], R: [0.05, 0.01] } },
  "hands-on-hips": pose([0.01, 0.47, 0], [0, 0.69, -0.01], [0, 0.91, 0], [0.17, 0.49, 0.05], [-0.17, 0.49, 0.05], [0.14, 0.03, 0.03], [-0.14, 0.03, 0.03]),
  "wave-out": pose([0, 0.47, 0], [-0.01, 0.68, 0], [0.01, 0.89, 0.02], [0.34, 0.93, 0.08], [-0.21, 0.44, 0.05], [0.1, 0.03, 0.03], [-0.1, 0.03, 0.03]),
  "wave-in": pose([0, 0.47, 0], [-0.01, 0.68, 0], [0.02, 0.89, 0.02], [0.17, 0.99, 0.09], [-0.21, 0.44, 0.05], [0.1, 0.03, 0.03], [-0.1, 0.03, 0.03]),
  "punch-back": pose([0, 0.43, -0.07], [0, 0.63, -0.08], [0.01, 0.84, -0.03], [0.14, 0.7, 0.18], [-0.2, 0.66, -0.29], [0.13, 0.03, 0.14], [-0.12, 0.03, -0.14], 38, [-30, 0]),
  "punch-out": pose([0, 0.43, 0.08], [0, 0.63, 0.15], [0, 0.83, 0.2], [0.17, 0.62, 0.05], [-0.06, 0.7, 0.58], [0.13, 0.03, 0.19], [-0.12, 0.03, -0.15], -42, [34, 0]),
  "push-lean": pose([0, 0.42, -0.08], [0, 0.58, 0.11], [0, 0.72, 0.24], [0.13, 0.63, 0.4], [-0.13, 0.63, 0.4], [0.1, 0.03, -0.02], [-0.1, 0.03, -0.31]),
  "reach-low": pose([0, 0.33, -0.12], [0, 0.45, 0.1], [0, 0.6, 0.21], [0.12, 0.13, 0.24], [-0.12, 0.13, 0.24], [0.12, 0.03, 0.03], [-0.12, 0.03, 0.03], 0, [0, 24]),
  flail: pose([0, 0.38, 0], [0, 0.56, -0.12], [0, 0.72, -0.2], [0.36, 0.86, -0.02], [-0.36, 0.8, 0.06], [0.16, 0.24, 0.23], [-0.14, 0.14, 0.27]),
  "look-far": pose([0, 0.47, 0.01], [0, 0.69, 0.04], [0.02, 0.9, 0.1], [0.12, 0.96, 0.2], [-0.21, 0.44, 0.03], [0.1, 0.03, 0.06], [-0.1, 0.03, -0.02]),
  droop: pose([0, 0.45, 0], [0, 0.63, 0.05], [0, 0.79, 0.13], [0.18, 0.38, 0.13], [-0.18, 0.38, 0.13], [0.09, 0.03, 0.03], [-0.09, 0.03, 0.03], 0, [0, 24]),
  // (measured) sliding down the trunk, stretched long, facing it
  hug: pose([0, 0.56, -0.01], [0, 0.8, -0.05], [0, 1, -0.03], [0.05, 1.12, 0.06], [-0.04, 1.18, 0.05], [0.05, 0.02, 0.01], [-0.05, 0.03, -0.1]),
  // (measured) feet jam at the roots: the hips drop almost to the heels while the hands stay on the trunk
  "trunk-squash": pose([0, 0.1, -0.25], [0, 0.35, -0.21], [0, 0.48, -0.12], [0.05, 0.46, 0.07], [-0.04, 0.6, 0], [0.05, 0.01, 0], [-0.05, 0.05, -0.1]),
  // (measured) hips swing away first; hands and feet have not left yet
  "trunk-push": pose([0, 0.14, -0.36], [0, 0.37, -0.3], [0, 0.44, -0.15], [0.05, 0.39, 0.04], [-0.04, 0.52, -0.03], [0.05, 0.01, 0], [-0.05, 0.06, -0.13]),
  // (measured) off the trunk to its left: hips lead, the right hand and foot trail
  launch: pose([0.41, 0.27, 0], [0.36, 0.51, 0], [0.32, 0.64, 0.03], [0.19, 0.33, 0.18], [-0.09, 0.45, 0.04], [0.31, -0.02, 0.05], [-0.03, 0.04, -0.05]),
  split: pose([0.18, 0.37, 0], [0.22, 0.62, 0], [0.22, 0.8, 0.03], [0.15, 0.61, 0.2], [-0.27, 0.62, 0.04], [0.38, 0.16, 0.05], [-0.15, 0.13, -0.05]),
  "land-reach": pose([0.04, 0.41, 0], [0.06, 0.67, 0], [0.04, 0.85, 0.03], [0.02, 0.62, 0.2], [-0.32, 0.51, 0.06], [0.28, -0.02, 0.05], [-0.16, 0.25, -0.05]),
  contact: pose([-0.02, 0.33, -0.02], [-0.03, 0.62, 0.02], [-0.07, 0.81, 0.06], [0.02, 0.45, 0.24], [-0.21, 0.31, 0.12], [0.2, 0.01, 0.05], [-0.21, 0.04, 0]),
  low: pose([-0.03, 0.27, -0.05], [-0.04, 0.55, 0.02], [-0.05, 0.68, 0.08], [0.28, 0.42, 0.18], [0.05, 0.44, 0.24], [0.12, 0.01, 0.05], [-0.29, 0.04, 0]),
  "rise-tall": pose([-0.02, 0.49, 0], [-0.03, 0.79, 0.01], [-0.06, 0.92, 0.04], [0.36, 0.94, 0.12], [0.03, 0.77, 0.2], [0.05, 0.02, 0.03], [-0.16, 0.08, 0]),
  dip: pose([0, 0.4, 0], [-0.04, 0.66, 0.01], [-0.05, 0.82, 0.05], [0.3, 0.92, 0.14], [-0.15, 0.53, 0.14], [0.34, 0.01, 0.1], [-0.08, 0.01, 0]),
  present: pose([0, 0.42, 0], [-0.03, 0.7, 0.01], [-0.08, 0.85, 0.03], [0.33, 0.76, 0.16], [0.13, 0.53, 0.22], [0.3, 0.01, 0.1], [-0.08, 0.01, 0]),
} satisfies Record<string, Pose>;
export type PoseId = keyof typeof POSES;

export const isPose = (id: string | undefined): id is PoseId => !!id && Object.hasOwn(POSES, id);
export const poseOf = (id: string | undefined): Pose => (isPose(id) ? POSES[id] : POSES.stand);

/** Poses offered as the end of a beat or the way an element starts. */
export const END_POSES: { id: PoseId; label: string }[] = [
  { id: "stand", label: "Standing" },
  { id: "crouch", label: "Crouched" },
  { id: "present", label: "Showing off" },
  { id: "hands-on-hips", label: "Hands on hips" },
  { id: "cheer", label: "Arms up" },
  { id: "sit", label: "Sitting" },
  { id: "kneel", label: "On one knee" },
  { id: "kneel-both", label: "On both knees" },
  { id: "lie", label: "Lying down" },
  { id: "droop", label: "Drooping" },
  { id: "shrug", label: "Shrug" },
  { id: "hug", label: "Holding a trunk" },
];

const SWAP: Record<Ball, Ball> = { hips: "hips", chest: "chest", head: "head", handL: "handR", handR: "handL", footL: "footR", footR: "footL" };

/** The same pose with left and right exchanged. */
export function mirror(p: Pose): Pose {
  const balls = {} as Record<Ball, Vec3>;
  for (const b of BALLS) {
    const v = p.balls[SWAP[b]];
    balls[b] = [-v[0], v[1], v[2]];
  }
  return { balls, twist: -p.twist, look: [-p.look[0], p.look[1]], ...(p.shoulders ? { shoulders: { L: p.shoulders.R, R: p.shoulders.L } } : {}) };
}

export function mix(a: Pose, b: Pose, t: number): Pose {
  const balls = {} as Record<Ball, Vec3>;
  for (const k of BALLS) balls[k] = a.balls[k].map((v, i) => v + (b.balls[k][i] - v) * t) as Vec3;
  return { balls, twist: a.twist + (b.twist - a.twist) * t, look: [a.look[0] + (b.look[0] - a.look[0]) * t, a.look[1] + (b.look[1] - a.look[1]) * t], ...(a.shoulders || b.shoulders ? { shoulders: { L: mixShoulder(a.shoulders?.L, b.shoulders?.L, t), R: mixShoulder(a.shoulders?.R, b.shoulders?.R, t) } } : {}) };
}
export const mixShoulder = (a: Shoulder = [0, 0], b: Shoulder = [0, 0], t: number): Shoulder => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
