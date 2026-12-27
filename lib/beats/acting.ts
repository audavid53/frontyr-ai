// Acting: what turns "character sits" into a performance. A manner is a way of going about things, written as
// principles and as the few choices an animator makes from them: how long the body gets ready, how it lets go, how
// deep it folds, which part leads, what the shoulders do, and what it does with itself once it has arrived.
// The numbers come from studying eight people sitting down (stills of an animation test, 24 frames a second). They
// are kept as proportions and seconds to build new motion from, not as a copy of anyone's motion.
import type { Vec3 } from "@/lib/types";
import { ballAt, bodyAt, originOf, rotY, solidsFor, type Compiled } from "./engine";
import type { Solid } from "./physics";
import { BALLS, type AnimElement, type Ball, type Beat, type BodyKey, type Joint, type Shoulder, type Spacing } from "./types";

const RAD = Math.PI / 180;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** One pose as an animator would call it: the trunk by its angles, the rest by where it goes. Whatever is left out carries on from the pose before. */
export interface Step {
  name: string;
  /** Seconds from the start of the beat. */
  at: number;
  ease: Spacing;
  hold?: number;
  hips?: Vec3;
  /** Degrees: trunk forward, head further forward than the trunk, trunk and head to its left. */
  lean?: number;
  neck?: number;
  side?: number;
  tilt?: number;
  /** Exact places, or null to let it hang from the shoulder again. */
  handL?: Vec3 | null;
  handR?: Vec3 | null;
  footL?: Vec3;
  footR?: Vec3;
  /** What rests on something, until said otherwise. */
  on?: Ball[];
  /** Shoulders up and forward: both, or left and right. */
  sh?: [number, number] | [number, number, number, number];
  stretch?: number;
  look?: [number, number];
  twist?: number;
  turn?: number;
  bends?: Partial<Record<Joint, Vec3>>;
  turns?: BodyKey["turns"];
}

const HANG: Record<"handL" | "handR", Vec3> = { handL: [0.2, -0.24, 0.05], handR: [-0.2, -0.24, 0.05] };

/** Steps to whole poses. */
export function stage(steps: Step[], dur: number): BodyKey[] {
  let hips: Vec3 = [0, 0.47, 0];
  let [lean, neck, side, tilt, twist, turn] = [0, 5, 0, 0, 0, 0];
  let look: [number, number] = [0, 0];
  let on: Ball[] = ["footL", "footR"];
  let sh: number[] = [0, 0, 0, 0];
  let bends: Step["bends"];
  const feet: Record<"footL" | "footR", Vec3> = { footL: [0.1, 0.03, 0.03], footR: [-0.1, 0.03, 0.03] };
  const hands: Record<"handL" | "handR", Vec3 | null> = { handL: null, handR: null };
  return steps.map((s, i) => {
    hips = s.hips ?? hips;
    [lean, neck, side, tilt, twist, turn] = [s.lean ?? lean, s.neck ?? neck, s.side ?? side, s.tilt ?? tilt, s.twist ?? twist, s.turn ?? turn];
    look = s.look ?? look;
    on = s.on ?? on;
    bends = s.bends ?? bends;
    if (s.sh) sh = s.sh.length === 2 ? [...s.sh, ...s.sh] : s.sh;
    const limb = (deg: number, out: number, len: number): Vec3 => rotY([Math.sin(out * RAD) * len, Math.cos(deg * RAD) * Math.cos(out * RAD) * len, Math.sin(deg * RAD) * len], turn);
    const chest = add(hips, limb(lean, side, 0.21));
    const head = add(chest, limb(lean + neck, side + tilt, 0.21));
    for (const h of ["handL", "handR"] as const) if (s[h] !== undefined) hands[h] = s[h]!;
    for (const f of ["footL", "footR"] as const) if (s[f]) feet[f] = s[f]!;
    const hang = (h: "handL" | "handR"): Vec3 => add(chest, rotY(HANG[h], turn + twist * 0.7));
    const balls = { hips, chest, head, handL: hands.handL ?? hang("handL"), handR: hands.handR ?? hang("handR"), ...feet } as Record<Ball, Vec3>;
    const shoulders: { L: Shoulder; R: Shoulder } = { L: [sh[0], sh[1]], R: [sh[2], sh[3]] };
    return {
      id: `p${i + 1}`, name: s.name, t: r3(s.at / dur), ease: s.ease, hold: s.hold ?? 0,
      balls: Object.fromEntries(BALLS.map((b) => [b, balls[b].map(r3)])) as Record<Ball, Vec3>,
      contacts: [...on], shoulders, stretch: s.stretch ?? 0, turn, twist, look: [...look],
      ...(bends ? { bends } : {}), ...(s.turns ? { turns: s.turns } : {}),
    };
  });
}

