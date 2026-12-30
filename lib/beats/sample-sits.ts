// Sample: eight people are asked for the same thing, "sits". What they do comes from who they are (their manner, in
// acting.ts), and a second beat follows on from it. It is the test of the acting skill: principles taken from studying
// an animation test of eight sits, on our own characters. Nobody's motion or design is copied.
import { allPhysical } from "./physical";
import type { Project, Vec3 } from "@/lib/types";
import { actAt, actSit, mannerOf, type Step } from "./acting";
import { compose } from "./compose";
import { bodyAt, compile } from "./engine";
import { makeBeat, makeElement, makeShot } from "./make";
import { palmProject } from "./sample-palm";
import type { AnimDoc, AnimElement, Beat, CameraMove, Composition, Size, Spacing } from "./types";

export const SITS_SAMPLE_ID = "sample-eight-sits";
export const SITS_SAMPLE_VERSION = 2;

/** Metres between one set and the next: far enough to be lost in the haze. */
const APART = 30;

interface Turn {
  id: string;
  name: string;
  look: Partial<AnimElement> & { height: number };
  /** The direction, as anyone would write it. */
  says: string;
  /** Seat size; `back` is the height of a back rest, which stands behind the seat, or in front of whoever sits astride. */
  seat: { name: string; size: Vec3; back?: number; color: string };
  props?: (at: Vec3) => AnimElement[];
  face?: Beat["face"];
  shot: { size: Size; rule: Composition; facing?: number; move?: CameraMove; spacing?: Spacing };
  /** What happens next. S = hips on the seat, F = feet in front of it, both in body heights. */
  next: { label: string; text: string; words: { ready: string; action: string; rest: string }; split: { ready: number; settle: number }; face?: Beat["face"]; steps: (S: number, F: number, h: number) => Step[] };
}

const table = (id: string, size: Vec3, ahead: number, color = "#8a6042") => (at: Vec3) => [makeElement({ id, kind: "prop", name: "Table", shape: "box", size, color, pos: [at[0], 0, at[2] + ahead] })];
const held = (id: string, name: string, to: string, ball: "handL" | "handR", size: Vec3, color: string) => makeElement({ id, kind: "prop", name, shape: "box", size, color, attach: { to, ball } });

