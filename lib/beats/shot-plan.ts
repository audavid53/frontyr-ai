// From script to shots: reads the beats of one scene and plans the cuts, framings and camera moves for it.
// The same rules are written out for the AI in camera-skill.ts. They were taken from studying how films are cut
// (docs/reference-camera.md), so they say why a shot changes and never which shots to copy.
import { clamp, uid } from "@/lib/utils";
import type { Vec3 } from "@/lib/types";
import { compose, project, review, shotCamera } from "./compose";
import { isForce } from "./actions";
import { ballAt, bodyAt, carried, centreAt, compile, phases, type Compiled } from "./engine";
import { makeShot } from "./make";
import { moveOf } from "./moves";
import { SIZES, type AnimDoc, type Beat, type CameraMoveId, type Composition, type Shot, type Size } from "./types";

export const PACES = ["calm", "tense", "talk", "fast"] as const;
export type Pace = (typeof PACES)[number];
/** Seconds a shot lasts. `most` is where a shot that nothing interrupts is broken up or given a camera move. */
export const PACE_INFO: Record<Pace, { label: string; blurb: string; least: number; usual: number; most: number }> = {
  calm: { label: "Calm", blurb: "Long shots that flow. The camera drifts and the place has time.", least: 3, usual: 7, most: 14 },
  tense: { label: "Tense", blurb: "Held a little too long, creeping closer.", least: 2, usual: 5, most: 9 },
  talk: { label: "Conversation", blurb: "Cuts on the thought, with the listener in it.", least: 1.2, usual: 3, most: 5 },
  fast: { label: "Fast", blurb: "A cut every two to three seconds, always in the middle of a move.", least: 0.8, usual: 2.2, most: 3 },
};

const FRAME = 24;
const snap = (t: number) => Math.round(t * FRAME) / FRAME;
const DEG = 180 / Math.PI;
/** The signed angle from b to a, −180…180. */
const turnTo = (a: number, b: number) => ((((a - b + 180) % 360) + 360) % 360) - 180;

/** One thing that happens in a scene, as the camera needs to know it. It comes from a beat, or from the script's own words. */
export interface Cue {
  who: string;
  /** Others in the same moment; the first is who they play against. */
  with?: string[];
  start: number;
  dur: number;
  kind: "line" | "action" | "quiet";
  pace: Pace;
  label: string;
  /** Seconds before the action breaks out. */
  windup: number;
  /** Lines: 0 murmured … 1 shouted. */
  energy: number;
  travels: boolean;
  air: boolean;
  mood?: "low" | "sure";
  /** What the script asks of the camera. It wins over every rule here. */
  note?: ShotNote;
}
export type ShotNote = Partial<Pick<Shot, "size" | "rule" | "move">>;

export function cueFromBeat(b: Beat): Cue {
  const line = !!b.speech?.line.trim();
  const travels = b.rig && !carried(b) ? Math.hypot(b.rig.end.hips[0], b.rig.end.hips[2]) > 0.8 : Math.hypot(b.path.to[0], b.path.to[2]) > 0.8;
  const m = moveOf(b.move);
  const body = isForce(b) || (!line && !b.poses && b.move !== "sneak" && (!!m.gait || (m.region === "body" && travels)));
  const hot = b.intent === "panicked" || b.intent === "angry";
  const pace: Pace = line ? "talk" : b.intent === "sneaky" || b.move === "sneak" ? "tense" : body ? (b.move === "walk" && !hot ? "calm" : "fast") : hot ? "tense" : "calm";
  return {
    who: b.el, start: b.start, dur: b.dur, kind: line ? "line" : body ? "action" : "quiet", pace, label: b.label, windup: phases(b).antic, energy: b.speech?.energy ?? 0, travels, air: !!b.rig?.air,
    ...(b.intent === "sad" || b.intent === "tired" ? { mood: "low" as const } : b.intent === "confident" ? { mood: "sure" as const } : {}),
  };
}