/* ───────────── manners ───────────── */

/** How someone sits, in the choices that matter. */
export interface SitStyle {
  /** Seconds: business before, hips travelling back, the drop itself, sinking, and coming back up. */
  ready: number;
  lower: number;
  drop: number;
  sink: number;
  recover: number;
  /** Degrees the trunk goes forward as the hips go back, and what is left of it at the end. */
  fold: number;
  end: number;
  neck: number;
  /** 0…1: how hard the body is squashed by the seat. */
  squash: number;
  /** Half the width between the knees and feet, body heights. */
  knees: number;
  sh: [number, number];
  hold: number;
}
export interface Manner {
  id: string;
  label: string;
  /** One line for the person choosing it. */
  blurb: string;
  /** For the AI and the reading: how this person does anything at all. */
  principle: string;
  intent: Beat["intent"];
  weight: number;
  driver: Ball;
  sit: SitStyle;
  /** The sit in words. */
  sits: { ready: string; action: string; rest: string };
  eyes?: string;
  mouth?: string;
}

const m = (x: Manner) => x;
export const MANNERS: Manner[] = [
  m({ id: "everyday", label: "Everyday", blurb: "At ease, nothing to prove.", intent: "neutral", weight: 0.5, driver: "hips",
    principle: "Plain and economical. A small look first, the hips lead, the hands help a little, and the body lets go once it has arrived.",
    sit: { ready: 0.35, lower: 0.42, drop: 0.2, sink: 0.12, recover: 0.55, fold: 36, end: -2, neck: 4, squash: 0.55, knees: 0.1, sh: [0, 0], hold: 0.8 },
    sits: { ready: "Glances back to find the seat.", action: "Hips go back while the head goes forward, then the weight drops the last bit.", rest: "Folds on contact and uncurls: hips, chest, then head. The hands land on the thighs one after the other." } }),
  m({ id: "gentle", label: "Gentle giant", blurb: "Slow, even, careful of everything.", intent: "neutral", weight: 0.35, driver: "chest",
    principle: "The whole body moves as one soft mass, slowly and evenly, with tiny tilts of the head for thoughts. It asks permission of the furniture. Long still holds; the calm makes any accident funny.",
    sit: { ready: 0.7, lower: 1.1, drop: 0.55, sink: 0.35, recover: 0.8, fold: 24, end: 4, neck: 2, squash: 0.35, knees: 0.12, sh: [-0.012, 0.02], hold: 1 },
    sits: { ready: "Studies the seat with a small tilt of the head.", action: "Lowers itself as one piece, arms hanging, testing the seat.", rest: "Settles without a bounce and holds perfectly still." } }),
  m({ id: "cool", label: "Laid-back teen", blurb: "Loose, drops into things, half attending.", intent: "confident", weight: 0.4, driver: "hips",
    principle: "Attention is somewhere else, so the body is thrown rather than placed. No care on the way in, a rebound that turns into a slouch, limbs that arrive late and drape. One gesture runs into the next.",
    sit: { ready: 0.15, lower: 0.22, drop: 0.17, sink: 0.1, recover: 0.35, fold: 30, end: -22, neck: 26, squash: 0.85, knees: 0.15, sh: [0.012, 0.025], hold: 1.1 },
    sits: { ready: "Barely looks.", action: "Lets go and drops.", rest: "Bounces straight into a slouch, one leg thrown out and then the other over it." } }),
  m({ id: "caring", label: "Kind caretaker", blurb: "Considerate, checks first, lands softly.", intent: "neutral", weight: 0.5, driver: "chest",
    principle: "Thinks of others and of things before itself. Reaches ahead with open hands, controls the whole way down, finishes softly, then looks to see who needs something.",
    sit: { ready: 0.5, lower: 0.5, drop: 0.45, sink: 0.14, recover: 0.8, fold: 42, end: 4, neck: 0, squash: 0.4, knees: 0.09, sh: [-0.01, 0.01], hold: 0.8 },
    sits: { ready: "Finds the seat with one hand.", action: "The head leads forward and down, the hands hold the sides of the seat, and the hips are let down under control.", rest: "Uncurls slowly, hips to head, hands coming together in the lap." } }),
  m({ id: "worn", label: "Worn out", blurb: "Every part is heavy, every move costs.", intent: "tired", weight: 0.75, driver: "head",
    principle: "Gravity wins a little at every joint. The head hangs first, one arm carries the body, phases are long and separate with rests between them, one side does more than the other. The last bit is given up, not done.",
    sit: { ready: 0.8, lower: 0.9, drop: 0.26, sink: 0.3, recover: 1.1, fold: 46, end: 20, neck: 22, squash: 0.8, knees: 0.13, sh: [-0.028, 0.035], hold: 1.2 },
    sits: { ready: "Stops, head down, and puts one hand behind for support.", action: "Goes down on that arm in stages and gives up the last bit.", rest: "Sinks past the pose, breathes out, and only half comes back up." } }),
  m({ id: "tough", label: "Tough", blurb: "Direct, no wasted move, then stillness.", intent: "confident", weight: 0.55, driver: "hips",
    principle: "Economy. Straight to the point, fast, almost no settle; the pose is taken and kept. Attitude is in the wide base, the low shoulders and how little moves afterwards: a slow turn of the head is enough.",
    sit: { ready: 0.18, lower: 0.24, drop: 0.13, sink: 0.06, recover: 0.22, fold: 26, end: 16, neck: -14, squash: 0.35, knees: 0.2, sh: [-0.012, 0.012], hold: 1.6 },
    sits: { ready: "Does not look.", action: "Legs wide, straight down.", rest: "Stops dead. Forearms drop on the thighs one after the other and nothing else moves." } }),
  m({ id: "hefty", label: "Big and careful", blurb: "A heavy body with delicate hands.", intent: "neutral", weight: 0.95, driver: "hips",
    principle: "Mass first: long to start, impossible to stop, deep fold, one slow rebound. Then the contrast: the smallest things are done with the fingertips. Shoulders wide, elbows out, knees apart to make room.",
    sit: { ready: 0.45, lower: 0.4, drop: 0.14, sink: 0.16, recover: 0.5, fold: 40, end: 0, neck: 8, squash: 1, knees: 0.19, sh: [0.006, -0.01], hold: 0.9 },
    sits: { ready: "Turns the hips to the seat and feels for it.", action: "Past the balance point the weight simply falls.", rest: "Folds deep over wide knees, comes back up once, and plants a hand on the thigh." } }),
  m({ id: "elegant", label: "Elegant", blurb: "Long lines, big arcs, a finished pose.", intent: "confident", weight: 0.3, driver: "chest",
    principle: "Every move is a line drawn from the chest to the fingertips. A held, arched preparation, a quick quiet drop with knees together, then overlapping arcs that end one by one in a composed picture.",
    sit: { ready: 0.65, lower: 0.38, drop: 0.24, sink: 0.12, recover: 0.4, fold: 34, end: -8, neck: 2, squash: 0.45, knees: 0.045, sh: [-0.018, -0.02], hold: 1 },
    sits: { ready: "Smooths the back of the clothes, back in a long curve, and holds it.", action: "Knees together, straight back, down in one line.", rest: "Leans back as one leg sweeps up and crosses; the hands land on the knee one after the other and the chin lifts last." } }),
  m({ id: "dreamer", label: "Lost in thought", blurb: "The body does it alone; the mind is elsewhere.", intent: "neutral", weight: 0.4, driver: "hips",
    principle: "The eyes never leave what holds them, so nothing is anticipated and the body feels its own way, hunched around the thing. Long near-still stretches with small drifts. When the world does arrive it is a shock.",
    sit: { ready: 0.3, lower: 0.5, drop: 0.24, sink: 0.14, recover: 0.7, fold: 32, end: 16, neck: 26, squash: 0.45, knees: 0.09, sh: [0.03, 0.045], hold: 1.6 },
    sits: { ready: "Eyes stay on what is in the hands.", action: "Backs into the seat by feel.", rest: "Curls round it again and forgets the room." } }),
];
const BY_ID = new Map(MANNERS.map((x) => [x.id, x]));
export const mannerOf = (id: string | undefined): Manner => BY_ID.get(id ?? "") ?? MANNERS[0];

