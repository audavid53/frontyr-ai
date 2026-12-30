// From script to animatic: puts one scene on its stage and its timeline. Who stands where comes from the words, every
// action becomes a beat with its travel and physics (shown as held drawings until its motion is generated), lines and
// sounds are tied to the action they belong to, and the camera rules frame and cut it.
import { castFor } from "@/lib/beats/cast";
import { physical } from "@/lib/beats/physical";
import { actOut, elementFromCharacter, readBeats, sayFor } from "@/lib/beats/direct";
import { compose } from "@/lib/beats/compose";
import { keepApart, onFloor, playBall, playShuttle } from "@/lib/beats/contacts";
import { bodyAt, centreAt, compile } from "@/lib/beats/engine";
import { makeBeat, makeElement } from "@/lib/beats/make";
import { RACKET } from "@/lib/beats/props";
import { moveOf } from "@/lib/beats/moves";
import { cueFromBeat, directShots, readShotNote, type Cue, type Pace as CameraPace } from "@/lib/beats/shot-plan";
import { docEnd, emptyDoc, onStage, type AnimDoc, type AnimElement, type AudioClip, type Beat, type Shot } from "@/lib/beats/types";
import { ASPECTS, type Project, type Vec3 } from "@/lib/types";
import { clamp, uid } from "@/lib/utils";
import { sizeOf, spotsOf, type Piece } from "@/lib/world/kit";
import { placeWithSet } from "@/lib/world/look";
import { soundWords } from "./apply";
import { layoutKey } from "./film";
import { foleyFor, groundOf, placeSound, soundClip, soundsOf } from "./sounds";
import { standAt } from "./staging";
import type { FilmScene, Pace, StoryBeat } from "./types";

const r = (n: number) => Math.round(n * 1000) / 1000;
/** How the pace set for a scene reads to the camera rules. Steady lets every beat decide for itself. */
export const CAMERA_PACE: Record<Pace, CameraPace | undefined> = { fast: "fast", steady: undefined, slow: "calm" };
/** Air between two beats. */
const GAP: Record<Pace, number> = { fast: 0, steady: 0.15, slow: 0.5 };
export const aspectOf = (p: Pick<Project, "aspect">) => {
  const a = ASPECTS.find((x) => x.id === p.aspect) ?? ASPECTS[1];
  return a.w / a.h;
};

/* ───────────── who stands where ───────────── */

const ENTERS = /\b(?:(?:walk|run|come|step|rush|burst|creep|stroll|march|barge|stumble)s? in(?:side)?\b|enters?\b|arrives?\b)/;
/** Metres from the lead to somebody, read from the words that name them. x is to the right of the picture, z towards us. */
function spotFor(words: string, n: number): { at: Vec3; facing: number } {
  const w = words.toLowerCase();
  const side = n % 2 ? 1 : -1;
  const back = -Math.floor((n - 1) / 2) * 0.9;
  // Whoever comes in is out of the picture until they do.
  if (ENTERS.test(w)) return /\bleft\b/.test(w) || (n % 2 === 0 && !/\bright\b/.test(w)) ? { at: [-7.5, 0, back - 0.3], facing: 85 } : { at: [7.5, 0, back - 0.3], facing: -85 };
  if (/\b(?:beside|next to|together|side by side|arm in arm|holding hands)\b/.test(w)) return { at: [side * 0.85, 0, back], facing: 25 * -side };
  if (/(?<!from )\b(?:behind|follows?|chas\w+|sneaks? up)\b/.test(w)) return { at: [-2.2 - n * 0.5, 0, back - 0.2], facing: 65 };
  if (/\b(?:far (?:away|off)|in the distance|across the (?:room|street|road|hall|field))\b/.test(w)) return { at: [5.5, 0, -1.5 + back], facing: -65 };
  if (/\b(?:above|on top of|up on)\b/.test(w)) return { at: [2.2, 0, -1.6], facing: -50 };
  return n % 2 ? { at: [1.9 + (n - 1) * 0.6, 0, back], facing: -65 } : { at: [-1.4 - (n - 2) * 0.6, 0, -0.9 + back], facing: 50 };
}

