// Which sound an action makes, when it is heard inside the action, and what a place sounds like. Words come first (the
// script may name its own sound); otherwise the move itself says.
import { sayFor } from "@/lib/beats/direct";
import { compile, phases, type Compiled } from "@/lib/beats/engine";
import { moveOf } from "@/lib/beats/moves";
import type { AnimDoc, AudioClip, Beat } from "@/lib/beats/types";
import { uid } from "@/lib/utils";
import { settle } from "./film";
import type { FoleyId } from "./foley";
export { foleyFor } from "./foley-words";

const PLACES: [RegExp, FoleyId, string][] = [
  [/rain|storm/, "rain", "Steady rain"],
  [/beach|sea|ocean|shore|harbou?r|\bship\b|river|lake/, "waves", "Slow waves"],
  [/night|graveyard|swamp/, "night", "Crickets at night"],
  [/forest|jungle|woods|park|garden|farm|meadow|village|field/, "birds", "Birds and light wind in the leaves"],
  [/space|station|lab|factory|engine room|server/, "hum", "Low hum of machines"],
  [/street|city|road|rooftop|alley|bridge|bus|parking|town/, "city", "Distant traffic"],
  [/desert|mountain|cliff|cave|snow|tundra|canyon/, "wind", "Wind"],
  [/market|stadium|arena|bar|cafe|restaurant|party|concert|mall|station/, "crowd", "People talking in the background"],
];
/** What a place sounds like when nothing happens. */
export function placeSound(words: string): { text: string; builtin: FoleyId } {
  const hit = PLACES.find(([re]) => re.test(words.toLowerCase()));
  return hit ? { text: hit[2], builtin: hit[1] } : { text: "Quiet room tone", builtin: "room" };
}

const GROUND: [RegExp, string][] = [[/forest|woods|jungle|park|garden/, "dry leaves"], [/beach|desert/, "sand"], [/snow|ice/, "snow"], [/street|city|road|rooftop|alley|parking/, "concrete"], [/ship|house|room|kitchen|cabin|hall|library|cafe|bar|school/, "a wooden floor"], [/lab|station|hospital|office/, "a hard floor"], [/cave|castle|mountain/, "stone"]];
export const groundOf = (place: string) => GROUND.find(([re]) => re.test(place.toLowerCase()))?.[1];

type Heard = { text: string; builtin: FoleyId; at: number; dur: number; volume?: number };
const r = (n: number) => Math.round(n * 100) / 100;

/** Seconds between two footfalls. */
export const STRIDE: Record<string, number> = { walk: 0.5, run: 0.29, sneak: 0.75 };