const WORDS: [string, RegExp][] = [
  ["worn", /tired|exhaust|weary|worn|sleepy|spent|long day/],
  ["elegant", /elegan|gracefu|lad(?:y|ies)|posh|delicate(?:ly)?|poised|refined/],
  ["tough", /tough|direct(?:ly)?|attitude|mean|gruff|confront|bold/],
  ["cool", /cool|casual|laid.?back|slouch|teen|bored|flop|lazy|lazily|phone/],
  ["hefty", /heavy|heavily|huge|massive|\bbig\b|large|giant|bulky/],
  ["gentle", /gentl|slow(?:ly)?|robot|soft(?:ly)?|careful giant/],
  ["caring", /kind|polite|considerate|careful(?:ly)?|warm/],
  ["dreamer", /read(?:s|ing)?|absent|distract|lost in|dream|book|comic/],
];
/** The manner the words ask for, else the character's own, else one that fits the build. */
export function mannerFor(text: string, el: Pick<AnimElement, "manner" | "build"> | undefined): Manner {
  const said = WORDS.find(([, re]) => re.test(text.toLowerCase()))?.[0];
  return mannerOf(said ?? el?.manner ?? (el?.build === "stocky" ? "hefty" : undefined));
}

/* ───────────── sitting ───────────── */