function castOf(p: Project, scene: FilmScene, old: AnimDoc): AnimElement[] {
  const ids: string[] = [];
  for (const b of scene.beats) for (const id of [...b.who, ...b.lines.map((l) => l.who)]) if (id && !ids.includes(id)) ids.push(id);
  for (const c of p.characters) if (!ids.includes(c.id) && scene.beats.some((b) => new RegExp(`\\b${c.name.replace(/[^\p{L}\p{N} ]/gu, ".")}\\b`, "iu").test(b.action))) ids.push(c.id);
  const out: AnimElement[] = [];
  for (const id of ids) {
    const c = p.characters.find((x) => x.id === id);
    if (!c) continue;
    // Whoever was already in this scene, or in another one, looks and weighs the same here.
    const known = old.elements.find((e) => e.refId === id) ?? p.film?.scenes.flatMap((s) => s.anim.elements).find((e) => e.refId === id);
    const base = known ? structuredClone(known) : elementFromCharacter(p, id, p.characters.indexOf(c));
    if (!base) continue;
    const n = out.length;
    const first = scene.beats.find((b) => b.who.includes(id) && b.who[0] !== id) ?? scene.beats.find((b) => b.who.includes(id));
    const spot = n ? spotFor(first?.action ?? "", n) : { at: [0, 0, 0] as Vec3, facing: 65 };
    out.push({ ...base, id: old.elements.find((e) => e.refId === id)?.id ?? uid("el"), name: c.name, attach: undefined, pose: undefined, enters: undefined, pos: spot.at, facing: spot.facing, ...c.body });
  }
  return out;
}

/* ───────────── what happens ───────────── */

/** What nobody moves for can still be on a face. */
const FEELS: [RegExp, Beat["intent"]][] = [[/laugh|smil|grin|giggl|chuckl|happy|delight/i, "playful"], [/\bcr(?:y|ies)\b|weep|sob|sad|tears/i, "sad"], [/angr|furious|scowl|glare|rage/i, "angry"], [/afraid|scared|gasp|panic|shock|terrif|fear/i, "panicked"], [/yawn|tired|exhaust|sigh/i, "tired"]];
const feels = (text: string): Partial<Beat> => {
  const intent = FEELS.find(([re]) => re.test(text))?.[1];
  return intent ? { intent, feeling: 0.8 } : {};
};
/** An action nobody could read as a move still has its time and its words. */
const waitFor = (el: string, b: StoryBeat, at: number): Beat => {
  const dur = r(clamp(b.action.split(/\s+/).length / 3.2, 1.4, 5));
  return makeBeat(el, "idle", at, { label: b.action.length > 42 ? `${b.action.slice(0, 40)}…` : b.action || "Holds", text: b.action, action: b.action, dur, settle: { secs: dur * 0.4, text: "Breathes." }, ...feels(b.action) });
};

/** The walk of somebody who comes in reaches the others, at the same stride. "From the left" is where it starts, not where it goes. */
function comeIn(b: Beat, right: boolean): Beat {
  const far = Math.hypot(b.path.to[0], b.path.to[2]) || 2.4;
  return { ...b, dur: r(b.dur * Math.max(1, 5.4 / far)), turn: undefined, path: { ...b.path, shape: "straight", to: [right ? 5.4 : -5.4, 0, 0] } };
}

