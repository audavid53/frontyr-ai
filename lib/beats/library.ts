// The reference library: how pieces of good motion are built, as numbers and one lesson each. The AI is shown the
// closest few to learn proportions from; it never gets the motion itself. Anything in the editor can be measured and
// kept here too, so the library grows with every clip somebody blocks out.
import { uid } from "@/lib/utils";
import { bend } from "./critique";
import { ballAt, dist, phases, type Compiled } from "./engine";
import { BALLS, type Ball, type Beat, type Reference } from "./types";

const ref = (id: string, name: string, tags: string, secs: [number, number, number], poses: number, lead: Ball, late: Reference["late"], peak: number, arc: number, lesson: string): Reference => ({ id, name, tags: tags.split(" "), secs: { ready: secs[0], move: secs[1], rest: secs[2] }, poses, lead, late, peak, arc, lesson });

/**
 * Sits, slide and speech, read from stills of three clips. Seconds are good to a frame or two. How many frames each part
 * is late, the peak and the arc of the sits are estimates by eye.
 */
export const LIBRARY: Reference[] = [
  ref("sit-soft", "Sits like a gentle giant", "sit lower slow careful gentle soft big robot", [0.7, 1.6, 0.8], 5, "chest", { hips: 1, head: 1, handL: 2, handR: 2 }, 0.5, 0.08, "Even speed and one-piece motion read as softness. The stillness after it is what makes the next accident funny."),
  ref("sit-cool", "Drops into a slouch", "sit slouch casual cool teen flop phone relax lean", [0.4, 0.2, 1.1], 6, "hips", { chest: 2, head: 4, handL: 5, handR: 5 }, 0.7, 0.25, "The rebound from the seat is not a settle, it is the start of the next gesture: slouch, one leg, then the other."),
  ref("sit-kind", "Sits down considerately", "sit polite kind careful brother gentle adult", [0.5, 0.5, 0.9], 5, "chest", { hips: 2, head: 1, handL: 1, handR: 3 }, 0.5, 0.35, "A hand finds the seat before the weight goes. Half a second down under control, then nearly a second to uncurl hips, chest, head."),
  ref("sit-tired", "Gives in to the chair", "sit tired exhausted old weary collapse", [0.8, 1.7, 1.2], 6, "head", { chest: 2, hips: 4, handL: 5, handR: 0 }, 0.75, 0.2, "One arm carries the body and one side does more than the other. Separate stages with a rest between, and the last few centimetres are dropped."),
  ref("sit-tough", "Takes the chair", "sit tough direct attitude confront straddle bold", [0.45, 0.13, 0.4], 5, "hips", { chest: 1, head: 2, handL: 5, handR: 14 }, 0.75, 0.1, "Three frames down and nearly no settle. The forearms land one after the other, then only the head moves."),
  ref("sit-heavy", "A heavy man sits", "sit heavy big man weight massive lift thud", [0.6, 0.14, 0.4], 5, "hips", { chest: 2, head: 4, handL: 5, handR: 7 }, 0.8, 0.3, "Past the balance point the weight just falls. One deep fold, one rebound. Afterwards the hands are small and exact, which makes the body look heavier."),
  ref("sit-elegant", "Sits like a drawn line", "sit elegant lady graceful dance pose cross legs", [0.9, 0.24, 1], 7, "chest", { hips: 1, head: 3, handL: 5, handR: 8 }, 0.55, 0.45, "The preparation is held in an arched back for over half a second, so the quick sit is a surprise. Leg, first hand, second hand and chin finish at four different moments."),
  ref("sit-absent", "Sits while reading", "sit read book distracted absent thinking", [0.3, 0.7, 1.6], 4, "hips", { chest: 2, head: 1, handL: 0, handR: 0 }, 0.55, 0.12, "The eyes and hands keep to the book, so the hips have to find the chair alone. No glance back, no anticipation."),
  ref("startle", "Thrown back by a fright", "startle shock scared surprise jump recoil explode panic fall", [0.12, 0.1, 1.1], 5, "chest", { head: 1, handL: 2, handR: 2, footL: 2, footR: 3 }, 0.25, 0.15, "Curls in for two or three frames, then everything flies out in two. The stretched pose hangs for half a second before the fall: that is where it is read."),
  ref("slide", "Slides down and springs off", "slide drop jump land leap spring pose fall", [0.35, 0.33, 0.75], 6, "hips", { chest: 2, head: 4, handL: 5, handR: 6 }, 0.8, 0.3, "Long fast fall, two-frame jam, slow rise into the pose. The contrast is the energy."),
  ref("point-home", "Makes a point from a chair", "talk speak explain argue persuade advice say tell point", [0.75, 2.6, 1.2], 6, "chest", { head: 1, handR: 4, handL: 9 }, 0.45, 0.4, "Head lifts before the strong word, scoops under on it, and floats up on the far side. The hand draws in low first, swings wide four frames after the head and comes home by another way. Between points nearly nothing moves."),
];