/** The seat in the axes of the beat. */
export interface Seat {
  /** Middle of the seat on the floor, body heights, and the way someone sitting on it faces. */
  at: Vec3;
  turn: number;
  /** Top of the seat, and half its depth. */
  top: number;
  deep: number;
  /** Sat on the wrong way round, a leg each side: half the seat's width, and the back rest to lean on (how far ahead, how high). */
  astride?: { wide: number; rest?: { ahead: number; top: number } };
}
/** What a manner does once it is down, in the sitter's own axes: added after the seat has taken the weight. */
function after(id: string, t: number, S: number, F: number, st: SitStyle, rest?: { ahead: number; top: number }): Step[] {
  if (rest) {
    // The back rest is there to be leaned on, forearms along the top.
    const top = rest.top + 0.03;
    return [
      { name: "First forearm down", at: t + 0.3, ease: "ease-in", hips: [0, S, 0.01], lean: 18, neck: -10, side: 4, handL: [-0.02, top, rest.ahead + 0.03], on: ["hips", "footL", "footR", "handL"] },
      { name: "Second one, and still", at: t + 0.54, ease: "ease-in", side: 0, handR: [0.02, top + 0.035, rest.ahead + 0.02], look: [0, -2], hold: st.hold, on: ["hips", "footL", "footR", "handL", "handR"] },
      { name: "Only the head turns", at: t + 0.54 + st.hold + 0.45, ease: "ease-in-out", look: [30, -4], hold: 0.4 },
    ];
  }
  const lap = S + 0.055;
  const thigh = (x: number, z = F - 0.05): Vec3 => [x, lap, z];
  if (id === "cool") return [
    { name: "Slouch, leg out", at: t + 0.42, ease: "ease-out", hips: [0, S, 0.05], lean: st.end, neck: st.neck, side: 3, footL: [0.12, 0.04, F + 0.24], handL: thigh(0.12, 0.12), handR: null, on: ["hips", "handL"], stretch: 0.15 },
    { name: "Other leg over it", at: t + 0.85, ease: "snap-hold", footR: [0.05, 0.1, F + 0.26], look: [-14, 10], hold: st.hold, on: ["hips", "handL", "footL"] },
  ];
  if (id === "elegant") return [
    { name: "Leg sweeps up", at: t + 0.38, ease: "ease-in-out", hips: [0, S, -0.01], lean: -12, neck: 0, footR: [-0.02, 0.27, F + 0.26], footL: [0.04, 0.03, F + 0.04], handL: [0.24, S + 0.16, 0.06], handR: [-0.24, S + 0.19, 0.04], on: ["hips", "footL"], stretch: 0.3, side: -4 },
    { name: "Crosses, hands follow", at: t + 0.74, ease: "ease-out", lean: -4, neck: -2, footR: [0.12, 0.11, F + 0.14], handL: [0.02, lap + 0.055, F - 0.02], handR: [-0.01, lap + 0.085, F], stretch: 0.05, bends: { kneeR: [0.4, 0.8, 0.5] }, side: 0, twist: -8, on: ["hips", "footL"] },
    { name: "Chin lifts", at: t + 1.1, ease: "ease-in-out", lean: st.end, neck: 4, look: [-12, -9], stretch: 0.15, hold: st.hold, on: ["hips", "footL", "handL", "handR"] },
  ];
  if (id === "tough") return [
    { name: "First forearm down", at: t + 0.3, ease: "ease-in", hips: [0, S, 0.01], lean: st.end, neck: st.neck, handL: thigh(0.15), on: ["hips", "footL", "footR", "handL"] },
    { name: "Second one, and still", at: t + 0.52, ease: "ease-in", handR: thigh(-0.15), look: [0, -4], hold: st.hold, on: ["hips", "footL", "footR", "handL", "handR"] },
    { name: "Only the head turns", at: t + 2.4, ease: "ease-in-out", look: [28, -6], hold: 0.3 },
  ];
  const l = id === "dreamer" ? ([0.05, S + 0.13, 0.25] as Vec3) : id === "caring" ? thigh(0.03, F - 0.09) : id === "worn" ? thigh(0.15, F) : id === "hefty" ? thigh(0.17, F - 0.03) : thigh(0.11);
  const r = id === "dreamer" ? ([-0.05, S + 0.13, 0.25] as Vec3) : id === "caring" ? ([-0.02, lap + 0.03, F - 0.1] as Vec3) : id === "worn" ? thigh(-0.13, F - 0.02) : id === "gentle" ? thigh(-0.12) : id === "hefty" ? thigh(-0.15, F - 0.08) : thigh(-0.11);
  const book = id === "dreamer";
  const on: Ball[] = book ? ["hips", "footL", "footR"] : ["hips", "footL", "footR", "handL", "handR"];
  return [{
    name: id === "worn" ? "Half comes back" : "Uncurls and rests", at: t + st.recover, ease: "ease-in-out", hips: [0, S, 0], lean: st.end, neck: st.neck, side: id === "worn" ? 4 : 0, handL: l, handR: r, look: book ? [0, 22] : [0, 0], stretch: id === "worn" ? -0.25 : 0.08, hold: st.hold, on,
    ...(id === "hefty" ? { bends: { elbowL: [1, -0.1, -0.2], elbowR: [-1, -0.1, -0.2] } as Step["bends"] } : {}),
  }];
}