/** "Ama and Dayo take a selfie": everybody named does it, the second a breath later than the first. */
function asWell(doc: AnimDoc, action: string, made: Beat[]): Beat[] {
  const people = doc.elements.filter((e) => e.kind === "character");
  const any = people.map((e) => e.name.replace(/[^\p{L}\p{N} ]/gu, ".")).join("|");
  const list = action.match(new RegExp(`(?:\\b(?:${any})\\b(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+))+\\b(?:${any})\\b`, "iu"))?.[0];
  if (!list) return [];
  const all = people.filter((e) => new RegExp(`\\b${e.name.replace(/[^\p{L}\p{N} ]/gu, ".")}\\b`, "iu").test(list));
  const own = made.filter((b) => all.some((e) => e.id === b.el) && !b.rig?.touch);
  return all.filter((e) => !made.some((b) => b.el === e.id)).flatMap((e, i) => own.filter((b) => b.el === own[0].el).map((b) => ({ ...structuredClone(b), id: uid("b"), el: e.id, start: r(b.start + 0.12 * (i + 1)) })));
}
/** The beats of the script, one after the other, put on the timeline of `doc`. */
function perform(doc: AnimDoc, scene: FilmScene, pieces: Piece[]): { beats: Beat[]; audio: AudioClip[]; cues: Cue[]; unread: number } {
  const elOf = (id: string) => doc.elements.find((e) => e.refId === id)?.id;
  const lead = doc.elements.find((e) => e.kind === "character")!.id;
  const audio: AudioClip[] = [];
  const cues: Cue[] = [];
  let t = 0.4;
  let unread = 0;
  let last = lead;
  for (const s of scene.beats) {
    const who = elOf(s.who[0]) ?? elOf(s.lines[0]?.who) ?? last;
    let end = t;
    let made: Beat[] = [];
    if (s.action.trim()) {
      const read = readBeats(s.action, doc, who, t).map((b) => overTheWall(doc, b, pieces));
      if (!read.length) unread++;
      made = (read.length ? actOut(doc, read) : physical(doc, waitFor(who, s, t))).map((b) => ({ ...b, held: true, from: s.id }));
      if (ENTERS.test(s.action.toLowerCase())) made = made.map((b) => (/^(?:walk|run|sneak)$/.test(b.move) && b.el !== lead ? comeIn(b, doc.elements.find((e) => e.id === b.el)!.facing > 0) : b));
      if (ENTERS.test(s.action.toLowerCase()))
        for (const e of doc.elements) {
          const came = e.id !== lead && e.kind === "character" && made.find((b) => b.el === e.id);
          // Only a first appearance is an entrance.
          if (came && !doc.beats.some((b) => b.el === e.id)) e.enters = came.id;
        }
      made = [...made, ...asWell(doc, s.action, made)];
      doc.beats.push(...made);
      end = Math.max(...made.map((b) => b.start + b.dur));
    }
    // The line starts while the action comes to rest, so nobody waits politely for their turn.
    let at = made.length ? Math.max(t + 0.3, s.lines.length && made.length === 1 && made[0].move !== "idle" ? end - Math.min(0.8, made[0].settle.secs + 0.2) : t + 0.3) : t;
    const talk: Beat[] = [];
    for (const l of s.lines) {
      const el = elOf(l.who) ?? who;
      const said = sayFor(l.text);
      const b = makeBeat(el, "talk", r(at), { held: true, from: s.id, label: `Says “${l.text.slice(0, 28)}${l.text.length > 28 ? "…" : ""}”`, text: `${l.delivery ? `${l.delivery}: ` : ""}“${l.text}”`, action: `Speaks: “${l.text}”`, dur: r(said + 0.6), antic: { secs: 0.2, text: "Breathes in." }, settle: { secs: 0.4, text: "Holds the thought." }, feeling: 0.5, speech: { line: l.text.slice(0, 600), energy: /shout|yell|scream|loud|angr|excit/i.test(l.delivery) || /!$/.test(l.text) ? 0.9 : /whisper|quiet|soft|mutter/i.test(l.delivery) ? 0.2 : 0.5 } });
      const [said1] = physical({ ...doc, beats: [...doc.beats, ...talk] }, b);
      talk.push(said1);
      audio.push({ id: uid("au"), kind: "voice", text: l.text, delivery: l.delivery, who: el, at: 0.2, dur: r(said), tie: b.id, volume: 1, auto: true });
      at += b.dur - 0.25;
    }
    doc.beats.push(...talk);
    if (talk.length) end = Math.max(end, talk.at(-1)!.start + talk.at(-1)!.dur);
    if (end === t) continue;
    // The camera takes its cues from the same beats, with the script's note about the shot on the one that matters.
    const all = [...made, ...talk].map(cueFromBeat);
    const note = readShotNote(s.shot);
    if (all.length && Object.keys(note).length) all[0].note = note;
    const others = s.who.map(elOf).filter((x): x is string => !!x);
    cues.push(...all.map((c) => ({ ...c, with: others.filter((x) => x !== c.who) })));
    last = [...made, ...talk].filter((b) => doc.elements.find((e) => e.id === b.el)?.kind === "character").at(-1)?.el ?? who;
    t = r(end + GAP[scene.pace]);
  }
  return { beats: doc.beats, audio, cues, unread };
}