const FAST = /\b(?:runs?|running|sprint\w*|chas\w+|jump\w*|leaps?|leaping|fall(?:s|ing)?|crash\w*|hits?|punch\w*|kick\w*|throws?|dodg\w+|fights?|explo\w+|smash\w*|dash\w*|dives?|slides?|tumbl\w+|swings?|flees?|races?|slams?|flips?|grabs?|charges?|bursts?)\b/i;
const TENSE = /\b(?:sneak\w*|creep\w*|tiptoe\w*|hid(?:es?|ing)|freez\w+|slowly turns?|listens? at|stalk\w*|holds? (?:his|her|their|its) breath|shadow\w*)\b/i;
const GOES = /\b(?:walks?|walking|runs?|running|sprint\w*|chas\w+|race[sd]?|flees?|strolls?|wanders?|marches|follows?|rides?|drives?|dash\w*|charges?|sneaks?|creeps?|crosses|approaches|leaves|enters)\b/i;
const AIR = /\b(?:jump\w*|leaps?|leaping|flips?|dives?|flies|soars?)\b/i;
const LOW = /\b(?:sad\w*|cries|crying|weeps?|alone|tired|exhausted|slump\w*|sighs?|defeated|lonely|mourns?)\b/i;
const SURE = /\b(?:proud\w*|confident\w*|triumph\w*|hero\w*|stands? tall|swagger\w*|victor\w+)\b/i;

/** A moment that is still only words: an action, a line, and perhaps a note about the shot. */
export function cueFromWords(w: { who: string; with?: string[]; text: string; line?: string; note?: string; start: number; end: number }): Cue {
  const dur = Math.max(0.1, w.end - w.start);
  const line = !!w.line?.trim();
  const fast = FAST.test(w.text);
  const pace: Pace = line ? "talk" : TENSE.test(w.text) ? "tense" : fast ? "fast" : "calm";
  const note = readShotNote(w.note ?? "");
  return {
    who: w.who, ...(w.with?.length ? { with: w.with } : {}), start: w.start, dur, kind: line ? "line" : pace === "fast" ? "action" : "quiet", pace, label: (w.text || w.line || "").trim().slice(0, 48), windup: Math.min(0.4, dur * 0.2),
    energy: line ? (/!\s*$/.test(w.line!.trim()) || /\b(?:shout|yell|scream)/i.test(w.text) ? 0.9 : /\b(?:whisper|mutter|quiet)/i.test(w.text) ? 0.2 : 0.5) : 0,
    travels: GOES.test(w.text), air: AIR.test(w.text), ...(LOW.test(w.text) ? { mood: "low" as const } : SURE.test(w.text) ? { mood: "sure" as const } : {}), ...(Object.keys(note).length ? { note } : {}),
  };
}

/** "Low angle, slow push in on her face" as settings. Words it does not know are left out, never guessed. */
export function readShotNote(note: string): ShotNote {
  const has = (r: RegExp) => r.test(note);
  const size: Size | undefined = has(/\b(?:extreme close|close[- ]?up|close on|tight on|face)\b/i) ? "close" : has(/\b(?:medium|waist[- ]up|mid[- ]shot)\b/i) ? "medium" : has(/\b(?:full[- ](?:shot|body|figure)|head to toe)\b/i) ? "full" : has(/\b(?:wide|establish\w*|long shot|aerial)\b/i) ? "wide" : undefined;
  const rule: Composition | undefined = has(/\bover[- ](?:the[- ])?(?:\w+[- ])?shoulder|\bOTS\b/i) ? "over-shoulder" : has(/\btwo[- ]shot\b/i) ? "two-shot" : has(/\b(?:low[- ]angle|from below|worm)/i) ? "hero" : has(/\b(?:high[- ]angle|from above|bird)/i) ? "small" : has(/\b(?:cent(?:er|re)d|symmetr\w+|dead cent)/i) ? "centre" : has(/\blead room\b/i) ? "lead" : has(/\bthirds\b/i) ? "thirds" : undefined;
  const id: CameraMoveId | undefined = has(/\bpush(?:es|ing)?[- ]in\b|\bdolly in\b/i) ? "push-in" : has(/\bpull(?:s|ing)?[- ](?:back|out)\b|\bdolly out\b/i) ? "pull-back" : has(/\bcranes? down\b/i) ? "crane-down" : has(/\b(?:orbits?|circles?|360)\b/i) ? "arc-360" : has(/\barcs?\b/i) ? "arc-180" : has(/\b(?:tracking|tracks|dolly alongside|follows? alongside)\b/i) ? "side-tracking" : has(/\bdrone\b/i) ? "drone" : has(/\bfpv\b/i) ? "fpv" : has(/\bpov\b|through (?:his|her|their) eyes/i) ? "pov" : undefined;
  return { ...(size ? { size } : {}), ...(rule ? { rule } : {}), ...(id ? { move: { id, amount: 1 } } : {}) };
}