/** Someone sitting down in their own way: get ready, counterbalance, drop, fold, come back. Four to eight poses, whatever the length. */
export function sitSteps(who: Manner, seat: Seat, from: { feet: [Vec3, Vec3]; hands?: "busy" }): { steps: Step[]; dur: number; ready: number; settle: number } {
  const st = who.sit;
  const S = seat.top + 0.085;
  const F = seat.astride ? 0.04 : Math.max(0.17, seat.deep + 0.07);
  const k = seat.astride ? Math.max(st.knees, seat.astride.wide + 0.07) : st.knees;
  const turned = Math.abs(seat.turn) > 25;
  const book = who.id === "dreamer";
  const hold: Pick<Step, "handL" | "handR"> = book ? { handL: [0.05, 0.62, F + 0.13], handR: [-0.05, 0.62, F + 0.13] } : {};
  const feet: Pick<Step, "footL" | "footR"> = { footL: [k + 0.01, 0.03, F], footR: [-k - 0.01, 0.03, F] };
  const steps: Step[] = [];
  let t = st.ready + (turned ? 0.35 : 0);
  steps.push({
    name: seat.astride ? "Steps astride" : turned ? "Turns to it" : "Gets ready", at: t, ease: turned ? "ease-in-out" : "ease-out", hips: [0, 0.465, F - 0.03], ...feet, ...hold,
    lean: who.id === "worn" ? 16 : who.id === "elegant" ? 20 : who.id === "cool" ? 6 : 3, neck: who.id === "worn" ? 26 : book ? 30 : 4, side: who.id === "elegant" ? -4 : 0,
    look: book ? [0, 20] : who.id === "tough" || who.id === "cool" ? [0, 8] : [32, 14], sh: st.sh, stretch: who.id === "elegant" ? 0.35 : who.id === "worn" ? -0.2 : 0.12,
    ...(who.id === "elegant" ? { handL: [0.14, 0.4, F - 0.16], handR: [-0.14, 0.4, F - 0.16], hold: 0.3 } : {}),
    ...(who.id === "worn" ? { handR: [-0.17, seat.top + 0.03, -0.02], on: ["footL", "footR", "handR"], hold: 0.2 } : {}),
    ...(who.id === "caring" ? { handR: [-0.17, seat.top + 0.03, 0.02], lean: 24, neck: 6, on: ["footL", "footR", "handR"] } : {}),
    ...(who.id === "gentle" ? { tilt: 9, hold: 0.25 } : {}),
  });
  // The hold is part of getting ready: the way down keeps its own time.
  steps[0].at = Math.max(0.2, t - (steps[0].hold ?? 0));
  t += st.lower;
  const low = Math.max(S + 0.05, 0.47 - (0.47 - S) * 0.55);
  steps.push({
    name: "Hips back, head forward", at: t, ease: "ease-in-out", hips: [0, low, F - 0.14], lean: st.fold, neck: book ? 14 : -8, side: 0, tilt: 0, look: book ? [0, 14] : [0, 4], stretch: 0.05,
    ...(who.id === "caring" ? { handL: [0.17, seat.top + 0.03, 0.02], on: ["footL", "footR", "handL", "handR"] as Ball[] } : who.id === "worn" ? {} : book ? { handL: [0.05, S + 0.2, F + 0.12], handR: [-0.05, S + 0.2, F + 0.12] } : who.id === "gentle" ? {} : { handL: [k + 0.05, 0.4, F + 0.1], handR: [-k - 0.05, 0.38, F + 0.08] }),
  });
  const down = steps.at(-1)!.on ?? steps[0].on ?? ["footL", "footR"];
  t += st.drop;
  const hit = t;
  steps.push({ name: "Meets the seat", at: t, ease: who.id === "gentle" || who.id === "caring" ? "ease-in-out" : "ease-in", hips: [0, S, 0], lean: st.fold * 0.72, neck: st.neck * 0.5, stretch: -0.3 * st.squash, on: [...down, "hips"] });
  t += st.sink;
  steps.push({ name: "Folds", at: t, ease: "ease-out", lean: st.fold * 0.85, neck: Math.max(10, st.neck), stretch: -st.squash, sh: [st.sh[0] + 0.02 * st.squash, st.sh[1] + 0.02] });
  const rest = after(who.id, t, S, F, st, seat.astride?.rest);
  rest[0].sh = st.sh;
  if (!rest[0].on) rest[0].on = ["hips", "footL", "footR"];
  steps.push(...rest);
  const dur = r3(rest.at(-1)!.at + (rest.at(-1)!.hold ?? 0.4));
  // From the seat's axes to the beat's.
  const place = (v: Vec3): Vec3 => add([seat.at[0], 0, seat.at[2]], rotY(v, seat.turn));
  const placed = steps.map((s) => ({ ...s, turn: (s.turn ?? 0) + seat.turn, ...Object.fromEntries((["hips", "handL", "handR", "footL", "footR"] as const).filter((x) => s[x]).map((x) => [x, place(s[x] as Vec3)])) }));
  // Standing in the right place already, it does not shuffle its feet first.
  if (!turned && (["footL", "footR"] as const).every((x, i) => Math.hypot(placed[0][x]![0] - from.feet[i][0], placed[0][x]![2] - from.feet[i][2]) < 0.07)) for (const [i, x] of (["footL", "footR"] as const).entries()) placed[0][x] = from.feet[i];
  return { steps: placed, dur, ready: steps[0].at, settle: r3(dur - hit) };
}