/** Moves the things of the story, or everybody but the lead, to where the action is when they first matter. */
function meet(what: AnimElement["kind"], doc: AnimDoc, beats: Beat[], scene: FilmScene, old: AnimDoc, placed: Set<string>): void {
  const c = compile({ ...doc, beats });
  const lead = doc.elements.find((e) => e.kind === "character")!;
  const moved = new Map<string, Vec3>();
  const stand = (id: string, t: number) => {
    const b = bodyAt(c, id, t) ?? { root: lead.pos, yaw: lead.facing };
    const d = moved.get(id) ?? [0, 0, 0];
    return { root: [b.root[0] + d[0], b.root[1], b.root[2] + d[2]] as Vec3, yaw: b.yaw };
  };
  for (const e of doc.elements) {
    if (what !== "character" || e.kind !== "character" || e.id === lead.id || placed.has(e.id)) continue;
    const t = beats.find((b) => b.el === e.id)?.start ?? 0;
    const at = stand(lead.id, t).root;
    const d: Vec3 = [at[0] - lead.pos[0], 0, at[2] - lead.pos[2]];
    e.pos = [r(e.pos[0] + d[0]), 0, r(e.pos[2] + d[2])];
    moved.set(e.id, d);
  }
  const taken: Vec3[] = [];
  for (const e of doc.elements) {
    if (what !== "prop" || e.kind !== "prop" || e.attach || old.elements.some((x) => x.id === e.id)) continue;
    const named = new RegExp(`\\b${e.name.replace(/[^\p{L}\p{N} ]/gu, ".")}s?\\b`, "iu");
    const from = scene.beats.find((b) => named.test(b.action))?.id;
    const own = beats.filter((b) => b.from === from);
    const by = own.find((b) => named.test(b.text)) ?? own[0];
    if (!by) continue;
    const used = !!by.rig?.touch || /\b(?:jump|leap|vault|hop|over|sits?|on)\b/i.test(by.text);
    const { root, yaw } = stand(by.el, by.start);
    const a = (yaw * Math.PI) / 180;
    const ahead = (used ? (/\b(?:jump|leap|vault|over)\b/i.test(by.text) ? 1.4 : 1) : 0.6) + e.size[2] / 2;
    const side = used ? 0 : -1.3 - e.size[0] / 2;
    let pos: Vec3 = [root[0] + Math.sin(a) * ahead + Math.cos(a) * side, 0, root[2] + Math.cos(a) * ahead + (used ? 0 : -1.3)];
    while (taken.some((q) => Math.hypot(q[0] - pos[0], q[2] - pos[2]) < 0.9)) pos = [pos[0] + 1, 0, pos[2] - 0.3];
    taken.push(pos);
    e.pos = [r(pos[0]), 0, r(pos[2])];
  }
}

/** Somebody whose first action is to land has not been there before: they come out of the sky. */
function fromTheSky(doc: AnimDoc): void {
  for (const e of doc.elements) {
    const first = e.kind === "character" ? doc.beats.filter((b) => b.el === e.id && moveOf(b.move).region !== "voice").sort((a, b) => a.start - b.start)[0] : undefined;
    if (first?.move !== "hero-land" || first.start < 0.6) continue;
    e.pos = [e.pos[0], 4, e.pos[2]];
    e.enters = first.id;
    first.path = { ...first.path, to: [0, -4, 0] };
  }
}

/** A jump over a wall that belongs to the place goes across it, high enough. */
function overTheWall(doc: AnimDoc, b: Beat, pieces: Piece[]): Beat {
  const e = doc.elements.find((x) => x.id === b.el);
  if (!e || !/^(?:jump|leap)$/.test(b.move) || !/\bover (?:a|the)\b.*\bwall\b/i.test(b.text)) return b;
  const near = (p: Piece) => Math.hypot(...spotsOf(p)[0].at.map((v, i) => v - e.pos[i]));
  const wall = pieces.filter((p) => p.kind === "wall").sort((x, y) => near(x) - near(y))[0];
  if (!wall || near(wall) > 1.5) return b;
  const a = (wall.facing * Math.PI) / 180;
  const far = sizeOf(wall)[2] + 2.4;
  e.facing = wall.facing;
  return { ...b, path: { ...b.path, shape: "arc", to: [r(Math.sin(a) * far), 0, r(Math.cos(a) * far)], height: r(Math.max(b.path.height, sizeOf(wall)[1] + 0.5)) }, turn: wall.facing };
}
/** A fall is framed for its landing, not for the empty sky it starts in. */
function forLandings(doc: AnimDoc, aspect: number): void {
  const c = compile(doc);
  doc.shots = doc.shots.map((s) => {
    const falls = doc.beats.some((b) => b.move === "hero-land" && b.path.to[1] < -1 && s.on.includes(b.el) && b.start < s.start + s.dur && b.start + b.dur > s.start);
    if (!falls) return s;
    const still: Shot = { ...s, size: "wide", rule: s.rule === "two-shot" ? s.rule : "thirds", follow: 0, move: undefined };
    return { ...still, camera: compose(c, still, aspect) };
  });
}