interface Moment {
  start: number;
  end: number;
  cue: Cue | null;
  who: string;
  pace: Pace;
  /** What the shot is for. */
  job: "open" | "line" | "react" | "action" | "impact" | "quiet";
  marks?: Shot["marks"];
}

export interface PlanOptions {
  /** Width over height of the picture. */
  aspect: number;
  /** Cut the whole scene at this pace. Missing = read from each beat. */
  pace?: Pace;
  /** The scene is in a place we have not seen yet, so it starts by showing it. Missing = true. */
  opens?: boolean;
  /** What happens, when it is not on the timeline as beats yet (see cueFromWords). Missing = read from the beats. */
  cues?: Cue[];
}
export interface ShotPlan {
  shots: Shot[];
  /** The pace most of the scene is cut at. */
  pace: Pace;
  /** One plain sentence per shot id. */
  why: Record<string, string>;
}

function cuesOf(doc: AnimDoc, from: number, to: number, o: PlanOptions): Cue[] {
  const people = new Set(doc.elements.filter((e) => e.kind === "character").map((e) => e.id));
  return (o.cues ?? doc.beats.map(cueFromBeat)).filter((b) => people.has(b.who) && b.start < to && b.start + b.dur > from).sort((a, b) => a.start - b.start);
}

/** What happens between two times, as stretches that each want one picture. */
function moments(doc: AnimDoc, cues: Cue[], from: number, to: number, o: PlanOptions): Moment[] {
  const list: Moment[] = [];
  let until = -1;
  for (const b of cues) {
    const pace = o.pace ?? b.pace;
    // Something small that happens under a bigger beat does not get a cut of its own.
    const under = b.start + b.dur <= until + 0.05 && b.kind === "quiet" && !b.note;
    until = Math.max(until, b.start + b.dur);
    if (under) continue;
    // Arrive while the wind-up is already moving, so the action carries the eye over the cut.
    const at = b.kind === "action" ? b.start + b.windup * 0.4 : b.start;
    const last = list.at(-1);
    const start = list.length ? snap(clamp(at, from, to)) : from;
    const m: Moment = { start, end: to, cue: b, who: b.who, pace, job: b.kind };
    if (last && start - last.start < PACE_INFO[last.pace].least) {
      // Too short to be seen. A line or an action takes the picture over from a quiet moment; otherwise the shot stays.
      if (last.job === "quiet" && m.job !== "quiet") list[list.length - 1] = { ...m, start: last.start };
      continue;
    }
    // One person carrying on with the same quiet thing stays in one shot.
    if (last && last.who === m.who && last.job === "quiet" && m.job === "quiet" && !b.note && start - last.start < PACE_INFO[pace].usual) continue;
    if (last) last.end = start;
    list.push(m);
  }
  if (!list.length) {
    const who = doc.elements.find((e) => e.kind === "character")?.id ?? doc.elements[0]?.id;
    return who ? [{ start: from, end: to, cue: null, who, pace: o.pace ?? "calm", job: "quiet" }] : [];
  }
  // A last crumb belongs to the shot before it.
  if (list.length > 1 && to - list.at(-1)!.start < 0.6) {
    list.pop();
    list.at(-1)!.end = to;
  }
  return list;
}

/** Whoever the shot's person is playing against: named in the moment, or the one who spoke or acted nearest to it. */
function partnerOf(cues: Cue[], m: Moment): string | undefined {
  const named = m.cue?.who === m.who ? m.cue.with?.find((id) => id !== m.who) : undefined;
  // Someone who only turns up later is not in this picture yet.
  const gap = (b: Cue) => Math.max(0, b.start - m.end, m.start - b.start - b.dur);
  return named ?? cues.filter((b) => b.who !== m.who && gap(b) < 6).sort((a, b) => gap(a) - gap(b) || Math.abs(a.start - m.start) - Math.abs(b.start - m.start))[0]?.who;
}