/** The nearest thing at sitting height, seen from whoever is about to sit. */
export function findSeat(solids: Solid[], astride = false): Seat | null {
  const backOf = (o: Solid, top: number) => solids.find((s) => s !== o && s.centre[1] + s.half[1] > top + 0.1 && Math.hypot(s.centre[0] - o.centre[0], s.centre[2] - o.centre[2]) < Math.max(o.half[0], o.half[2]) + 0.12);
  // Nearest first, but people sit on what is behind them, at knee height, and rather on something with a back than on a table.
  const near = solids
    .map((o) => ({ o, top: o.centre[1] + o.half[1], d: Math.hypot(o.centre[0], o.centre[2]) }))
    .filter(({ o, top, d }) => top > 0.1 && top < 0.42 && o.half[1] > 0.02 && d < 0.95 && Math.min(o.half[0], o.half[2]) > 0.07 && Math.max(o.half[0], o.half[2]) < 0.9)
    .map((x) => ({ ...x, cost: x.d + Math.max(0, x.o.centre[2]) * 0.5 + Math.abs(x.top - 0.26) * 1.5 - (backOf(x.o, x.top) ? 0.3 : 0) }))
    .sort((a, b) => a.cost - b.cost)[0];
  if (!near) return null;
  const { o, top } = near;
  if (astride) {
    // Sat on backwards, the sitter faces the back rest.
    const b = backOf(o, top);
    const [dx, dz] = b ? [b.centre[0] - o.centre[0], b.centre[2] - o.centre[2]] : [0, 1];
    return { at: [o.centre[0], 0, o.centre[2]], turn: Math.round(Math.atan2(dx, dz) / RAD), top, deep: Math.min(o.half[0], o.half[2]), astride: { wide: o.half[0], ...(b ? { rest: { ahead: Math.hypot(dx, dz), top: b.centre[1] + b.half[1] } } : {}) } };
  }
  // A back rest says which way the seat faces; without one, whoever comes to it sits facing the way they came from.
  const back = backOf(o, top);
  const turn = back && Math.hypot(back.centre[0] - o.centre[0], back.centre[2] - o.centre[2]) > 0.03 ? Math.atan2(o.centre[0] - back.centre[0], o.centre[2] - back.centre[2]) / RAD : o.centre[2] < 0.02 ? 0 : 180;
  const deep = Math.min(o.half[0], o.half[2]);
  return { at: [o.centre[0], 0, o.centre[2]], turn: ((turn + 540) % 360) - 180, top, deep };
}

