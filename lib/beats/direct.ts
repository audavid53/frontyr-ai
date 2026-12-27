// The director's assistant that needs no AI: reads beats out of plain words, and suggests any one layer of a
// beat (pose, timing, path, spacing, weight, secondary, intent) without touching the others.
import { clamp } from "@/lib/utils";
import type { Project, Vec3 } from "@/lib/types";
import { actSit } from "./acting";
import { compile, TEMPO } from "./engine";
import { rephase } from "./pose-tools";
import { makeBeat, makeElement, makeShot, ELEMENT_COLORS } from "./make";
import { MOVES, moveOf } from "./moves";
import { END_POSES, isPose } from "./poses";
import { LAYERS, type AnimDoc, type AnimElement, type ArcKey, type Ball, type Beat, type FreeMotion, type Aim, type Intent, type Layer, type Spacing } from "./types";

const SPEED = { walk: 1.4, run: 5, sneak: 0.6 } as const;
const round = (v: number) => Math.round(v * 100) / 100;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** Seconds that fit the distance, the height, the size of the body and the feeling. */
export function timing(b: Beat, el: AnimElement | undefined, stretch = 1): Pick<Beat, "dur" | "antic" | "settle"> {
  const m = moveOf(b.move);
  const tempo = TEMPO[b.intent] ** b.feeling;
  const mass = 0.8 + 0.4 * b.weight;
  const flat = Math.hypot(b.path.to[0], b.path.to[2]);
  let action = (m.dur - m.antic - m.settle) * tempo * mass;
  if (m.gait && flat > 0.15) action = (flat / SPEED[m.gait]) * tempo;
  // Gravity does not care how anyone feels.
  if (m.airborne) action = clamp(2 * Math.sqrt((2 * Math.max(0.1, b.path.height)) / 9.8), 0.28, 3);
  if (m.id === "slide" || m.id === "fall") action = Math.max(0.25, Math.sqrt((2 * Math.max(0.3, Math.abs(b.path.to[1]))) / 9.8));
  if (m.id === "prop-bounce") action = Math.sqrt((2 * Math.max(0.05, b.path.height)) / 9.8) * 5.4;
  action *= m.airborne ? 1 : stretch;
  const size = Math.sqrt((el?.kind === "character" ? el.height : 1.7) / 1.7);
  const antic = m.antic * (0.6 + 0.8 * b.weight) * tempo * stretch * size;
  const settle = m.settle * (0.7 + 0.6 * b.weight) * tempo * stretch * size;
  return { dur: round(antic + action + settle), antic: { ...b.antic, secs: round(antic) }, settle: { ...b.settle, secs: round(settle) } };
}

const FITTING: Partial<Record<Intent, Spacing[]>> = { panicked: ["ease-out", "constant"], angry: ["ease-in", "snap-hold"], sneaky: ["ease-in-out", "snap-hold"], tired: ["ease-in-out", "ease-out"], sad: ["ease-in-out", "ease-out"], playful: ["ease-in-out", "snap-hold"] };

/** The same drawn line with its turns pushed further out, or pulled in: every key moves away from the line between its neighbours. */
export function roundArcs(f: FreeMotion, k: number): FreeMotion {
  const balls: FreeMotion["balls"] = {};
  for (const [x, list] of Object.entries(f.balls) as [Ball, ArcKey[]][]) {
    const still = x.startsWith("foot") || x === "hips";
    balls[x] = list.map((key, i) => {
      const [a, c] = [list[i - 1], list[i + 1]];
      if (still || !a || !c) return key;
      const u = (key.t - a.t) / Math.max(1e-6, c.t - a.t);
      return { ...key, p: key.p.map((v, n) => {
        const mid = a.p[n] + (c.p[n] - a.p[n]) * u;
        return round3(mid + (v - mid) * k);
      }) as Vec3 };
    });
  }
  return { ...f, balls };
}