const TURNS: Turn[] = [
  {
    id: "helper", name: "Helper", look: { height: 1.95, build: "stocky", hair: "none", cloth: "none", color: "#f4f1ea", manner: "gentle" }, says: "sits",
    seat: { name: "Small chair", size: [0.44, 0.42, 0.42], back: 0.86, color: "#d98f4e" },
    shot: { size: "full", rule: "centre", facing: 30, move: { id: "push-in", amount: 0.2 } },
    next: {
      label: "Does not fit", text: "It does not fit. It gets up again.", words: { ready: "Shifts to one side and waits.", action: "Tries the other side, then rises as slowly as it sat.", rest: "Looks back at the chair with a small tilt of the head." }, split: { ready: 0.7, settle: 1.3 }, face: { eyes: "open", mouth: "flat" },
      steps: (S, F) => [
        { name: "Shifts over", at: 0.6, ease: "ease-in-out", hips: [0.045, S + 0.02, 0.01], lean: 6, side: 9, tilt: -6, footL: [0.13, 0.03, F], footR: [-0.13, 0.03, F], on: ["footL", "footR"], hold: 0.25, look: [0, 12] },
        { name: "And the other way", at: 1.5, ease: "ease-in-out", hips: [-0.045, S + 0.02, 0.01], side: -9, tilt: 6, hold: 0.3 },
        { name: "Leans to get up", at: 2.4, ease: "ease-in-out", hips: [0, S + 0.045, F - 0.13], lean: 38, side: 0, tilt: 0, neck: -12, stretch: -0.25, look: [0, 0] },
        { name: "Stands", at: 3.4, ease: "ease-out", hips: [0, 0.47, F - 0.01], lean: 3, neck: 4, stretch: 0.15 },
        { name: "Looks back at it", at: 4.2, ease: "ease-in-out", look: [68, 16], twist: 24, tilt: 9, hold: 0.8, stretch: 0 },
      ],
    },
  },
  {
    id: "teen", name: "Teen", look: { height: 1.68, build: "slim", hair: "tuft", color: "#e9b48c", accent: "#5b4bd6", manner: "cool" }, says: "sits down",
    seat: { name: "Chair", size: [0.46, 0.44, 0.44], back: 0.9, color: "#5d6a75" },
    props: (at) => [...table("teen-table", [1, 0.42, 0.5], 1.02)(at), held("phone", "Phone", "teen", "handR", [0.07, 0.13, 0.015], "#22303a")],
    face: { eyes: "bored" },
    shot: { size: "full", rule: "centre", facing: 40, move: { id: "side-tracking", amount: 0.7 } },
    next: {
      label: "Feet on the table", text: "Puts his feet up on the table, one after the other, and looks at the phone.", words: { ready: "Slides down a little further.", action: "One foot goes up in a lazy arc, the other lands on top of it.", rest: "The phone comes up and he is gone." }, split: { ready: 0.35, settle: 1.6 }, face: { eyes: "bored" },
      steps: (S, _F, h) => [
        { name: "Slides down", at: 0.32, ease: "ease-out", hips: [0, S, 0.07], lean: -26, neck: 26, side: -3, footL: [0.12, 0.05, 0.33], footR: [0.03, 0.04, 0.38], handL: [0.12, S + 0.055, 0.12], handR: null, on: ["hips", "handL"], stretch: -0.2, sh: [0.012, 0.025] },
        { name: "First foot up", at: 0.75, ease: "ease-out", footL: [0.09, 0.42 / h + 0.045, 0.53], footR: [-0.03, 0.04, 0.38], lean: -30, stretch: 0.1, on: ["hips", "handL"] },
        { name: "Second foot on top", at: 1.2, ease: "snap-hold", footR: [0.05, 0.42 / h + 0.11, 0.55], stretch: -0.1, on: ["hips", "handL", "footL"] },
        { name: "Phone comes up", at: 1.75, ease: "ease-in-out", handR: [-0.05, S + 0.3, 0.17], neck: 34, look: [0, 12], stretch: 0, hold: 1.1, bends: { elbowR: [-0.9, -0.6, 0] }, on: ["hips", "handL", "footL", "footR"] },
      ],
    },
  },
  {
    id: "brother", name: "Older brother", look: { height: 1.82, build: "average", hair: "tuft", color: "#f0c3a0", accent: "#3f7d5a", manner: "caring" }, says: "sits",
    seat: { name: "Chair", size: [0.48, 0.45, 0.46], back: 0.95, color: "#a5744a" },
    face: { eyes: "happy", mouth: "smile" },
    shot: { size: "full", rule: "centre", facing: -34, move: { id: "close-up", amount: 0.45 } },
    next: {
      label: "Leans in to listen", text: "Leans in to listen, then nods.", words: { ready: "A small breath in, shoulders open.", action: "The chest goes first, the head follows with a tilt.", rest: "One slow nod, hands still." }, split: { ready: 0.35, settle: 1.1 }, face: { eyes: "happy", mouth: "smile" },
      steps: (S, F) => [
        { name: "Breath in", at: 0.32, ease: "ease-out", hips: [0, S, 0], lean: -2, neck: 2, footL: [0.1, 0.03, F], footR: [-0.1, 0.03, F], handL: [0.03, S + 0.055, F - 0.09], handR: [-0.02, S + 0.085, F - 0.1], on: ["hips", "footL", "footR", "handL", "handR"], sh: [0.012, -0.02], stretch: 0.2 },
        { name: "Leans in", at: 0.95, ease: "ease-in-out", hips: [0, S, 0.02], lean: 26, neck: -12, side: 4, tilt: 10, look: [16, 0], handL: [0.06, S + 0.06, F + 0.02], handR: [0.01, S + 0.09, F + 0.02], sh: [-0.012, 0.02], stretch: 0.05, hold: 0.35, on: ["hips", "footL", "footR"] },
        { name: "Nods", at: 1.65, ease: "ease-in-out", neck: 6, look: [16, 16], stretch: -0.12, on: ["hips", "footL", "footR", "handL", "handR"] },
        { name: "Up again", at: 2.1, ease: "ease-out", neck: -8, look: [16, -2], stretch: 0.05, hold: 0.7 },
      ],
    },
  },
  {
    id: "owner", name: "Café owner", look: { height: 1.66, build: "average", hair: "long", color: "#e8b796", accent: "#b0574f", manner: "worn" }, says: "sits after a long day",
    seat: { name: "Bench", size: [1, 0.36, 0.72], color: "#8b5e4b" },
    face: { eyes: "bored", mouth: "frown" },
    shot: { size: "full", rule: "centre", facing: 28, move: { id: "crane-down", amount: 0.55 }, spacing: "ease-out" },
    next: {
      label: "Folds up her legs", text: "Pulls her legs up one by one and sits cross-legged.", words: { ready: "Rocks back onto one arm.", action: "Draws one foot in, rests, then the other over it.", rest: "Everything lets go at once: shoulders, chest, then the head." }, split: { ready: 0.6, settle: 1.5 }, face: { eyes: "bored", mouth: "frown" },
      steps: (S, F) => [
        { name: "Rocks back", at: 0.6, ease: "ease-in-out", hips: [0, S, 0], lean: -10, neck: 14, side: -7, footL: [0.14, 0.03, F], footR: [-0.14, 0.03, F], handR: [-0.2, S - 0.055, -0.08], handL: [0.15, S + 0.05, 0.13], on: ["hips", "footR", "handR"], look: [0, 12], sh: [-0.01, 0.02] },
        { name: "One foot in", at: 1.25, ease: "ease-in-out", footL: [-0.05, S - 0.03, 0.16], handL: [0.02, S + 0.02, 0.17], lean: 4, stretch: -0.1, hold: 0.35, bends: { kneeL: [1, 0.15, 0.55] } },
        { name: "Then the other", at: 2.2, ease: "ease-in-out", footR: [0.07, S - 0.015, 0.2], handR: [-0.03, S + 0.02, 0.19], handL: [0.17, S + 0.03, 0.12], side: 5, lean: 14, bends: { kneeL: [1, 0.15, 0.55], kneeR: [-1, 0.15, 0.55] }, on: ["hips", "footL"] },
        { name: "Lets go", at: 2.95, ease: "ease-in", side: 0, lean: 24, neck: 24, handR: [-0.17, S + 0.03, 0.12], stretch: -0.7, sh: [-0.035, 0.045], on: ["hips", "footL", "footR", "handL", "handR"] },
        { name: "Half comes back", at: 3.7, ease: "ease-in-out", lean: 17, neck: 18, stretch: -0.3, hold: 0.9 },
      ],
    },
  },
  {
    id: "racer", name: "Racer", look: { height: 1.7, build: "slim", hair: "tuft", color: "#d9a382", accent: "#23252b", manner: "tough" }, says: "sits on the chair backwards",
    seat: { name: "Chair", size: [0.36, 0.44, 0.42], back: 0.86, color: "#b43d36" },
    face: { eyes: "angry", mouth: "flat" },
    shot: { size: "full", rule: "centre", facing: 60, move: { id: "arc-180", amount: 0.2, reverse: true } },
    next: {
      label: "Not impressed", text: "Drops her chin on her arms and stares.", words: { ready: "Nothing. She lets it wait.", action: "The chin drops onto the forearms.", rest: "One shoulder lifts, and that is the whole answer." }, split: { ready: 0.35, settle: 1 }, face: { eyes: "bored", mouth: "flat" },
      steps: (S) => [
        { name: "Waits", at: 0.35, ease: "ease-in-out", hips: [0, S, 0.01], lean: 17, neck: -10, look: [22, -2], footL: [0.19, 0.03, 0.04], footR: [-0.19, 0.03, 0.04], handL: [-0.02, 0.536, 0.16], handR: [0.02, 0.571, 0.15], on: ["hips", "footL", "footR", "handL", "handR"], sh: [-0.012, 0.012] },
        { name: "Chin down", at: 0.72, ease: "ease-in", hips: [0, S, -0.05], lean: 30, neck: 6, look: [0, -6], stretch: -0.25, sh: [0.03, 0.03], hold: 0.8 },
        { name: "One shoulder", at: 1.75, ease: "snap-hold", sh: [0.028, 0.03, 0.07, 0.03], tilt: -9, look: [-14, -6], hold: 0.25 },
        { name: "And back", at: 2.25, ease: "ease-in-out", sh: [0.028, 0.03], tilt: 0, look: [-6, -4], hold: 0.8 },
      ],
    },
  },
  {
    id: "wrestler", name: "Wrestler", look: { height: 2, build: "stocky", hair: "none", color: "#c98a63", accent: "#2f5f8f", manner: "hefty" }, says: "sits",
    seat: { name: "Chair", size: [0.62, 0.5, 0.56], back: 1, color: "#6b7a4a" },
    props: (at) => [...table("wrestler-table", [0.9, 0.72, 0.45], 0.98)(at), held("sweet", "Tiny sweet", "wrestler", "handR", [0.05, 0.05, 0.05], "#ff5c8a")],
    face: { eyes: "happy" },
    shot: { size: "full", rule: "centre", facing: -42, move: { id: "pull-back", amount: 0.4, reverse: true } },
    next: {
      label: "One tiny sweet", text: "Eats one tiny sweet with great care.", words: { ready: "Looks at it.", action: "Lifts it between two fingers, elbow high.", rest: "Leans back, very pleased." }, split: { ready: 0.6, settle: 1.3 }, face: { eyes: "happy", mouth: "smile" },
      steps: (S, F) => [
        { name: "Looks at it", at: 0.55, ease: "ease-in-out", hips: [0, S, 0], lean: 6, neck: 12, look: [-12, 16], footL: [0.2, 0.03, F], footR: [-0.2, 0.03, F], handL: [0.17, S + 0.055, F - 0.08], handR: [-0.07, S + 0.22, 0.21], on: ["hips", "footL", "footR", "handL"], sh: [0.006, 0.01], bends: { elbowR: [-1, 0.1, -0.1] }, hold: 0.45 },
        { name: "Head goes to meet it", at: 1.55, ease: "ease-in-out", lean: 12, neck: 14, tilt: -4, look: [0, 0], handR: [-0.02, S + 0.33, 0.235], bends: { elbowR: [-1, 0.1, -0.1] }, sh: [0.006, 0.01, 0.045, 0.02], stretch: 0.05 },
        { name: "Bite", at: 1.72, ease: "ease-in", neck: 20, stretch: -0.35, hold: 0.2 },
        { name: "Leans back pleased", at: 2.65, ease: "ease-in-out", lean: -9, neck: 0, tilt: 5, look: [0, -10], handR: [-0.17, S + 0.055, F - 0.1], stretch: 0.3, sh: [0, -0.02], bends: {}, hold: 0.8, on: ["hips", "footL", "footR", "handL", "handR"] },
      ],
    },
  },
  {
    id: "singer", name: "Singer", look: { height: 1.72, build: "slim", hair: "long", color: "#f3cdb0", accent: "#8c3f8f", manner: "elegant" }, says: "sits",
    seat: { name: "Chair", size: [0.46, 0.46, 0.44], back: 1.02, color: "#c9a24b" },
    face: { eyes: "open", mouth: "flat" },
    shot: { size: "full", rule: "centre", facing: 38, move: { id: "arc-180", amount: 0.18, reverse: true } },
    next: {
      label: "Turns to the light", text: "Brushes back her hair and turns to the light.", words: { ready: "The hand leaves the knee, wrist first.", action: "It rises in a wide curve past the face.", rest: "The head turns after it and the hand floats home." }, split: { ready: 0.35, settle: 1.2 }, face: { eyes: "wink", mouth: "smile" },
      steps: (S, F) => [
        { name: "Wrist leads", at: 0.35, ease: "ease-in", hips: [0, S, 0], lean: -6, neck: 2, side: 4, footL: [0.04, 0.03, F + 0.04], footR: [0.12, 0.11, F + 0.14], handL: [0.02, S + 0.11, F - 0.02], handR: [-0.14, S + 0.2, F + 0.04], look: [-12, 4], bends: { kneeR: [0.4, 0.8, 0.5] }, on: ["hips", "footL", "handL"], sh: [-0.018, -0.02], stretch: -0.05 },
        { name: "Past the face", at: 0.95, ease: "ease-in-out", handR: [-0.2, S + 0.42, 0.07], side: -4, tilt: -10, look: [-28, -6], stretch: 0.3, bends: { kneeR: [0.4, 0.8, 0.5], elbowR: [-1, -0.1, 0.1] }, hold: 0.2 },
        { name: "Turns to the light", at: 1.7, ease: "ease-out", handR: [-0.29, S + 0.27, 0.1], side: 0, tilt: 6, look: [30, -12], twist: 10, stretch: 0.2 },
        { name: "Hand floats home", at: 2.35, ease: "ease-in-out", handR: [-0.01, S + 0.14, F], look: [26, -8], twist: 6, stretch: 0.1, hold: 0.8 },
      ],
    },
  },
  {
    id: "reader", name: "Reader", look: { height: 1.6, build: "slim", hair: "tuft", color: "#eec39f", accent: "#e0a21b", manner: "dreamer" }, says: "sits, reading",
    seat: { name: "Stool", size: [0.38, 0.44, 0.38], color: "#7c8f5a" },
    props: () => [held("comic", "Comic", "reader", "handR", [0.2, 0.26, 0.015], "#3ba7f5")],
    face: { eyes: "open", mouth: "flat" },
    shot: { size: "full", rule: "centre", facing: 62 },
    next: {
      label: "Startled off the stool", text: "A noise makes him tumble backwards off the stool. He goes on reading.", words: { ready: "One frame of nothing, then every joint closes.", action: "He explodes backwards, limbs last, and lands on his back.", rest: "The legs swing past, come to rest in the air, and the comic comes back up." }, split: { ready: 0.62, settle: 1.6 }, face: { eyes: "shock", mouth: "oh" },
      steps: (S, F) => [
        { name: "Still reading", at: 0.4, ease: "ease-in-out", hips: [0, S, 0], lean: 18, neck: 28, footL: [0.1, 0.03, F], footR: [-0.1, 0.03, F], handL: [0.05, S + 0.13, 0.25], handR: [-0.05, S + 0.13, 0.25], look: [0, 22], on: ["hips", "footL", "footR"], sh: [0.03, 0.045] },
        { name: "Every joint closes", at: 0.56, ease: "ease-in", hips: [0, S - 0.005, 0.01], lean: 32, neck: 30, stretch: -0.9, sh: [0.08, 0.06], hold: 0.04 },
        { name: "Explodes backwards", at: 0.72, ease: "ease-out", hips: [0, S + 0.12, -0.13], lean: -38, neck: -8, handL: [0.3, S + 0.44, -0.02], handR: [-0.3, S + 0.42, 0], footL: [0.17, 0.34, 0.27], footR: [-0.15, 0.27, 0.3], stretch: 0.9, sh: [0.06, -0.03], look: [0, -14], on: [] },
        { name: "Lands on his back", at: 1.12, ease: "ease-in", hips: [0, 0.085, -0.42], lean: -88, neck: 14, handL: [0.3, 0.05, -0.62], handR: [-0.27, 0.06, -0.66], footL: [0.13, 0.42, -0.24], footR: [-0.11, 0.48, -0.3], stretch: -0.5, look: [0, 8], on: ["hips", "chest"] },
        { name: "Legs swing past", at: 1.42, ease: "ease-out", footL: [0.1, 0.49, -0.42], footR: [-0.1, 0.51, -0.47], stretch: 0.1 },
        { name: "Reads on", at: 2.35, ease: "ease-in-out", footL: [0.09, 0.32, -0.12], footR: [-0.01, 0.41, -0.16], handL: [0.05, 0.31, -0.62], handR: [-0.05, 0.31, -0.62], neck: 34, look: [0, 18], sh: [0.01, 0.02], stretch: 0, hold: 1.3, bends: { elbowL: [1, 0, 0], elbowR: [-1, 0, 0], kneeL: [0.1, 1, -0.4], kneeR: [-0.1, 1, -0.4] } },
      ],
    },
  },
];

