// Contacts: what touches what, and when. A ball is only believable when hand, floor and rim each have it at a moment that
// gravity allows, and two bodies are only believable when they do not share the same space. The AI is told these rules, its
// answer is held to them, and the built-in reader follows them too.
import type { Vec3 } from "@/lib/types";
import { clamp } from "@/lib/utils";
import { spotsOf, type Piece } from "@/lib/world/kit";
import { carried, bodyAt, centreAt, compile, type Compiled } from "./engine";
import { makeBeat } from "./make";
import type { AnimDoc, AnimElement, Ball, Beat, Touch } from "./types";

export const CONTACT_RULES = `CONTACTS (objects)
- An object that people handle is an element with beats of its own. Give it ONE beat that spans the whole passage, move "prop-move", with "touches": every contact in time order, "t" in seconds from the start of that beat. Between two contacts it flies by gravity on its own, so never describe the flight.
- "on" is an element id (with "ball" for a person's body part), "floor", or "point" with "point" in world metres, such as the rim of a hoop.
- A dribble is hand, floor, hand, floor. From the hand to the floor .16 to .24 s, back up .22 to .3 s. The hand contact has "under" true (the ball is below the palm) and no hold. Start the hand contacts with the dribbler's steps. The hand pumps by itself: do not draw it.
- Carried or gathered: "hold" is how many seconds it stays there, riding along. A last touch with a hold stays in that hand.
- A throw or a pass: the last hold of the thrower ends at the release, then one touch on the receiver, .3 to .5 s per 4 m later. A shot: hand, then the rim point about .7 to 1 s later, then floor.
- A dunk: the hand holds the ball until it is over the rim, then a touch on the rim point within .08 s, then the floor .5 to .8 s later. The jump must take that hand to the rim.
- A racket or a bat is attached to its hand. What it hits touches that hand with "past" .55, the metres to its head.
- A thing that lands on somebody touches their "head" or "chest" with a hold.
CONTACTS (people)
- Two bodies never occupy the same place. Keep hips at least .7 m apart, .45 m when they push or hold each other. Someone who goes past another curves around them by about .9 m.
- A defender stays between the attacker and the target, 1 to 1.3 m away, low, arms out, facing the attacker, and slides with them. Their beats have the attacker's timing, about .15 s late.
- Whoever sits is on a real seat, whoever leans has a real wall. Use the places listed under THE SET.
- Feet that carry weight stay where they are until they step.`;

const num = (v: number, a: number, b: number, d = a) => (Number.isFinite(v) ? clamp(v, a, b) : d);
export interface TouchIn { t: number; on: string; ball: Ball | null; point: { x: number; y: number; z: number } | null; hold: number; under: boolean; past: number }