/** Seconds a line takes to say, with its pauses. */
export const sayFor = (line: string) => Math.max(0.6, line.split(/\s+/).filter(Boolean).length / 2.6 + (line.match(/[.!?…,;]/g)?.length ?? 0) * 0.18);

/** A new take on one layer. `take` counts the presses, so pressing again gives something else. */
export function suggest(beat: Beat, layer: Layer, el: AnimElement | undefined, take = 0): Beat {
  const b = structuredClone(beat);
  const m = moveOf(b.move);
  const pick = <T,>(list: readonly T[]) => list[take % list.length];
  if (layer === "timing" && b.poses) {
    // Whole beat quicker or slower, and another balance between getting ready and coming to rest.
    const [k, a, z] = pick([[0.8, 1, 1], [1.25, 1.3, 1], [1, 1.4, 0.8], [1, 0.7, 1.25]] as const);
    const dur = round(b.dur * k);
    Object.assign(b, { dur, antic: { ...b.antic, secs: b.antic.secs * k }, settle: { ...b.settle, secs: b.settle.secs * k } });
    for (const p of b.poses) p.hold *= k;
    rephase(b, round(b.antic.secs * a), round(b.settle.secs * z));
    return b;
  }
  if (layer === "timing") Object.assign(b, timing(b, el, pick([1, 0.78, 1.3])));
  if (layer === "path" && m.path !== "none") {
    const k = pick([1, 1.35, 0.7]);
    b.path = { ...b.path, shape: m.path, height: round((m.height || b.path.height) * k), bend: m.path === "straight" && take % 3 === 1 ? round(Math.hypot(b.path.to[0], b.path.to[2]) * 0.25) : 0 };
    if (b.path.bend) b.path.shape = "curve";
  }
  if (layer === "spacing" && b.poses) {
    b.poses = easeByRole(b, take);
    return b;
  }
  if (layer === "spacing") b.spacing = m.airborne ? "constant" : pick([...new Set([m.spacing, ...(FITTING[b.intent] ?? ["ease-in-out", "ease-out", "snap-hold"])])] as Spacing[]);
  if (layer === "weight") {
    const base = el?.kind === "prop" ? clamp((el.size[0] * el.size[1] * el.size[2]) ** (1 / 3) / 1.2, 0.05, 1) : el?.build === "stocky" ? 0.75 : el?.build === "slim" ? 0.3 : 0.5;
    b.weight = round(clamp(base + pick([0, 0.2, -0.2]), 0, 1));
    b.force = m.words.force;
  }
  if (layer === "secondary") {
    b.secondary.amount = pick([0.6, 0.9, 0.35]);
    const loose = [el?.hair && el.hair !== "none" ? "hair" : "", el?.cloth === "skirt" || el?.cloth === "cape" ? el.cloth : ""].filter(Boolean).join(" and ");
    b.secondary.text = `${b.driver === "chest" ? "Hands arrive after the chest" : "Chest, head and hands arrive after the hips"}${loose ? `; the ${loose} swings past the stop and settles` : ""}.`;
  }
  if (layer === "arcs") {
    if (b.free) b.free = roundArcs(b.free, pick([1.3, 0.75, 1.6]));
    else b.arc = pick([0.6, 1, 0.3]);
  }
  if (layer === "intent") b.intent = pick((["confident", "playful", "panicked", "tired", "angry", "sneaky", "sad"] as Intent[]).filter((i) => i !== beat.intent));
  if (layer === "pose" && b.poses) {
    // The same poses pushed further, or played down: every pose moves away from the one before it.
    const k = pick([1.18, 0.85, 1.35]);
    b.poses = b.poses.map((p) => ({ ...p, stretch: clamp((p.stretch ?? 0) * k * (k > 1 ? 1.2 : 1), -1, 1), shoulders: p.shoulders && { L: p.shoulders.L.map((v) => clamp(v * k * 1.2, -0.06, 0.09)) as [number, number], R: p.shoulders.R.map((v) => clamp(v * k * 1.2, -0.06, 0.09)) as [number, number] }, balls: pushPose(p.balls, p.contacts ?? [], k) }));
    return b;
  }
  if (layer === "pose") {
    b.edits = undefined;
    const fits = [m.end ?? "stand", ...(m.airborne || m.gait ? ["crouch", "hands-on-hips", "present"] : m.id === "sit" ? ["sit"] : ["hands-on-hips", "present", "stand"])].filter((x, i, a) => a.indexOf(x) === i);
    b.settle.pose = pick(fits);
  }
  return b;
}