const words = (t: string) => new Set(t.toLowerCase().match(/[a-z]{3,}/g)?.map((w) => w.replace(/(?:ting|ing|s|ly)$/, "").replace(/^sat$/, "sit")) ?? []);
/** The references that share most words with the direction. People's own come first when they match as well. */
export function closest(text: string, own: Reference[] = [], most = 3): Reference[] {
  const asked = words(text);
  return [...own, ...LIBRARY]
    .map((r, i) => ({ r, i, hits: [...words(`${r.tags.join(" ")} ${r.name}`)].filter((w) => asked.has(w)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.i - b.i)
    .slice(0, most)
    .map((x) => x.r);
}

export const referenceWords = (r: Reference) =>
  `- ${r.name}: ready ${r.secs.ready.toFixed(2)} s, main move ${r.secs.move.toFixed(2)} s, coming to rest ${r.secs.rest.toFixed(2)} s, ${r.poses} poses. Led by the ${r.lead}; frames later: ${Object.entries(r.late).map(([b, f]) => `${b} ${f}`).join(", ") || "none"}. Fastest at ${Math.round(r.peak * 100)}% of the main move. Head leaves the straight line by ${r.arc.toFixed(2)} of the distance. ${r.lesson}`;

/** Read a beat the way an animator reads a clip: when it is fastest, who leads, who follows and how far it strays. */
export function measure(c: Compiled, b: Beat): Reference {
  const p = phases(b);
  const n = Math.max(6, Math.min(480, Math.round(p.dur * 24)));
  const at = (x: Ball) => Array.from({ length: n + 1 }, (_, i) => ballAt(c, b.el, x, b.start + (i / n) * p.dur));
  const line = Object.fromEntries(BALLS.map((x) => [x, at(x)])) as Record<Ball, ReturnType<typeof at>>;
  const top = (x: Ball) => {
    const v = line[x].slice(1).map((q, i) => dist(q, line[x][i]));
    const max = Math.max(...v);
    return max < 1e-4 ? null : v.indexOf(max);
  };
  const lead = top(b.driver) ?? top("hips") ?? 0;
  const late = Object.fromEntries(BALLS.filter((x) => x !== b.driver && !x.startsWith("foot")).flatMap((x) => {
    const f = top(x);
    return f === null ? [] : [[x, Math.max(0, f - lead)]];
  }));
  const [from, to] = [Math.round((p.antic / p.dur) * n), Math.round(((p.antic + p.action) / p.dur) * n)];
  return {
    id: uid("r"), name: b.label, tags: [...words(`${b.label} ${b.text} ${b.intent}`)].slice(0, 16),
    secs: { ready: p.antic, move: p.action, rest: p.settle }, poses: b.poses?.length ?? c.keys.get(b.id)?.length ?? 0,
    lead: b.driver, late, peak: Math.min(1, Math.max(0, (lead - from) / Math.max(1, to - from))), arc: Math.min(1, bend(line.head.slice(from, to + 1)).share),
    lesson: (b.reading || b.settle.text || b.action).slice(0, 300),
  };
}