/** Break up what runs too long, and open on the place. */
function shape(cues: Cue[], list: Moment[], opens: boolean): Moment[] {
  const out: Moment[] = [];
  for (const m of list) {
    const p = PACE_INFO[m.pace];
    const len = m.end - m.start;
    if (m === list[0] && opens) {
      // The place first, unless the scene is too quick to stop for it: then the first shot is simply a wide one.
      const show = snap(clamp(p.usual * 0.8, 1.4, 4));
      if (len < show + p.least) {
        out.push({ ...m, job: "open" });
        continue;
      }
      out.push({ ...m, end: m.start + show, job: "open" });
      out.push(...split({ ...m, start: m.start + show }));
    } else out.push(...split(m));
  }
  return out;

  function split(m: Moment): Moment[] {
    const p = PACE_INFO[m.pace];
    const len = m.end - m.start;
    if (len <= p.most) return [m];
    const other = partnerOf(cues, m);
    if (m.job === "line" && other) {
      // A long line is heard on the face of whoever it is meant for.
      const cut = snap(m.start + clamp(len * 0.55, p.least, p.usual));
      const back = snap(Math.min(m.end, cut + clamp(len * 0.25, p.least, 2)));
      const rest = m.end - back;
      return [{ ...m, end: cut }, { ...m, start: cut, end: rest < p.least ? m.end : back, who: other, job: "react" }, ...(rest < p.least ? [] : split({ ...m, start: back }))];
    }
    if (m.job === "action") {
      const hit = m.cue ? snap(m.cue.start + m.cue.windup) : m.start;
      const cut = hit - m.start >= p.least && m.end - hit >= p.least && hit - m.start <= p.most ? hit : snap(m.start + p.usual);
      return m.end - cut < p.least ? [m] : [{ ...m, end: cut }, ...split({ ...m, start: cut, job: "impact" })];
    }
    if (m.job === "impact") {
      const cut = snap(m.start + p.usual);
      return m.end - cut < p.least ? [m] : [{ ...m, end: cut }, ...split({ ...m, start: cut, job: "action" })];
    }
    // Quiet things are allowed to last. Only a very long one gets a second look, closer.
    const n = Math.ceil(len / p.most);
    return Array.from({ length: n }, (_, i) => ({ ...m, start: snap(m.start + (len * i) / n), end: i === n - 1 ? m.end : snap(m.start + (len * (i + 1)) / n) }));
  }
}

interface Look {
  size: Size;
  rule: Composition;
  on: string[];
  /** Degrees the camera swings off the square view of the scene's line, towards the subject's face. */
  swing: number;
  move?: { id: CameraMoveId; amount: number };
  spacing?: Shot["spacing"];
  follow: number;
  why: string;
}

/** The angle square on to the line of action, on the side the audience sits. Every camera of the scene stays on that side. */
export function lineSide(c: Compiled, ids: string[], from: number, to: number): number {
  const at = (id: string, t: number) => centreAt(c, id, t);
  let d: Vec3 | null = null;
  if (ids[1]) d = [0, 1, 2].map((i) => at(ids[1], from)[i] - at(ids[0], from)[i]) as Vec3;
  if (!d || Math.hypot(d[0], d[2]) < 0.3) d = ids[0] ? ([0, 1, 2].map((i) => at(ids[0], to)[i] - at(ids[0], from)[i]) as Vec3) : null;
  if (!d || Math.hypot(d[0], d[2]) < 0.6) return 0;
  const a = Math.atan2(d[0], d[2]) * DEG + 90;
  return Math.abs(turnTo(a, 0)) <= 90 ? turnTo(a, 0) : turnTo(a + 180, 0);
}