export interface Laid {
  doc: AnimDoc;
  /** Actions no move was found for. They are held as they are written. */
  unread: number;
}

export function layOutScene(p: Project, scene: FilmScene): Laid {
  const old = scene.anim ?? emptyDoc();
  const env = placeWithSet(p.environments.find((e) => e.id === scene.place));
  const place = env ? `${env.name} ${env.description} ${env.timeOfDay ?? ""}` : scene.name;
  const ground = groundOf(place) ?? "";
  const cast = castOf(p, scene, old);
  // Without anybody named there is still a stage: whoever the words call for, or one nameless hero.
  const words = scene.beats.map((b) => b.action).join(". ");
  const doc: AnimDoc = { ...emptyDoc(), style: old.style, references: old.references, envId: env?.id, sky: env?.skyColor ?? old.sky, floor: env?.floorColor ?? old.floor, elements: cast.length || !scene.beats.length ? cast : castFor(words, { elements: [] }).filter((e) => e.kind === "character") };
  if (!doc.elements.length) return { doc: { ...doc, elements: old.elements }, unread: 0 };
  const pieces = env?.pieces ?? [];
  // What belongs to the place is there already.
  // Things the story uses. What the person put on stage themselves stays there.
  const inPlace = new RegExp(`^(?:${["wall", "post", ...pieces.map((x) => x.kind)].join("|")}|seat|court)$`, "i");
  const things = castFor(words, doc).filter((e) => e.kind === "prop" && !(pieces.length && inPlace.test(e.name)));
  const own = old.elements.filter((e) => e.kind === "prop" && !things.some((x) => x.name === e.name));
  doc.elements.push(...things.map((e) => old.elements.find((x) => x.kind === "prop" && x.name === e.name) ?? e), ...own);
  // Whoever hits the shuttlecock has a racket.
  if (things.some((e) => /shuttlecock|birdie/i.test(e.name)) && !doc.elements.some((e) => /racket/i.test(e.name))) {
    const id = scene.beats.find((b) => /shuttlecock|birdie/i.test(b.action))?.who[0];
    const el = doc.elements.find((e) => e.refId === id);
    if (el) doc.elements.push(makeElement({ ...RACKET, id: uid("el"), attach: { to: el.id, ball: "handR" } }));
  }
  for (const e of doc.elements) if (e.attach && !doc.elements.some((x) => x.id === e.attach!.to)) e.attach = undefined;

  const placed = standAt(doc.elements, scene.beats, pieces);

  // Now that it is known who is where when, the things and then the others wait where the story gets to them, not where it
  // began. One after the other: a jump over a crate only ends where it should once the crate is in its place.
  for (const what of ["prop", "character"] as const) {
    const { beats } = perform(doc, scene, pieces);
    if (beats.length && doc.elements.some((e) => e.kind === what)) meet(what, doc, beats, scene, old, placed);
    doc.beats = [];
  }
  const { unread, audio, cues } = perform(doc, scene, pieces);
  // A ball that is dribbled or thrown has its own life, and nobody walks through anybody.
  fromTheSky(doc);
  const played = onFloor({ ...doc, beats: [] }, playShuttle({ ...doc, beats: [] }, playBall({ ...doc, beats: [] }, doc.beats, pieces)));
  doc.beats = keepApart({ ...doc, beats: [] }, played);

  // What is heard: the script's own words for it, timed by the action they belong to.
  const c = compile(doc);
  for (const s of scene.beats) {
    const mine = doc.beats.filter((b) => b.from === s.id && moveOf(b.move).region !== "voice");
    if (!s.sound.trim() || !mine.length) continue;
    const found = mine.flatMap((b) => soundsOf(b, c, ground).map((h) => soundClip(h, b)));
    if (s.sound.trim() === soundWords(s.action, place).trim() || s.sound.trim() === soundWords(s.action, env?.name ?? "").trim()) audio.push(...found);
    else {
      const named = foleyFor(s.sound);
      const main = found.find((a) => a.builtin === named) ?? [...found].sort((a, b) => b.volume - a.volume)[0] ?? soundClip({ text: "", builtin: named ?? "cloth", at: 0, dur: clamp(mine[0].dur, 0.5, 4) }, mine[0]);
      audio.push({ ...main, text: s.sound.trim(), builtin: named ?? main.builtin });
    }
  }
  const total = docEnd(doc) + 0.4;
  if (doc.beats.length) audio.push({ id: uid("au"), kind: "ambience", ...placeSound(place), at: 0, dur: r(total), volume: 0.35, auto: true });

  // A recording that was already made for the same words is used again; what somebody added by hand stays.
  const spare = (old.audio ?? []).filter((a) => a.url);
  doc.audio = audio.map((a) => {
    const i = spare.findIndex((x) => x.kind === a.kind && x.text === a.text && (x.kind !== "voice" || (doc.elements.find((e) => e.id === a.who)?.refId === old.elements.find((e) => e.id === x.who)?.refId && x.delivery === a.delivery)));
    if (i < 0) return a;
    const [x] = spare.splice(i, 1);
    return { ...a, url: x.url, dur: x.dur, voice: x.voice, volume: x.volume };
  });
  doc.audio.push(...(old.audio ?? []).filter((a) => !a.auto && !a.tie));

  if (doc.beats.length) {
    const plan = directShots(doc, 0, total, { aspect: aspectOf(p), pace: CAMERA_PACE[scene.pace], opens: opensNew(p, scene), cues });
    doc.shots = numbered(together(doc, plan.shots.map((s) => ({ ...s, why: plan.why[s.id] })), aspectOf(p)));
    forLandings(doc, aspectOf(p));
  }
  return { doc, unread };
}