/** The sounds of one action, timed inside it. `ground` is what is underfoot. */
export function soundsOf(b: Beat, c?: Compiled, ground = "", weight = b.weight): Heard[] {
  const m = moveOf(b.move);
  const p = phases(b);
  const go = p.antic;
  const done = p.antic + p.action;
  const heavy = weight > 0.66 ? "Heavy " : weight < 0.34 ? "Light " : "";
  const on = ground ? ` on ${ground}` : "";
  const say = (s: string) => s[0].toUpperCase() + s.slice(1).toLowerCase();
  if (m.region === "voice" || m.region === "head") return [];
  if (m.gait) return [{ text: say(`${heavy}${m.gait === "run" ? "running steps" : m.gait === "sneak" ? "careful soft steps" : "footsteps"}${on}`), builtin: m.gait === "sneak" ? "soft" : "steps", at: r(go * 0.6), dur: r(Math.max(0.4, p.dur - go * 0.6 - p.settle * 0.5)), volume: m.gait === "sneak" ? 0.5 : 0.8 }];
  // Where the physics says the body meets the ground is where the thud is.
  const tr = c?.tracks.get(b.el);
  const hits = tr && "impacts" in tr ? tr.impacts.filter((i) => i.t > b.start + go * 0.5 && i.t <= b.start + p.dur + 0.05).sort((x, y) => y.strength - x.strength) : [];
  const land = r(hits[0] ? hits[0].t - b.start : done);
  const thud = (text: string, volume = 0.9): Heard => ({ text: say(`${heavy}${text}${on}`), builtin: "thud", at: land, dur: 0.6, volume });
  const whoosh = (text = "Quick whoosh of air", from = go): Heard => ({ text, builtin: "whoosh", at: r(from), dur: r(Math.max(0.25, Math.min(0.7, p.action))), volume: 0.6 });
  switch (b.move) {
    case "jump": case "leap": case "flip": case "spin-jump":
      return [whoosh(), thud("landing")];
    case "knocked": case "fall":
      return [whoosh("Body flying through the air"), thud("body falling")];
    case "punch":
      return [whoosh("Fist swing"), { text: "Punch landing", builtin: "hit", at: r(go + p.action * 0.8), dur: 0.45 }];
    case "kick":
      return [whoosh("Leg swing"), { text: "Kick landing", builtin: "hit", at: r(go + p.action * 0.75), dur: 0.45 }];
    case "slam":
      return [whoosh("Arms coming down"), { text: say(`${heavy}slam`), builtin: "crash", at: land, dur: 1 }];
    case "stomp":
      return [thud("stomp", 1)];
    case "throw": case "toss":
      return [whoosh("Something thrown")];
    case "catch":
      return [{ text: "Catch in the hands", builtin: "slap", at: r(go + p.action * 0.7), dur: 0.3 }];
    case "dodge": case "lunge":
      return [whoosh("Fast move of clothes and air")];
    case "push":
      return [{ text: say(`something heavy scraping${on}`), builtin: "scrape", at: r(go), dur: r(Math.max(0.5, p.action + p.settle * 0.3)) }];
    case "slide":
      return [{ text: "Sliding down", builtin: "scrape", at: r(go), dur: r(Math.max(0.3, p.action)) }, thud("landing")];
    case "sit": case "rise": case "kneel": case "kneel-both": case "crouch": case "pick":
      return [{ text: b.move === "sit" ? "Clothes rustle, the seat takes the weight" : "Rustle of clothes", builtin: b.move === "sit" ? "creak" : "cloth", at: r(go + p.action * 0.4), dur: 0.6, volume: 0.5 }];
    case "cheer":
      return [{ text: "Happy cheer", builtin: "cheer", at: r(go), dur: r(Math.max(0.8, p.dur - go)) }];
    case "prop-bounce":
      return [{ text: "Bouncing, slower and slower", builtin: "bounce", at: r(p.action * 0.2), dur: r(p.action) }];
    case "prop-roll":
      return [{ text: "Rolling along the floor", builtin: "roll", at: r(go), dur: r(p.action + p.settle * 0.5) }];
    case "prop-move":
      return /car|van|truck|taxi|bus|bike/i.test(b.text) ? [{ text: "Car driving past", builtin: "engine", at: 0, dur: r(p.dur) }] : [];
    case "prop-toss":
      return [whoosh()];
    default:
      return [];
  }
}

export const soundClip = (h: Heard, b: Beat, auto = true): AudioClip => ({ id: uid("au"), kind: "effect", text: h.text, at: h.at, dur: h.dur, tie: b.id, builtin: h.builtin, volume: h.volume ?? 0.8, ...(auto ? { auto: true } : {}) });

/**
 * After any change to a scene: what an action sounds like goes, stretches and changes with the action, and a line keeps
 * its voice. New actions bring their sounds along.
 */
export function keepSound(before: AnimDoc, now: AnimDoc, place = ""): AnimDoc {
  const after = settle(before, now);
  const was = new Map(before.beats.map((b) => [b.id, b]));
  const fresh = after.beats.filter((b) => was.get(b.id)?.move !== b.move);
  const said = after.beats.filter((b) => b.speech && was.get(b.id)?.speech?.line !== b.speech.line);
  if (!fresh.length && !said.length) return after;
  const ids = new Set(fresh.map((b) => b.id));
  let audio = (after.audio ?? []).filter((a) => !(a.tie && ids.has(a.tie) && a.kind === "effect" && a.auto && !a.url));
  const c = fresh.length ? compile(after) : undefined;
  for (const b of fresh) if (!audio.some((a) => a.tie === b.id && a.kind === "effect")) audio.push(...soundsOf(b, c, groundOf(place)).map((h) => soundClip(h, b)));
  for (const b of said) {
    const line = b.speech!.line.trim();
    const have = audio.find((a) => a.tie === b.id && a.kind === "voice");
    const secs = Math.round((line ? sayFor(line) : 0) * 100) / 100;
    if (!line) audio = audio.filter((a) => a !== have);
    else if (!have) audio.push({ id: uid("au"), kind: "voice", text: line, who: b.el, at: phases(b).antic, dur: Math.min(secs, Math.max(0.3, b.dur - phases(b).antic)), tie: b.id, volume: 1, auto: true });
    // Other words need another recording.
    else if (have.text !== line) audio = audio.map((a) => (a === have ? { ...a, text: line, url: undefined, dur: secs } : a));
  }
  return { ...after, audio };
}