/** Lean, tilt and reach made larger or smaller, around the hips. */
function pushPose(balls: Record<Ball, Vec3>, still: Ball[], k: number): Record<Ball, Vec3> {
  const out = { ...balls };
  const up = (from: Ball, to: Ball): Vec3 => {
    const d = balls[to].map((v, i) => v - balls[from][i]) as Vec3;
    const l = Math.hypot(...d) || 1;
    const e: Vec3 = [d[0] * k, d[1], d[2] * k];
    const m = Math.hypot(...e) || 1;
    return e.map((v) => (v / m) * l) as Vec3;
  };
  out.chest = balls.hips.map((v, i) => round3(v + up("hips", "chest")[i])) as Vec3;
  out.head = out.chest.map((v, i) => round3(v + up("chest", "head")[i])) as Vec3;
  for (const h of ["handL", "handR"] as const) if (!still.includes(h)) out[h] = out.chest.map((v, i) => round3(v + (balls[h][i] - balls.chest[i]) * (1 + (k - 1) * 0.5))) as Vec3;
  return out;
}

/** Easing for each pose from what the leading ball does there: falls and pushes speed up, arrivals slow down, a wind-up does both. */
export function easeByRole(b: Beat, take = 0): NonNullable<Beat["poses"]> {
  const poses = b.poses ?? [];
  const antic = b.antic.secs / b.dur;
  return poses.map((p, i) => {
    const before = poses[i - 1]?.balls;
    const next = poses[i + 1];
    const drop = before ? before[b.driver][1] - p.balls[b.driver][1] : 0;
    const lands = (p.contacts ?? []).some((x) => !poses[i - 1]?.contacts?.includes(x));
    const base: Spacing = p.t <= antic + 0.02 ? "ease-in-out" : (lands || drop > 0.05) && next && (next.stretch ?? 0) < (p.stretch ?? 0) + 0.01 ? "ease-in" : poses[i - 1]?.ease === "ease-in" ? "ease-out" : i === poses.length - 1 ? "ease-out" : "ease-in-out";
    const ease: Spacing = take % 3 === 1 && base === "ease-in-out" && p.t > antic ? "snap-hold" : take % 3 === 2 && base === "ease-out" ? "ease-in-out" : base;
    return { ...p, ease };
  });
}

/** Plain readings turned into acting where the app knows how: sitting takes the character's manner and the seat that is there. */
export function actOut(doc: AnimDoc, beats: Beat[]): Beat[] {
  const out: Beat[] = [];
  for (const b of beats) {
    const last = out.filter((x) => x.el === b.el).at(-1);
    // A performance is as long as it is: what follows on waits for it.
    const start = last?.poses && b.start < last.start + last.dur && moveOf(b.move).region === "body" ? last.start + last.dur : b.start;
    const placed = { ...b, start };
    out.push(b.move === "sit" ? actSit(compile({ ...doc, beats: [...doc.beats, ...out] }), placed) : placed);
  }
  return out;
}

/** Suggest every layer that is not locked. A layer that depends on others is worked out after them. */
export function suggestAll(beat: Beat, el: AnimElement | undefined, take = 0): Beat {
  const order: Layer[] = ["weight", "path", "spacing", "secondary", "pose", "timing"];
  return order.filter((l) => !beat.locks?.includes(l)).reduce((b, l) => suggest(b, l, el, take), beat);
}