const numbered = (shots: Shot[]) => shots.map((s, i) => ({ ...s, name: `Shot ${i + 1}` }));
/** Two people too far apart to share a picture: the shot is about the one the story is with. */
function together(doc: AnimDoc, shots: Shot[], aspect: number): Shot[] {
  const c = compile(doc);
  return shots.map((s) => {
    const here = s.on.filter((id) => { const e = doc.elements.find((x) => x.id === id); return !e || onStage(doc, e, s.start + s.dur * 0.6); });
    if (here.length && here.length < s.on.length) {
      const alone: Shot = { ...s, on: here, rule: here.length > 1 ? s.rule : "thirds", why: s.start < 0.1 ? "Shows the place before the person matters." : s.why };
      return { ...alone, camera: compose(c, alone, aspect) };
    }
    if (s.on.length < 2) return s;
    const [a, b] = s.on.map((id) => centreAt(c, id, s.start));
    if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 6) return s;
    const alone: Shot = { ...s, on: [s.on[0]], rule: "thirds", why: s.size === "wide" ? "Shows the place before the person matters." : "The other one is too far away to share the picture." };
    return { ...alone, camera: compose(c, alone, aspect) };
  });
}

/** The first scene in a place shows it. Coming straight back to where we just were does not need to. */
export const opensNew = (p: Pick<Project, "film">, scene: Pick<FilmScene, "id" | "place">) => {
  const list = p.film?.scenes ?? [];
  const i = list.findIndex((s) => s.id === scene.id);
  return !(i > 0 && scene.place && list[i - 1].place === scene.place);
};

/** Lay a scene out and note what it was laid out from. */
export function layOut(p: Project, scene: FilmScene): number {
  const { doc, unread } = layOutScene(p, scene);
  scene.anim = doc;
  scene.laid = layoutKey(scene);
  return unread;
}
/** Cut the scene again, keeping everything that happens in it. */
export function recut(p: Project, scene: FilmScene): void {
  const doc = scene.anim;
  const end = docEnd({ beats: doc.beats, shots: [] }) + 0.4;
  const plan = directShots({ ...doc, shots: doc.shots.filter((s) => Object.keys(s.marks).length) }, 0, end, { aspect: aspectOf(p), pace: CAMERA_PACE[scene.pace], opens: opensNew(p, scene) });
  if (plan.shots.length) doc.shots = numbered(together(doc, plan.shots.map((s) => ({ ...s, why: plan.why[s.id] })), aspectOf(p)));
}