export function directShots(doc: AnimDoc, from: number, to: number, o: PlanOptions): ShotPlan {
  [from, to] = [snap(from), snap(to)];
  const why: ShotPlan["why"] = {};
  if (to - from < 0.1) return { shots: [], pace: o.pace ?? "calm", why };
  const cues = cuesOf(doc, from, to, o).map((q) => ({ ...q, with: q.with?.filter((id) => doc.elements.some((e) => e.id === id && e.kind === "character")) }));
  let list = shape(cues, moments(doc, cues, from, to, o), o.opens ?? true);
  // Where the director has moved people to new marks there has to be a cut, and the marks have to survive it.
  for (const s of doc.shots.filter((s) => s.start >= from - 0.02 && s.start < to && Object.keys(s.marks).length)) {
    list = list.flatMap((m) => {
      if (Math.abs(m.start - s.start) < 0.05) return [{ ...m, marks: s.marks }];
      if (s.start <= m.start || s.start >= m.end) return [m];
      return [{ ...m, end: snap(s.start) }, { ...m, start: snap(s.start), marks: s.marks }];
    });
  }
  const c = compile(doc);
  const cast = [...new Set(list.map((m) => m.who))];
  const base = lineSide(c, cast, from, to);
  const name = (id?: string) => doc.elements.find((e) => e.id === id)?.name ?? "the subject";
  const shots: Shot[] = [];
  let lines = 0;
  let sinceWide = 0;
  const spent: Record<Pace, number> = { calm: 0, tense: 0, talk: 0, fast: 0 };

  list.forEach((m, i) => {
    const dur = m.end - m.start;
    spent[m.pace] += dur;
    const before = shots.at(-1);
    const other = partnerOf(cues, m);
    const last = i === list.length - 1;
    if (m.job !== "line" && m.job !== "react") lines = 0;
    const look = lookFor(m, other, last);
    // The script's own shot note wins, and is left alone from here on.
    const note = m.job === "react" || m.job === "open" ? undefined : m.cue?.note;
    if (note) {
      const { size, rule, move } = note;
      if (size) look.size = size;
      if (move) look.move = move;
      if ((rule === "two-shot" || rule === "over-shoulder") && other) Object.assign(look, { rule, on: [m.who, other] });
      else if (rule && rule !== "two-shot" && rule !== "over-shoulder") Object.assign(look, { rule, on: [m.who] });
      else if (size && look.rule !== "hero") Object.assign(look, { rule: "thirds", on: [m.who] });
      look.why = "As the script asks for it.";
    }
    // The same person past the same shoulder twice is a jump: the second time we are alone with them.
    if (!note && before?.rule === "over-shoulder" && look.rule === "over-shoulder" && before.on[0] === look.on[0]) Object.assign(look, { rule: "thirds", size: "close", on: [m.who], why: `Closer, because ${name(m.who)} is still going.` });
    // A cut has to change something you can see. The same person at the same size gets a new size, or the cut reads as a jump.
    if (!note?.size && before && before.on[0] === look.on[0] && before.size === look.size && before.rule !== "over-shoulder" && look.rule !== "over-shoulder") {
      const k = SIZES.indexOf(look.size);
      look.size = SIZES[m.job === "action" ? (k ? k - 1 : 1) : k >= 2 ? k - 1 : k + 1];
      if (look.rule === "small") look.rule = "thirds";
    }
    // The camera holds still after a moving shot unless it is travelling with someone.
    if (!note && before?.move && look.move && before.move.id === look.move.id && m.pace !== "calm") delete look.move;
    sinceWide = look.size === "wide" || look.rule === "two-shot" ? 0 : sinceWide + 1;

    const make = (swing: number): Shot => {
      const az = (base + clamp(swing, -70, 70)) / DEG;
      const s = makeShot({ shots: [...doc.shots, ...shots] }, m.start, dur, look.on, { id: uid("s"), rule: look.rule, size: look.size, follow: look.follow, marks: m.marks ?? {}, ...(look.move ? { move: look.move } : {}), ...(look.spacing ? { spacing: look.spacing } : {}) });
      const t = centreAt(c, look.on[0], m.start);
      s.camera = { pos: [t[0] + Math.sin(az) * 7, 1.5, t[2] + Math.cos(az) * 7], target: [t[0], 1, t[2]], fov: 28 };
      s.camera = compose(c, s, o.aspect);
      return s;
    };
    // Try a few places on the same side of the line and keep the one with the least wrong in it.
    const tries = (look.rule === "over-shoulder" || look.rule === "two-shot" ? [0] : [0, 15, -15, 30, -30, 45, -45, 60, -60]).map((d) => make(look.swing + d));
    const wrong = tries.map((s) => review(c, s, o.aspect, before).filter((n) => !n.ok).length + (before && jumps(c, before, s) ? 2 : 0) + (look.on.length < 2 && covered(c, s, o.aspect) ? 3 : 0));
    const best = tries[wrong.indexOf(Math.min(...wrong))];
    best.name = `${name(look.on[0])}: ${m.cue && m.job !== "react" ? m.cue.label : m.job === "react" ? "listens" : "holds"}`.slice(0, 60);
    why[best.id] = look.why;
    shots.push(best);
  });
  const pace = PACES.reduce((a, b) => (spent[b] > spent[a] ? b : a));
  return { shots, pace, why };

  function lookFor(m: Moment, other: string | undefined, last: boolean): Look {
    const b = m.cue;
    const dur = m.end - m.start;
    const body = bodyAt(c, m.who, Math.min(m.end - 0.01, m.start + dur / 2));
    const toFace = clamp(turnTo(body?.yaw ?? 0, base), -55, 55);
    const slow = m.pace === "calm" || m.pace === "tense";
    const one = (size: Size, rule: Composition, reason: string, extra: Partial<Look> = {}): Look => ({ size, rule, on: [m.who], swing: toFace, follow: 0, why: reason, ...extra });

    if (m.job === "open") {
      const drift = slow && dur > 3 ? { move: { id: "crane-down" as const, amount: 0.4 } } : {};
      return other ? { ...one("wide", "two-shot", "Shows the place and who stands where."), on: [m.who, other], swing: 0, ...drift } : one("wide", "thirds", "Shows the place before the person matters.", { swing: 0, ...drift });
    }
    if (m.job === "react") return one("close", "thirds", `The line lands on ${name(m.who)}, so we watch them hear it.`);
    if (m.job === "line") {
      lines++;
      const loud = b!.energy > 0.7;
      if (!other) return one(loud ? "close" : "medium", "thirds", loud ? "A strong line, so we are close." : "Waist up, so the hands can talk too.", dur > 3.5 ? { move: { id: "push-in", amount: 0.5 }, spacing: "ease-in-out" } : {});
      if (sinceWide >= 5 && !loud) return { ...one("full", "two-shot", "Back to both of them, so we do not lose the room."), on: [m.who, other], swing: 0 };
      if (loud || lines > 3) return one("close", "thirds", loud ? "The strongest line gets the closest shot." : "The talk has become personal, so the camera is closer.", dur > 3.5 ? { move: { id: "push-in", amount: 0.4 } } : {});
      return { ...one("medium", "over-shoulder", `Past ${name(other)} onto ${name(m.who)}: the two are in this together.`), on: [m.who, other] };
    }
    if (m.job === "action" || m.job === "impact") {
      const going = !!b?.travels;
      if (last && m.job === "impact") return one("wide", "thirds", "The end of the action, held wide so we see what is left.", { follow: 0.6 });
      if (m.job === "impact") return one("medium", "hero", "Low and closer where the action peaks, so it has weight.", { follow: 0.8 });
      if (b?.air) return one("full", "hero", "From low down, so the jump has height.", { follow: 0.7, swing: toFace * 0.6 });
      if (going) return sinceWide === 0 && shots.length ? one("full", "lead", "Travels with them, with room in front.", { follow: 1, swing: toFace * 0.7 }) : one("wide", "lead", "Wide, so the whole path can be read.", { follow: 0.7, swing: 0 });
      return one("full", "thirds", "The whole body, because the body tells this.", { swing: toFace * 0.7 });
    }
    // Quiet.
    if (b?.travels) return one("wide", "lead", "One flowing shot that walks along with them.", { follow: 1, swing: toFace * 0.5 });
    if (last && dur > 3 && shots.length) return one("full", "small", "The scene lets go: the camera leaves them alone.", { move: { id: "pull-back", amount: 0.7 }, spacing: "ease-out" });
    if (b?.mood === "low" && shots.length % 2 === 1) return one("full", "small", "Small in a big frame.");
    if (m.pace === "tense") return one("medium", "thirds", "Closer and closer, a little longer than is comfortable.", { move: { id: "push-in", amount: 0.8 }, spacing: "ease-in" });
    if (b?.mood === "sure") return one("full", "hero", "From low down, because they own the place.");
    return one("medium", "thirds", "Close enough to see the thought.", dur > 4 ? { move: { id: "push-in", amount: 0.45 }, spacing: "ease-in-out" } : {});
  }
}