/** Turn a plain "sits" into this character's way of sitting, on the seat that is there. */
export function actSit(c: Compiled, b: Beat, text = b.text): Beat {
  const el = c.doc.elements.find((e) => e.id === b.el);
  const o = originOf(c, b);
  const now = bodyAt(c, b.el, b.start);
  if (!el || !o || !now) return b;
  const H = el.height;
  const local = (p: Vec3) => rotY([p[0] - o.root[0], p[1] - o.root[1], p[2] - o.root[2]], -o.yaw).map((v) => v / H) as Vec3;
  const solids = solidsAround(c, b);
  const seat = findSeat(solids, /backwards?|astride|straddl|wrong way round/i.test(text)) ?? { at: [0, 0, -0.2] as Vec3, turn: 0, top: 0.205, deep: 0.12 };
  const who = mannerFor(text, el);
  const feet = (["footL", "footR"] as const).map((x) => local(ballAt(c, b.el, x, b.start))) as [Vec3, Vec3];
  const { steps, dur, ready, settle } = sitSteps(who, seat, { feet });
  return perform(b, who, stage(steps, dur), dur, ready, settle, { ...who.sits, reading: `${el.name} is played as “${who.label.toLowerCase()}”. ${who.principle}` });
}

/** Put acted poses on a beat, with the direction written out so it can be read and changed. */
export function perform(b: Beat, who: Manner, poses: BodyKey[], dur: number, ready: number, settle: number, words: { ready: string; action: string; rest: string; reading?: string }): Beat {
  return {
    ...b, poses, dur, physics: 0.8, free: undefined, edits: undefined, keys: undefined, turn: undefined, arc: 0.55,
    path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 },
    antic: { secs: ready, text: words.ready }, action: words.action, settle: { secs: settle, text: words.rest },
    intent: who.intent, drawnFor: who.intent, weight: who.weight, driver: who.driver, reading: words.reading ?? b.reading,
    secondary: { ...b.secondary, amount: who.id === "tough" ? 0.25 : who.id === "gentle" ? 0.3 : 0.8 },
  };
}