/** Put a rewritten beat in place of the old one, keeping whatever is locked. */
export function keepLocked(old: Beat, next: Beat): Beat {
  const out = { ...next, id: old.id, el: old.el, locks: old.locks };
  for (const l of old.locks ?? []) {
    if (l === "pose") Object.assign(out, { move: old.move, poses: old.poses, drawnFor: old.drawnFor, physics: old.physics, keys: old.keys, edits: old.edits, free: old.free, settle: { ...out.settle, pose: old.settle.pose } });
    if (l === "timing") Object.assign(out, { start: old.start, dur: old.dur, antic: { ...out.antic, secs: old.antic.secs }, settle: { ...out.settle, secs: old.settle.secs } });
    if (l === "path") Object.assign(out, { path: old.path, turn: old.turn });
    if (l === "arcs") Object.assign(out, old.free ? { ...(old.poses ? {} : { free: old.free }), arc: old.arc } : { arc: old.arc });
    if (l === "spacing") {
      out.spacing = old.spacing;
      if (old.poses && out.poses?.length === old.poses.length) out.poses = out.poses.map((p, i) => ({ ...p, ease: old.poses![i].ease }));
    }
    if (l === "weight") Object.assign(out, { weight: old.weight, driver: old.driver, force: old.force });
    if (l === "secondary") out.secondary = old.secondary;
    if (l === "intent") Object.assign(out, { intent: old.intent, feeling: old.feeling });
  }
  return out;
}
export const isLayer = (x: string): x is Layer => (LAYERS as readonly string[]).includes(x);

/* ───────────── words to beats ───────────── */

const INTENT_WORDS: [Intent, RegExp][] = [
  ["panicked", /panic|terrif|scared|frantic|desperate|afraid|startl/],
  ["confident", /confiden|proud|cool|swagger|bold|heroic/],
  ["playful", /playful|happ|cheerful|joy|giddy|bounc(?:y|ily)|excited/],
  ["tired", /tired|exhaust|weary|slow(?:ly)?|sleepy/],
  ["sad", /\bsad|deject|gloom|mourn|defeated/],
  ["angry", /angr|furious|rage|storms|stomp/],
  ["sneaky", /sneak|quiet(?:ly)?|creep|careful|stealth/],
];
const forms = (v: string) => {
  const [first, ...rest] = v.split(" ");
  const tail = rest.length ? `\\s+${rest.join("\\s+")}` : "";
  const e = first.endsWith("e") ? first.slice(0, -1) : first;
  return `\\b(?:${first}(?:s|es)?|${e}(?:ing|ed)|${first}${first.at(-1)}(?:ing|ed))\\b${tail}`;
};
const VERBS = MOVES.flatMap((m) => m.verbs.map((v) => ({ m, re: new RegExp(forms(v), "i"), len: v.length }))).sort((a, b) => b.len - a.len);

function readVerb(text: string, prop: boolean) {
  let best: { id: string; at: number } | null = null;
  for (const { m, re } of VERBS) {
    if ((m.region === "prop") !== prop) continue;
    const at = text.search(re);
    if (at >= 0 && (!best || at < best.at)) best = { id: m.id, at };
  }
  return best?.id;
}
const number = (text: string, re: RegExp) => {
  const m = text.match(re);
  return m ? Number(m[1]) : undefined;
};