export function sitsDoc(aspect = 16 / 9): AnimDoc {
  const doc: AnimDoc = { v: 1, style: "feature", sky: "#e4ecf2", floor: "#d6cbb8", elements: [], beats: [], shots: [] };
  let t = 0;
  TURNS.forEach((w, i) => {
    const at: Vec3 = [((i % 3) - 1) * APART, 0, (1 - Math.floor(i / 3)) * APART];
    const h = w.look.height;
    const [, top, deep] = w.seat.size;
    const astride = w.says.includes("backwards");
    const front = astride ? 0.14 * h : deep / 2 + 0.13 * h;
    const who = makeElement({ id: w.id, kind: "character", name: w.name, ...w.look, pos: [at[0], 0, at[2] + front], facing: 0 });
    doc.elements.push(who, makeElement({ id: `${w.id}-seat`, kind: "prop", name: w.seat.name, shape: "box", size: w.seat.size, color: w.seat.color, pos: at }));
    if (w.seat.back) doc.elements.push(makeElement({ id: `${w.id}-back`, kind: "prop", name: `${w.seat.name} back`, shape: "box", size: [w.seat.size[0], w.seat.back, 0.05], color: w.seat.color, pos: [at[0], 0, at[2] + (astride ? 1 : -1) * (deep / 2 + 0.025)] }));
    doc.elements.push(...(w.props?.(at) ?? []));
    const start = t + 0.3;
    const sit = { ...actSit(compile(doc), makeBeat(w.id, "sit", start, { id: `${w.id}-sits`, label: "Sits", text: w.says })), face: w.face };
    doc.beats.push(sit);
    const n = makeBeat(w.id, "idle", sit.start + sit.dur, { id: `${w.id}-next`, label: w.next.label, text: w.next.text });
    const next = { ...actAt(compile(doc), n, mannerOf(w.look.manner), { pos: at, facing: 0 }, w.next.steps(top / h + 0.085, Math.max(0.17, deep / 2 / h + 0.07), h), w.next.words, w.next.split), face: w.next.face };
    doc.beats.push(next);
    const end = next.start + next.dur + 0.25;
    const shot = makeShot(doc, t, end - t, [w.id], { id: `${w.id}-shot`, name: w.name, rule: w.shot.rule, size: w.shot.size, move: w.shot.move, spacing: w.shot.spacing });
    doc.shots.push(shot);
    const c = compile(doc);
    shot.camera = compose(c, shot, aspect);
    // Seen from the side that shows the most: the framing is turned about the seat.
    const a = ((w.shot.facing ?? 0) * Math.PI) / 180;
    const mid = bodyAt(c, w.id, sit.start + sit.dur)!.balls.hips.p;
    const turn = (p: Vec3): Vec3 => [mid[0] + (p[0] - mid[0]) * Math.cos(a) + (p[2] - mid[2]) * Math.sin(a), p[1], mid[2] - (p[0] - mid[0]) * Math.sin(a) + (p[2] - mid[2]) * Math.cos(a)];
    const [pos, target] = [turn(shot.camera.pos), turn(shot.camera.target)];
    shot.camera = { ...shot.camera, pos: pos.map((v, j) => target[j] + (v - target[j]) * 0.86) as Vec3, target };
    t = end;
  });
  // The acting gives the poses; the physics plays them.
  const out = allPhysical(doc);
  // The teen's foot comes down on the table, not into it.
  for (const b of out.beats) if (b.id === "teen-next-2") for (const p of [b.rig!.windup, b.rig!.action, b.rig!.end]) if (p) p.footR = [p.footR[0], p.footR[1] + 0.035, p.footR[2]];
  return out;
}