/** Blocks around the character as this beat begins, in its axes. */
export function solidsAround(c: Compiled, b: Beat): Solid[] {
  const o = originOf(c, b);
  const el = c.doc.elements.find((e) => e.id === b.el);
  return o && el ? solidsFor(c.doc, b, o, el.height) : [];
}

/** Acting written in the axes of a place (a chair, a spot on the floor) instead of the beat's own: x = its left, z = the way it faces, body heights. */
export function actAt(c: Compiled, b: Beat, who: Manner, place: { pos: Vec3; facing: number }, steps: Step[], words: { ready: string; action: string; rest: string; reading?: string }, split: { ready: number; settle: number }): Beat {
  const o = originOf(c, b);
  if (!o) return b;
  const turn = place.facing - o.yaw;
  const at = rotY([place.pos[0] - o.root[0], 0, place.pos[2] - o.root[2]], -o.yaw).map((v) => v / o.height) as Vec3;
  const put = (v: Vec3): Vec3 => add(at, rotY(v, turn));
  const last = steps.at(-1)!;
  const dur = r3(last.at + (last.hold ?? 0.3));
  const placed = steps.map((s) => ({ ...s, turn: (s.turn ?? 0) + turn, ...Object.fromEntries((["hips", "handL", "handR", "footL", "footR"] as const).filter((x) => s[x]).map((x) => [x, put(s[x] as Vec3)])) }));
  return perform(b, who, stage(placed, dur), dur, split.ready, split.settle, words);
}
