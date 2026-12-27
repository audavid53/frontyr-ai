// Speech as movement. The words set the rhythm: every syllable opens and closes the mouth and stretches and
// squashes the head a little, and every phrase has one word the whole body plays. The shapes come from the
// seated speech in the arcs lesson, measured frame by frame:
//   - before the word, the head lifts a little the other way; then it scoops down and under, in a U, and comes
//     up on the far side,
//   - the hand is drawn in and low first, then swings out and up in a loop, about a sixth of a second after the head,
//   - between words everything floats slowly. It never stops dead and never goes back along the same line.
import type { Vec3 } from "@/lib/types";
import { arcThrough } from "./arcs";
import type { MouthId } from "./faces";
import type { Ball } from "./types";

export interface Syllable {
  t: number;
  secs: number;
  /** How far the mouth opens, 0…1. */
  open: number;
  mouth: MouthId;
  /** Starts with lips pressed together. */
  press: boolean;
  phrase: number;
}
export interface SpeechPlan {
  syllables: Syllable[];
  /** The moment of each phrase's strong word. */
  accents: { t: number; word: string }[];
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const shape = (s: string, loud: boolean): Pick<Syllable, "mouth" | "open"> => {
  if (/[ou]|w/.test(s)) return { mouth: "oh", open: 0.7 };
  if (/a|ai|ay/.test(s)) return loud ? { mouth: "scream", open: 1 } : { mouth: "laugh", open: 1 };
  if (/[eiy]/.test(s)) return { mouth: "grin", open: 0.45 };
  return { mouth: "flat", open: 0.2 };
};

/** Words to syllables with times that fill `secs`, and one strong word per phrase. */
export function speechPlan(line: string, secs: number, energy: number): SpeechPlan {
  const phrases = line
    .replace(/[“”"]/g, "")
    .split(/(?<=[.,;:!?…—])\s+/)
    .flatMap((p) => {
      const w = p.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
      const parts: string[][] = [];
      // A long phrase takes more than one breath.
      const n = Math.max(1, Math.round(w.length / 7));
      for (let i = 0; i < n; i++) parts.push(w.slice(Math.round((i * w.length) / n), Math.round(((i + 1) * w.length) / n)));
      return parts;
    })
    .filter((p) => p.length);
  const raw: (Syllable & { word: string })[] = [];
  const strong: string[] = [];
  let t = 0;
  phrases.forEach((words, phrase) => {
    const bare = words.map((w) => w.replace(/[^\p{L}\p{N}']/gu, ""));
    const loudest = bare.findIndex((w) => w.length > 1 && w === w.toUpperCase() && /\p{Lu}/u.test(w));
    const late = bare.map((w, i) => ({ i, k: (/['’]|^(?:the|and|that|this|with|your|you|from|have)$/i.test(w) ? 0 : w.length) + (i / bare.length) * 3 })).sort((a, b) => b.k - a.k)[0].i;
    const hit = loudest >= 0 ? loudest : late;
    strong.push(`${phrase}:${hit}`);
    bare.forEach((w, i) => {
      const parts = w.toLowerCase().match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$)?/g) ?? [w.toLowerCase()];
      for (const s of parts) {
        const long = i === hit ? 1.35 : 0.85 + Math.min(0.4, s.length * 0.06);
        raw.push({ t, secs: long, press: /^[mbpfv]/.test(s), phrase, word: `${phrase}:${i}`, ...shape(s, energy > 0.75 && i === hit) });
        t += long;
      }
    });
    t += /[.!?…]$/.test(words.at(-1)!) ? 1.6 : 0.8;
  });
  const k = secs / Math.max(1, t);
  const syllables = raw.map((s) => ({ t: s.t * k, secs: s.secs * k, open: s.open, mouth: s.mouth, press: s.press, phrase: s.phrase }));
  const accents = strong.map((id, i) => ({ t: (raw.find((s) => s.word === id)?.t ?? 0) * k, word: phrases[i][Number(id.split(":")[1])] }));
  // Two strong words need room between them, or neither reads.
  return { syllables, accents: accents.filter((a, i) => i === 0 || a.t - accents[i - 1].t > 0.45) };
}

/** What the mouth is doing at `t`. Closed between phrases. */
export function mouthAt(p: SpeechPlan, t: number): { mouth: MouthId; open: number; press: number } | null {
  const s = p.syllables.find((x) => t >= x.t && t < x.t + x.secs);
  if (!s) return null;
  const u = (t - s.t) / s.secs;
  const lips = s.press ? 0.28 : 0.1;
  if (u < lips) return { mouth: "flat", open: 0, press: s.press ? 1 - u / lips : 0 };
  return { mouth: u > 0.88 && s.open < 0.6 ? "flat" : s.mouth, open: s.open * Math.sin(Math.PI * clamp((u - lips) / (1 - lips), 0, 1)), press: 0 };
}

export interface Gesture {
  /** Added to the body, in body heights and character axes. */
  balls: Partial<Record<Ball, (t: number) => Vec3>>;
  look: (t: number) => Vec3;
}

/** The body playing the line. `hands` is off when the hands are busy with something else. */
export function speechGesture(p: SpeechPlan, secs: number, energy: number, hands: boolean): Gesture {
  const k = 0.3 + 0.75 * energy;
  const keys: Record<"head" | "chest" | "handL" | "handR", { t: number; p: Vec3 }[]> = { head: [], chest: [], handL: [], handR: [] };
  const looks: { t: number; p: Vec3 }[] = [];
  const add = (b: keyof typeof keys, t: number, x: number, y: number, z: number) => keys[b].push({ t: clamp(t, 0, secs), p: [x * k, y * k, z * k] });
  for (const b of ["head", "chest", "handL", "handR"] as const) add(b, 0, 0, 0, 0);
  looks.push({ t: 0, p: [0, 0, 0] });
  p.accents.forEach((a, i) => {
    // It leans one way on one thought and the other way on the next.
    const s = i % 2 ? 1 : -1;
    const next = p.accents[i + 1]?.t ?? secs - 0.1;
    const wide = 1 - 0.18 * (i % 3);
    const was = i ? -s * 0.11 : 0;
    add("head", a.t - 0.3, was - s * 0.02, 0.03, -0.02);
    add("head", a.t - 0.03, (was + s * 0.11 * wide) / 2, -0.05 * wide, 0.05);
    add("head", a.t + 0.17, s * 0.11 * wide, 0.012, 0.035);
    add("head", next - 0.42, s * 0.095 * wide, 0.022, 0.02);
    // The chest goes a moment before the head, and less far.
    add("chest", a.t - 0.36, was * 0.4, 0.012, -0.012);
    add("chest", a.t - 0.09, (was + s * 0.05) / 2, -0.022, 0.02);
    add("chest", a.t + 0.11, s * 0.05 * wide, 0.004, 0.015);
    add("chest", next - 0.48, s * 0.042 * wide, 0.008, 0.008);
    looks.push({ t: a.t - 0.28, p: [-s * 5 * k, -4 * k, 0] }, { t: a.t, p: [s * 9 * k, 7 * k, 0] }, { t: next - 0.4, p: [s * 6 * k, 0, 0] });
    if (!hands || energy < 0.12) return;
    const hand = s < 0 ? "handR" : "handL";
    const o = s < 0 ? -1 : 1;
    const h = a.t + 0.16;
    const back = Math.min(h + 1.4, next + 0.05);
    add(hand, h - 0.62, 0, 0, 0);
    add(hand, h - 0.34, -o * 0.24, 0.05, 0.12);
    add(hand, h - 0.18, -o * 0.1, -0.035, 0.16);
    add(hand, h - 0.05, o * 0.12, 0.08, 0.17);
    add(hand, h + 0.08, o * 0.15, 0.25 * wide, 0.14);
    add(hand, h + 0.24, o * 0.08, 0.27 * wide, 0.12);
    if (back - h > 0.6) add(hand, back - 0.3, o * 0.045, 0.24 * wide, 0.12);
    add(hand, back - 0.12, o * 0.0, 0.1, 0.12);
    add(hand, back + 0.08, o * 0.01, -0.02, 0.04);
    add(hand, back + 0.3, 0, 0, 0);
  });
  for (const b of ["head", "chest", "handL", "handR"] as const) add(b, secs, 0, 0, 0);
  looks.push({ t: secs, p: [0, 0, 0] });
  const line = (list: { t: number; p: Vec3 }[]) => {
    const kept: typeof list = [];
    // Phrases that come quickly run into each other: the later one wins.
    for (const x of list) {
      while (kept.length > 1 && kept.at(-1)!.t > x.t - 0.05) kept.pop();
      if (!kept.length || x.t > kept.at(-1)!.t) kept.push(x);
    }
    return arcThrough(kept.map((x) => x.t), kept.map((x) => x.p));
  };
  return { balls: { head: line(keys.head), chest: line(keys.chest), ...(hands ? { handL: line(keys.handL), handR: line(keys.handR) } : {}) }, look: line(looks) };
}