/** Somebody stands between the camera and the face the shot is about, at its start or its end. */
function covered(c: Compiled, s: Shot, aspect: number): boolean {
  const main = c.doc.elements.find((e) => e.id === s.on[0]);
  if (main?.kind !== "character") return false;
  return [s.start, s.start + s.dur * 0.5, s.start + s.dur - 0.01].some((t) => {
    const cam = shotCamera(c, s, t);
    const me = project(cam, aspect, ballAt(c, main.id, "head", t));
    return c.doc.elements.some((e) => {
      if (e.kind !== "character" || e.id === main.id) return false;
      const head = project(cam, aspect, ballAt(c, e.id, "head", t));
      const hips = project(cam, aspect, ballAt(c, e.id, "hips", t));
      if (head.depth <= 0.1 || head.depth >= me.depth) return false;
      // Half a shoulder width there plus half a head here, as the frame sees them.
      const wide = (0.17 * e.height) / head.depth + (0.09 * main.height) / me.depth;
      return Math.abs(head.x - me.x) < wide / (Math.tan((cam.fov / 2) * (Math.PI / 180)) * aspect) && me.y > hips.y - 0.1 && me.y < head.y + 0.3;
    });
  });
}

/** Where the camera stands around its subject when a shot starts or ends, degrees. */
const angleOf = (c: Compiled, s: Shot, t: number) => {
  const cam = shotCamera(c, s, t);
  return Math.atan2(cam.pos[0] - cam.target[0], cam.pos[2] - cam.target[2]) * DEG;
};
/** The same subject at the same size from nearly the same place: a jump cut. */
function jumps(c: Compiled, a: Shot, b: Shot): boolean {
  if (a.on[0] !== b.on[0] || a.size !== b.size) return false;
  return Math.abs(turnTo(angleOf(c, a, a.start + a.dur - 0.01), angleOf(c, b, b.start))) < 30;
}