const AIM_WORDS: [Aim, RegExp][] = [
  ["confide", /whisper|confid|secret|lean(?:s|ing)? in/],
  ["admit", /admit|confess|apologi|sorry|ashamed/],
  ["refuse", /refus|declin|den(?:y|ies)|won't|reject/],
  ["tease", /teas|joke|flirt|mock|sly/],
  ["persuade", /persuad|convinc|plead|beg|sell|insist/],
  ["explain", /explain|describ|teach|show/],
];
const aimOf = (c: string) => AIM_WORDS.find(([, re]) => re.test(c))?.[0];

/**
 * Read beats out of plain words. Clauses follow each other; "while", "as" and "meanwhile" overlap the one
 * before. A name of an element moves that element; otherwise the last one carries on.
 */
export function readBeats(text: string, doc: Pick<AnimDoc, "elements">, el: string, start: number): Beat[] {
  // What someone says is kept whole, however many full stops it has.
  const lines: string[] = [];
  const clauses = text
    .replace(/[“"]([^”"]+)[”"]/g, (_, q: string) => ` §${lines.push(q.trim()) - 1}§ `)
    .replace(/\s+/g, " ")
    .split(/(?:(?:\.(?!\d)|[;!?\n])\s*|,?\s+(?:and\s+)?then\s+|,\s+(?:and\s+)?|\s+and\s+(?=\w+(?:s|es)\b)|\s+(?=(?:while|meanwhile|as)\s))/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const out: Beat[] = [];
  const free = new Map<string, number>();
  let who = el;
  let last: Beat | undefined;
  /** "3 seconds" stretches the whole beat, its phases included. */
  const fit = (b: Beat, clause: string) => {
    const secs = number(clause, /([\d.]+)\s*(?:s|secs?|seconds?)\b/);
    if (!secs) return;
    const k = clamp(secs, 0.1, 60) / b.dur;
    Object.assign(b, { dur: round(b.dur * k), antic: { ...b.antic, secs: round(b.antic.secs * k) }, settle: { ...b.settle, secs: round(b.settle.secs * k) } });
    if (moveOf(b.move).region !== "arms" && moveOf(b.move).region !== "head") free.set(b.el, b.start + b.dur);
  };
  for (const clause of clauses) {
    const said = lines[Number(clause.match(/§(\d+)§/)?.[1] ?? -1)];
    const raw = clause.replace(/\s*§\d+§\s*/g, " ").trim();
    const c = raw.toLowerCase();
    // The first name in the clause is the one who acts.
    const named = doc.elements.map((e) => ({ e, at: c.indexOf(e.name.toLowerCase()) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.e;
    if (named) who = named.id;
    const actor = doc.elements.find((e) => e.id === who);
    const verb = readVerb(c, actor?.kind === "prop");
    const both = verb === "kneel" && /\bknees\b/.test(c) ? "kneel-both" : verb;
    const id = said && actor?.kind === "character" && (!verb || moveOf(verb).region === "voice") ? "talk" : both;
    const lands = c.match(/\b(?:lands?|ends?|finish(?:es)?|settles?)\b.*?\b(crouch|stand|sit|kneel|cheer|droop|lie|pose|proud)/)?.[1];
    if (!id && !lands && !said && last && !named) {
      // "Sits, exhausted": it says how the beat before is done.
      last.text += `, ${raw}`;
      last.intent = INTENT_WORDS.find(([, re]) => re.test(c))?.[0] ?? last.intent;
    }
    if (!id || (lands && last?.el === who && /^(?:and\s+)?(?:lands?|ends?|finish|settles?)/.test(c))) {
      // "…lands in a crouch" finishes the beat before.
      if (last && lands) {
        last.settle = { ...last.settle, text: `${raw}.`, pose: lands === "pose" || lands === "proud" ? "present" : lands };
        last.text += `, ${raw}`;
        fit(last, c);
      }
      continue;
    }
    const together = /^(?:while|meanwhile|as)\b/.test(c) && last;
    const at = together ? last!.start : Math.max(free.get(who) ?? start, last && last.el !== who ? last.start + last.dur * 0.6 : start);
    let b = makeBeat(who, id, at, { text: raw });
    const m = moveOf(id);
    const words = said && !raw ? `Says “${said}”` : raw.replace(/^(?:while|meanwhile|as|and|then)\s+/i, "");
    b.label = words.length > 42 ? `${words.slice(0, 40)}…` : words[0].toUpperCase() + words.slice(1);
    b.action = `${words[0].toUpperCase()}${words.slice(1)}.`;
    b.intent = INTENT_WORDS.find(([, re]) => re.test(c))?.[0] ?? last?.intent ?? "neutral";
    if (/\b(?:heavy|heavily|giant|huge|thud)/.test(c)) b.weight = 0.85;
    else if (/\b(?:light(?:ly)?|tiny|nimbl)/.test(c)) b.weight = 0.2;
    else b = suggest(b, "weight", actor);
    const metres = number(c, /([\d.]+)\s*(?:m|metres?|meters?)\b/);
    const far = metres ?? (/\b(?:far|across|long way)\b/.test(c) ? 2 * Math.hypot(...m.to) : Math.hypot(...m.to));
    if (Math.hypot(...m.to) > 0) {
      const dir: Vec3 = /\bleft\b/.test(c) ? [-1, 0, 0] : /\b(?:back(?:wards?)?|away)\b/.test(c) ? [0, 0, -1] : /\b(?:forwards?|towards? (?:us|the camera))\b/.test(c) ? [0, 0, 1] : /\bright\b/.test(c) || m.to[1] || !last || last.el !== who || Math.hypot(last.path.to[0], last.path.to[2]) < 0.2 ? (m.to.map((v) => v / Math.hypot(...m.to)) as Vec3) : ([last.path.to[0], 0, last.path.to[2]].map((v) => v / Math.hypot(last!.path.to[0], last!.path.to[2])) as Vec3);
      b.path.to = dir.map((v) => round(v * far)) as Vec3;
    }
    if (m.airborne && /\b(?:high|huge|big)\b/.test(c)) b.path.height = round(b.path.height * 1.7);
    if (lands) b.settle.pose = lands === "pose" || lands === "proud" ? "present" : lands;
    if (m.id === "turn") b.turn = /\bleft\b/.test(c) ? -90 : /\bright\b/.test(c) ? 90 : (actor?.facing ?? 0) + 180;
    if (m.id === "jump" && Math.hypot(b.path.to[0], b.path.to[2]) > 0.3) b.turn = Math.round((Math.atan2(b.path.to[0], b.path.to[2]) * 180) / Math.PI);
    Object.assign(b, timing(b, actor));
    if (said || id === "talk") {
      const line = said ?? "";
      b.speech = { line, energy: /shout|yell|scream|roar/.test(c) ? 1 : /whisper|mutter|mumble|quiet/.test(c) ? 0.15 : 0.5, ...(aimOf(c) ? { aim: aimOf(c) } : {}) };
      if (id === "talk" && line) b.dur = round(sayFor(line) + b.antic.secs + b.settle.secs);
    }
    fit(b, c);
    if (!isPose(b.settle.pose)) b.settle.pose = undefined;
    out.push(b);
    if (m.region === "body" || m.region === "prop") free.set(who, b.start + b.dur);
    last = b;
  }
  return out;
}

/* ───────────── script and world to timeline ───────────── */

const SKINS = ["#e0a07a", "#a86b4a", "#f0c3a0", "#7c4a33", "#c98a63"];
/** A project character as an element on the stage. */
export function elementFromCharacter(p: Pick<Project, "characters">, id: string, n: number): AnimElement | null {
  const c = p.characters.find((x) => x.id === id);
  if (!c) return null;
  const words = `${c.appearance} ${c.clothes ?? ""} ${c.description}`.toLowerCase();
  // Block-out people are colour-coded all over. Here a person gets skin, and the colour becomes the clothes.
  const machine = c.blockout?.kind === "robot" || /robot|android|creature|monster|alien/.test(words);
  const code = c.blockout?.color ?? ELEMENT_COLORS[n % ELEMENT_COLORS.length];
  return makeElement({
    kind: "character",
    name: c.name,
    refId: c.id,
    height: clamp(c.blockout?.height ?? 1.7, 0.2, 6),
    build: c.blockout?.build ?? "average",
    color: machine ? code : SKINS[n % SKINS.length],
    accent: machine ? (c.blockout?.accent ?? c.color) : code,
    hair: /\bbald|robot|helmet/.test(words) || machine ? "none" : /long hair|ponytail|braid/.test(words) ? "long" : "tuft",
    cloth: /\bcape|cloak/.test(words) ? "cape" : /skirt|dress|robe|gown/.test(words) ? "skirt" : machine ? "none" : "outfit",
    pos: [round((n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.2), 0, n > 2 ? -1 : 0],
  });
}

/** Lay the whole script out: the cast on stage, a shot per scene, and beats read from every action line. */
export function layOutScript(p: Project, doc: AnimDoc): { doc: AnimDoc; beats: number; unread: number } {
  const next: AnimDoc = { ...doc, elements: [...doc.elements], beats: [...doc.beats], shots: [...doc.shots] };
  const idOf = new Map<string, string>();
  for (const c of p.characters) {
    const have = next.elements.find((e) => e.refId === c.id);
    const e = have ?? elementFromCharacter(p, c.id, next.elements.filter((x) => x.kind === "character").length);
    if (!e) continue;
    if (!have) next.elements.push(e);
    idOf.set(c.id, e.id);
  }
  let t = Math.max(0, ...next.beats.map((b) => b.start + b.dur), ...next.shots.map((s) => s.start + s.dur));
  const firstChar = next.elements.find((e) => e.kind === "character")?.id;
  let beats = 0;
  let unread = 0;
  if (!firstChar) return { doc: next, beats, unread };
  let who = firstChar;
  for (const beat of p.script)
    for (const scene of beat.scenes) {
      const from = t;
      const on = new Set<string>();
      for (const x of scene.blocks) {
        if (x.kind === "action") {
          const got = readBeats(x.text, next, who, t);
          if (!got.length) {
            unread++;
            t += Math.max(0.8, Math.min(6, x.end - x.start || 2));
            continue;
          }
          got.forEach((b) => on.add(b.el));
          who = next.elements.find((e) => e.id === got.at(-1)!.el)?.kind === "character" ? got.at(-1)!.el : who;
          next.beats.push(...got);
          beats += got.length;
          t = Math.max(...got.map((b) => b.start + b.dur)) + 0.3;
        } else if (x.kind === "dialogue") {
          const id = idOf.get(x.characterIds[0]) ?? who;
          const dur = round(clamp(x.end - x.start || x.text.split(/\s+/).length / 2.5, 0.8, 20));
          next.beats.push(makeBeat(id, "talk", t, { speech: { line: x.text.slice(0, 600), energy: /shout|yell|loud|angr|excited/i.test(x.delivery ?? "") ? 0.9 : /whisper|quiet|soft|mutter/i.test(x.delivery ?? "") ? 0.2 : 0.5 }, label: `Says “${x.text.slice(0, 28)}${x.text.length > 28 ? "…" : ""}”`, text: `${x.delivery ? `${x.delivery}: ` : ""}“${x.text}”`, action: `Speaks: “${x.text}”`, dur, settle: { secs: Math.min(0.5, dur / 3), text: "Holds the thought." }, feeling: 0.4 }));
          on.add(id);
          beats++;
          t += dur + 0.2;
        }
      }
      if (t > from) next.shots.push(makeShot(next, from, round(t - from), [...on].slice(0, 2), { name: beat.title || `Shot ${next.shots.length + 1}`, size: "wide", rule: on.size > 1 ? "two-shot" : "thirds", follow: on.size > 1 ? 0 : 0.8 }));
    }
  return { doc: next, beats, unread };
}

export const POSE_NAMES = END_POSES.map((p) => p.id);