export function sitsProject(): Project {
  const base = palmProject();
  return {
    ...base,
    id: SITS_SAMPLE_ID,
    title: "Eight ways to sit",
    idea: "Eight characters are each asked to sit down. Who they are decides how.",
    story: { ...base.story, logline: "One word of direction, eight performances.", tone: "Light and observant." },
    outline: TURNS.map((w, i) => ({ id: `o${i + 1}`, sequence: `${String(i + 1).padStart(2, "0")} ${w.name}`, beat: "Sits", summary: w.next.text })),
    script: TURNS.map((w, i) => ({ ...base.script[0], id: `sb${i + 1}`, sequence: `${String(i + 1).padStart(2, "0")} ${w.name}`, title: "Sits", summary: `${w.name} ${w.says}. ${w.next.text}`, scenes: [] })),
    characters: TURNS.map((w) => ({ ...base.characters[0], id: `char-${w.id}`, name: w.name, color: w.look.accent ?? w.look.color ?? "#8b6cf6", role: mannerOf(w.look.manner).label, description: mannerOf(w.look.manner).blurb, appearance: "", personality: mannerOf(w.look.manner).blurb, want: "To sit down.", prompt: `${w.name.toLowerCase()}, stylised 3D feature animation character` })),
    environments: [{ ...base.environments[0], id: "studio", name: "Studio", description: "A plain, pale studio floor.", mood: "Calm.", lighting: "Soft daylight.", prompt: "a plain pale studio, soft daylight", floorColor: "#d6cbb8", skyColor: "#e4ecf2" }],
    anim: sitsDoc(),
    sampleVersion: SITS_SAMPLE_VERSION,
  };
}