export interface CutNote {
  /** The shot after the cut. */
  id: string;
  text: string;
}

/** What an editor would say about the cuts of a scene, from what the cameras really see. */
export function reviewSequence(doc: AnimDoc, shots: Shot[], aspect: number): CutNote[] {
  const c = compile({ ...doc, shots });
  const list = [...shots].sort((a, b) => a.start - b.start);
  const people = doc.elements.filter((e) => e.kind === "character");
  const notes: CutNote[] = [];
  list.forEach((s, i) => {
    const b = list[i - 1];
    if (!b || Math.abs(b.start + b.dur - s.start) > 0.1) return;
    if (jumps(c, b, s)) notes.push({ id: s.id, text: "Same person, same size, nearly the same angle: the cut reads as a jump. Change the size or move round by 30 degrees." });
    // Two people keep their sides of the picture across a cut.
    const [was, now] = [shotCamera(c, b, s.start - 0.01), shotCamera(c, s, s.start)];
    const x = (cam: typeof was, id: string) => project(cam, aspect, ballAt(c, id, "head", s.start));
    pairs: for (let p = 0; p < people.length; p++)
      for (let q = p + 1; q < people.length; q++) {
        const v = [x(was, people[p].id), x(was, people[q].id), x(now, people[p].id), x(now, people[q].id)];
        if (v.some((k) => k.depth <= 0 || Math.abs(k.x) > 1)) continue;
        const [d0, d1] = [v[1].x - v[0].x, v[3].x - v[2].x];
        if (Math.abs(d0) > 0.1 && Math.abs(d1) > 0.1 && d0 * d1 < 0) {
          notes.push({ id: s.id, text: `${people[p].name} and ${people[q].name} swap sides across the cut. Keep the camera on one side of them.` });
          break pairs;
        }
      }
    const a = list[i - 2];
    const z = list[i - 3];
    if (a && z && [z, a, b].every((k) => Math.abs(k.dur - s.dur) < 0.12)) notes.push({ id: s.id, text: "Four shots of the same length in a row. Hold one or shorten one." });
  });
  return notes;
}