/** The contacts of an object as they can be: in order, apart in time, inside the beat and on things that exist. */
export function mapTouches(list: TouchIn[], kinds: Map<string, "character" | "prop">, self: string): { touches: Touch[]; secs: number } | undefined {
  const out: Touch[] = [];
  let free = 0;
  for (const a of [...list].filter((x) => Number.isFinite(x.t)).sort((x, y) => x.t - y.t).slice(0, 80)) {
    const at: Touch["at"] | undefined = a.on === "floor" ? "floor" : a.on === "point" ? (a.point ? { p: [num(a.point.x, -60, 60, 0), num(a.point.y, 0, 30, 0), num(a.point.z, -60, 60, 0)] } : undefined) : kinds.has(a.on) && a.on !== self ? { el: a.on, ...(a.ball && kinds.get(a.on) === "character" ? { ball: a.ball } : {}) } : undefined;
    if (!at) continue;
    // Nothing gets from one place to the next in no time. The first contact is where it starts.
    const t = Math.round(Math.max(num(a.t, 0, 60, 0), out.length ? free + 0.08 : 0) * 1000) / 1000;
    const hold = num(a.hold, 0, 60, 0);
    out.push({ t, at, ...(hold > 0.02 ? { hold } : {}), ...(a.under && at !== "floor" ? { under: true } : {}), ...(a.past > 0.05 && at !== "floor" ? { past: num(a.past, 0, 2, 0) } : {}) });
    free = t + (hold > 0.02 ? hold : 0);
  }
  return out.length ? { touches: out, secs: free } : undefined;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** Contacts of a steady dribble between two moments, ending with the ball in the hand. */
export function dribble(el: string, from: number, to: number, hand: "handL" | "handR" = "handR", every = 0.5): Touch[] {
  const n = Math.max(1, Math.round((to - from) / every));
  const step = (to - from) / n;
  const mine = (t: number): Touch => ({ t: r3(t), at: { el, ball: hand }, under: true });
  return [...Array.from({ length: n }, (_, i): Touch[] => [mine(from + i * step), { t: r3(from + (i + 0.44) * step), at: "floor" }]).flat(), mine(to)];
}
/** From the hand to somewhere else: the hand keeps it until `t`, and it arrives `secs` later. */
export const send = (el: string, from: number, t: number, to: Touch["at"], secs: number, hand: Ball = "handR"): Touch[] => [{ t: r3(from), at: { el, ball: hand }, hold: r3(Math.max(0.02, t - from)) }, { t: r3(t + secs), at: to }];

/** One beat that carries an object through its contacts. */
export const contactBeat = (prop: string, start: number, touches: Touch[], over: Partial<Beat> = {}): Beat => {
  const end = Math.max(...touches.map((x) => x.t + (x.hold ?? 0)));
  return makeBeat(prop, "prop-move", start, { label: "In play", action: "Goes from contact to contact.", dur: r3(Math.max(0.2, end + 0.4)), antic: { secs: 0, text: "" }, settle: { secs: 0.4, text: "Comes to rest." }, path: { shape: "none", to: [0, 0, 0], height: 0, bend: 0 }, touches, ...over });
};

/* ───────────── keeping bodies apart ───────────── */

export interface Clash { a: string; b: string; t: number; gap: number }
const ROOM = 0.52;
/** Moments where two people stand in each other. Each pair is named once per stretch. */
export function clashes(c: Compiled, from: number, to: number): Clash[] {
  const people = c.doc.elements.filter((e) => e.kind === "character");
  const out: Clash[] = [];
  for (let i = 0; i < people.length; i++)
    for (let j = i + 1; j < people.length; j++) {
      const need = ROOM * ((people[i].height + people[j].height) / 3.4);
      let worst: Clash | null = null;
      for (let t = from; t <= to + 1e-6; t += 1 / 12) {
        const [p, q] = [bodyAt(c, people[i].id, t)?.balls.hips.p, bodyAt(c, people[j].id, t)?.balls.hips.p];
        if (!p || !q || Math.abs(p[1] - q[1]) > 0.8) continue;
        const gap = Math.hypot(p[0] - q[0], p[2] - q[2]);
        if (gap < need && (!worst || gap < worst.gap)) worst = { a: people[i].id, b: people[j].id, t, gap };
      }
      if (worst) out.push(worst);
    }
  return out;
}
/** Whoever travels goes round whoever is in the way, on the side that needs the smaller detour. */
export function keepApart(doc: AnimDoc, beats: Beat[]): Beat[] {
  let now = beats;
  const all = () => compile({ ...doc, beats: [...doc.beats, ...now] });
  if (!now.length) return now;
  const [from, to] = [Math.min(...now.map((b) => b.start)), Math.max(...now.map((b) => b.start + b.dur))];
  for (let turn = 0; turn < 4; turn++) {
    const hit = clashes(all(), from, to)[0];
    if (!hit) break;
    const mover = now.filter((b) => (b.el === hit.a || b.el === hit.b) && (!b.rig || carried(b)) && !b.poses && !b.free && Math.hypot(b.path.to[0], b.path.to[2]) > 0.8 && hit.t >= b.start - 0.1 && hit.t <= b.start + b.dur + 0.1)[0];
    if (!mover) break;
    const tries = [0.8, -0.8, 1.2, -1.2, 1.7, -1.7].map((bend) => ({ ...mover, path: { ...mover.path, shape: "curve" as const, bend } }));
    const before = now;
    const best = tries.find((x) => {
      now = before.map((b) => (b.id === x.id ? x : b));
      return !clashes(all(), Math.max(from, x.start), Math.min(to, x.start + x.dur)).some((k) => k.a === x.el || k.b === x.el);
    });
    now = best ? before.map((b) => (b.id === best.id ? best : b)) : before;
    if (!best) break;
  }
  return now;
}

/* ───────────── the built-in reader ───────────── */

const BALL = /\b(?:ball|basketball|football|volleyball|tennis ball)\b/i;
/** What the words say a ball does while people act: dribbled with their steps, thrown to somebody, shot or dunked. */
export function playBall(doc: AnimDoc, beats: Beat[], pieces: Piece[] = []): Beat[] {
  const ball = doc.elements.find((e) => e.kind === "prop" && e.shape === "sphere" && (BALL.test(e.name) || BALL.test(beats.map((b) => b.text).join(" "))));
  if (!ball || beats.some((b) => b.el === ball.id || b.rig?.touch)) return beats;
  const rim = pieces.flatMap(spotsOf).find((s) => s.how === "aim" && s.name.includes("rim"));
  // Whoever goes for the rim goes to the rim: the run ends in front of it and the jump ends under it.
  if (rim) {
    let now = beats;
    for (const b of [...beats].sort((x, y) => x.start - y.start)) {
      const goes = /dunk|slam/i.test(b.text) ? "dunk" : b.move === "run" && beats.some((x) => x.el === b.el && x.start > b.start && /dunk|slam/i.test(x.text)) ? "run" : null;
      if (!goes || b.rig?.touch) continue;
      const at = bodyAt(compile({ ...doc, beats: [...doc.beats, ...now] }), b.el, b.start)?.root;
      if (!at) continue;
      const d = [rim.at[0] - at[0], rim.at[2] - at[2]];
      const far = Math.hypot(...d);
      const go = Math.max(0.4, far - (goes === "run" ? 2.2 : 0.42));
      const base = goes === "dunk" && b.move !== "dunk" ? { ...makeBeat(b.el, "dunk", b.start), id: b.id, text: b.text, label: b.label, from: b.from, held: b.held } : b;
      const next = { ...base, path: { ...base.path, shape: goes === "dunk" ? ("arc" as const) : ("straight" as const), to: [(d[0] / far) * go, 0, (d[1] / far) * go] as Vec3, ...(goes === "dunk" ? { height: Math.max(0.5, rim.at[1] - 1.28 * (doc.elements.find((e) => e.id === b.el)?.height ?? 1.7) + 0.05) } : {}) }, turn: Math.round((Math.atan2(d[0], d[1]) * 180) / Math.PI), ...(goes === "run" ? { dur: r3(Math.max(0.9, go / 4.2 + b.antic.secs + b.settle.secs)), settle: { ...b.settle, secs: 0.1 } } : {}) };
      now = now.map((x) => (x.id === b.id ? next : x));
    }
    beats = now;
  }
  const touches: Touch[] = [];
  const mine = beats.filter((b) => doc.elements.find((e) => e.id === b.el)?.kind === "character").sort((a, b) => a.start - b.start);
  const first = mine.find((b) => /dribbl|bounc|dunk|slam|shoot|throw|pass|toss|drops? (?:the|a|his|her|their) \w*\s?ball|with (?:the|a|his|her|their) \w*\s?ball/i.test(b.text));
  if (!first) return beats;
  const t0 = first.start;
  let owner = first.el;
  let free = 0;
  for (const b of mine) {
    const w = b.text.toLowerCase();
    const [s, e] = [Math.max(free, b.start - t0), b.start + b.dur - t0];
    if (e - s < 0.2) continue;
    // Waiting with the ball is never standing still with it.
    if (b.el === owner && touches.length && s - free > 0.6 && touches.at(-1)!.at !== "floor") touches.push(...dribble(b.el, free + 0.1, s - 0.08));
    if (b.el === owner && rim && /dunk|slam/.test(w)) {
      const ph = b.antic.secs + (b.dur - b.antic.secs - b.settle.secs) * 0.56;
      const at = Math.max(s + 0.1, b.start - t0 + ph);
      touches.push({ t: r3(s), at: { el: b.el, ball: "handR" }, hold: r3(at - s) }, { t: r3(at + 0.08), at: { p: rim.at } }, { t: r3(at + 0.85), at: "floor" });
      free = at + 0.85;
    } else if (b.el === owner && rim && /shoot|shot/.test(w)) {
      touches.push(...send(b.el, s, s + (e - s) * 0.5, { p: rim.at }, 0.85), { t: r3(s + (e - s) * 0.5 + 1.6), at: "floor" });
      free = s + (e - s) * 0.5 + 1.6;
    } else if (b.el === owner && /\bdrops?\b/.test(w)) {
      const at = s + (e - s) * 0.3;
      touches.push({ t: r3(s), at: { el: b.el, ball: "handR" }, hold: r3(at - s) }, { t: r3(at + 0.42), at: "floor" });
      free = e;
    } else if (b.el === owner && /throw|pass(?:es)? (?:it|the)|toss/.test(w)) {
      const to = doc.elements.find((x) => x.kind === "character" && x.id !== b.el && new RegExp(`\\bto ${x.name.replace(/[^\p{L}\p{N} ]/gu, ".")}\\b`, "iu").test(b.text));
      if (!to) continue;
      const at = s + (e - s) * 0.5;
      touches.push(...send(b.el, s, at, { el: to.id, ball: "handR" }, 0.5));
      touches.at(-1)!.hold = 0.4;
      owner = to.id;
      free = at + 0.9;
    } else if (b.el === owner && /dribbl|bounc|run|walk|drive|past|with the/.test(w)) {
      const run = dribble(b.el, s + 0.05, e, "handR", b.move === "run" ? 0.42 : 0.52);
      touches.push(...run);
      free = e + 0.08;
    }
  }
  if (!touches.length) return beats;
  const clean = touches.sort((a, b) => a.t - b.t).filter((x, i, l) => !i || x.t >= l[i - 1].t + (l[i - 1].hold ?? 0) + 0.05);
  return [...beats, contactBeat(ball.id, t0, clean, { label: `The ${ball.name.toLowerCase()} in play`, text: mine.map((b) => b.text).join(", ").slice(0, 300), from: first.from, held: first.held })];
}

/** A shuttlecock goes from racket to racket, up between two hits of one player, and where the words let it land. */
export function playShuttle(doc: AnimDoc, beats: Beat[]): Beat[] {
  const it = doc.elements.find((e) => e.kind === "prop" && /shuttlecock|birdie/i.test(e.name));
  const hits = beats.filter((b) => b.move === "swing").sort((a, b) => a.start - b.start);
  if (!it || !hits.length || beats.some((b) => b.el === it.id)) return beats;
  const t0 = hits[0].start;
  const at = (b: Beat) => b.start - t0 + b.antic.secs + (b.dur - b.antic.secs - b.settle.secs) * 0.5;
  const touches: Touch[] = [{ t: 0, at: { el: hits[0].el, ball: "handL" }, hold: r3(Math.max(0.05, at(hits[0]) - 0.25)) }];
  for (const b of hits) touches.push({ t: r3(at(b)), at: { el: b.el, ball: "handR" }, past: 0.5 });
  const last = hits.at(-1)!;
  if (/\b(?:on|onto) (?:her|his|their|the) head\b/i.test(last.text)) touches.push({ t: r3(at(last) + 1.5), at: { el: last.el, ball: "head" }, hold: 1 });
  else touches.push({ t: r3(at(last) + 1.1), at: "floor" });
  return [...beats, contactBeat(it.id, t0, touches.filter((x, i, l) => !i || x.t >= l[i - 1].t + (l[i - 1].hold ?? 0) + 0.05), { label: "The shuttlecock in play", text: last.text, from: hits[0].from, held: hits[0].held })];
}
/** Nobody lands below the ground: a landing by somebody who is already down goes along the floor. */
export function onFloor(doc: AnimDoc, beats: Beat[]): Beat[] {
  let now = beats;
  for (const b of beats.filter((x) => x.path.to[1] < -0.01 && !x.touches && doc.elements.find((e) => e.id === x.el)?.kind === "character")) {
    const y = bodyAt(compile({ ...doc, beats: [...doc.beats, ...now.filter((x) => x.id !== b.id)] }), b.el, b.start)?.root[1] ?? 0;
    if (y + b.path.to[1] < -0.01) now = now.map((x) => (x.id === b.id ? { ...x, path: { ...x.path, to: [x.path.to[0], r3(-Math.max(0, y)), x.path.to[2]] as Vec3 } } : x));
  }
  return now;
}

/* ───────────── the set, in words ───────────── */

export function setWords(pieces: Piece[]): string {
  const f = (v: Vec3) => v.map((x) => Math.round(x * 100) / 100).join(", ");
  return pieces.map((p) => `- ${p.kind} ${p.id} at ${p.at.join(", ")}${p.up ? `, ${p.up} m up` : ""}, facing ${Math.round(p.facing)}°${spotsOf(p).map((s) => `; ${s.how === "aim" ? "" : `${s.how} `}${s.name}: ${f(s.at)}`).join("")}`).join("\n");
}

/** Everyone at the middle of a moment, in world metres: for asking about a whole shot at once. */
export const placesAt = (c: Compiled, t: number): string => c.doc.elements.slice(0, 40).map((e: AnimElement) => {
  const s = e.kind === "character" ? bodyAt(c, e.id, t) : null;
  const p = s ? s.root : centreAt(c, e.id, t);
  return `- ${e.name} (${e.id}): ${p.map((v) => Math.round(v * 100) / 100).join(", ")}${s ? `, facing ${Math.round(s.yaw)}°` : `, size ${e.size.join(" × ")}`}${e.attach ? `, held by ${e.attach.to} ${e.attach.ball}` : ""}`;
}).join("\n");
