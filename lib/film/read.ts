// The script reader that needs no AI: takes the person's own words apart into scenes, and each scene into beats of what
// is seen and what is heard. It never makes anything up. What it cannot place stays as an action, word for word.
import { PEOPLE } from "@/lib/beats/cast";
import { MOVES } from "@/lib/beats/moves";
import type { Pace } from "./types";

export interface ReadBeat {
  action: string;
  who: string[];
  sound: string;
  lines: { who: string; text: string; delivery: string }[];
  shot: string;
}
export interface ReadScene {
  name: string;
  place: string;
  summary: string;
  pace: Pace;
  beats: ReadBeat[];
}
export interface ReadStory {
  title: string;
  scenes: ReadScene[];
  characters: { name: string; description: string }[];
  places: { name: string; description: string }[];
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const PLACE_NOUNS = "space station|train station|bus stop|police station|fire station|coffee shop|living room|parking lot|swimming pool|grocery store|forest|jungle|woods|street|road|alley|kitchen|bedroom|bathroom|room|beach|sea|ocean|rooftop|roof|city|town|village|cafe|restaurant|bar|park|playground|school|classroom|office|house|home|apartment|castle|palace|cave|desert|mountain|cliff|river|lake|garden|market|bridge|spaceship|ship|boat|laboratory|lab|farm|field|stadium|arena|gym|library|hospital|museum|theater|theatre|warehouse|factory|garage|basement|attic|hallway|corridor|temple|church|graveyard|dungeon|harbour|harbor|dock|airport|train|subway|moon|island|shop|store|hotel|studio|court|barn|yard|porch|stage|tower|tunnel|snowfield|canyon|swamp";
const PLACE = new RegExp(`\\b(?:in|inside|into|at|on|onto|through|across|over|around|along|near|outside|to|under|down|behind|from)\\s+(?:the|a|an|his|her|their|its|this|that|some)?\\s*((?:[a-z'-]+\\s+){0,2}?(?:${PLACE_NOUNS}))\\b`, "i");
const PEOPLE_WORDS = PEOPLE.flatMap((p) => p.words.split("|")).filter((w) => !/^(?:he|she|they|someone|character|person)$/.test(w));
const ROLES = [...PEOPLE_WORDS, "grandma", "grandmother", "grandpa", "grandfather", "mother", "father", "mum", "mom", "dad", "sister", "brother", "teacher", "doctor", "nurse", "chef", "cook", "waiter", "waitress", "courier", "driver", "pilot", "captain", "pirate", "sailor", "soldier", "guard", "officer", "policeman", "detective", "spy", "farmer", "fisherman", "old man", "old woman", "young man", "young woman", "villain", "alien", "ghost", "witch", "queen", "prince", "princess", "dragon", "dog", "cat", "bear", "fox", "wolf", "rabbit", "bird", "monkey", "lion", "tiger", "elephant", "mouse", "puppy", "kitten", "horse", "astronaut", "janitor", "artist", "painter", "singer", "drummer", "skater", "runner", "student", "scientist", "inventor", "baker", "merchant", "shopkeeper", "stranger", "neighbour", "neighbor", "baby"];
const ROLE = new RegExp(`\\b(?:the|a|an|another|his|her|their|two|one)\\s+((?:[a-z-]+\\s+){0,2}?(${ROLES.sort((a, b) => b.length - a.length).join("|")}))s?\\b(?!\\s+(?:${ROLES.join("|")})\\b)(?!'s\\s+(?:house|room))`, "gi");
const forms = (v: string) => {
  const w = v.split(" ")[0];
  const e = w.replace(/e$/, "");
  return `${w}|${w}s|${w}es|${e}ing|${e}ed|${w}${w.at(-1)}(?:ing|ed)`;
};
const VERB = `(?:${[...new Set([...MOVES.flatMap((m) => m.verbs.map(forms)), "is|was|has|had|opens?|closes?|holds?|smiles?|laughs?|cries|cry|sees?|finds?|steps?|comes?|goes|gets?|gives?|takes?|makes?|starts?|stops?|tries|wants?|hears?|stares?|freezes|wakes?|eats?|drinks?|plays?|leaves?|arrives?|says?|asks?|shouts?|whispers?|replies|answers?|mutters?|yells?|sighs?|stumbles?|charges?|grins?|nods?|shakes?|reaches|works?|follows?|flies|lands?|appears?|disappears?|bursts?|rolls?|swings?|climbs?|hides?|breathes?|realises?|realizes?|remembers?|and"])].join("|")})`;
const COMMON = new Set("the a an and but then he she they it his her their its we you i in on at as when while after before suddenly finally later meanwhile outside inside everyone everything nobody nothing somebody someone this that there these those one two three all both each his with without from into onto over under now soon next first last again still just only even once where what who why how if so because until slowly quickly scene cut int ext close wide medium shot camera night day morning evening behind across around through down up back far near between monday tuesday wednesday thursday friday saturday sunday music silence beat title end fade".split(" "));

/** Framing written into the text: it belongs to the camera, not to the action. */
const FRAMING = /\b(?:(?:extreme |medium )?close[- ]?ups?(?: (?:of|on))?|close on|tight on|wide (?:shot|on)|establishing shot|medium shot|full shot|two[- ]shot|over(?:[- ]the)?[- ]shoulder(?: shot)?|(?:low|high)[- ]angle(?: shot)?|(?:slow )?push(?:es)?[- ]in(?: on)?|pull(?:s)?[- ]back(?: from)?|tracking shot|aerial shot|drone shot|pov(?: shot)?|(?:the )?camera [^.,;]+)\b:?/gi;
const NEW_SCENE = /^(?:meanwhile|later(?: that)?|the next (?:day|morning|night)|that (?:night|evening|morning)|back (?:at|in|on|home)|cut to|hours later|days later|years later|elsewhere|at (?:dawn|dusk|sunrise|sunset|night|midnight))\b/i;
const FAST = /\b(?:runs?|running|chas\w+|sprints?|races?|fights?|punch\w*|kicks?|explo\w+|crash\w*|dodg\w+|jumps?|leaps?|escap\w+|slams?|smash\w*|suddenly|dash\w*|flees?|attacks?|charges?)\b/gi;
const SLOW = /\b(?:slowly|quiet\w*|calm\w*|gentl\w+|stares?|sits?|sighs?|alone|wanders?|strolls?|sleeps?|breathes?|remembers?|sunset|sunrise|silent\w*|soft\w*|peaceful\w*|watches)\b/gi;
export const paceOf = (text: string): Pace => {
  const n = Math.max(1, (text.match(/[.!?]/g) ?? []).length);
  const [f, s] = [(text.match(FAST) ?? []).length / n, (text.match(SLOW) ?? []).length / n];
  return f >= 0.5 && f > s ? "fast" : s >= 0.4 && s > f ? "slow" : "steady";
};

/** Characters: names people act under, and roles such as "the old robot". The name used is the shortest that is still theirs alone. */
function peopleIn(text: string): { name: string; description: string }[] {
  const plain = text.replace(/[“"][^”"]*[”"]/g, " ");
  const out = new Map<string, { name: string; description: string; at: number }>();
  const add = (name: string, description: string, at: number) => {
    const key = name.toLowerCase();
    if (!out.has(key)) out.set(key, { name, description, at });
  };
  // A capital in the middle of a sentence is a name; at its start, only with something being done after it.
  for (const m of plain.matchAll(/(^|[.!?:]\s+|\n\s*)?\b([A-Z][a-z]{1,}(?:\s[A-Z][a-z]+)?)\b(?=(\s+\w+)?)/g)) {
    const word = m[2];
    const first = word.split(" ")[0].toLowerCase();
    if (COMMON.has(first) || new RegExp(`^(?:${PLACE_NOUNS})$`, "i").test(word)) continue;
    const starts = m[1] !== undefined || m.index === 0;
    const rest = plain.slice(m.index! + m[0].length);
    if (starts ? new RegExp(`^(?:,[^,]{3,60},)?\\s+(?:\\w+ly\\s+)?${VERB}\\b`, "i").test(rest) : !/\b(?:in|at|to|from|of|near|on)\s+$/i.test(plain.slice(0, m.index! + (m[1]?.length ?? 0)))) {
      const about = rest.match(/^,\s*((?:an?|the)\s[^,.]{3,80}),/)?.[1] ?? rest.match(/^\s+is\s+(an?\s[^,.]{3,80})/)?.[1] ?? "";
      add(word, about && cap(about), m.index!);
    }
  }
  // "A giant bear named Bo" is Bo.
  for (const m of plain.matchAll(/\b(?:[Aa]n?|[Tt]he|[Hh]is|[Hh]er)\s+((?:[a-z'-]+\s+){0,3}[a-z'-]+)\s+(?:named|called)\s+([A-Z][a-z]+)/g)) {
    const about = cap(m[1]);
    const n = out.get(m[2].toLowerCase());
    if (n) n.description ||= about;
    else add(m[2], about, m.index!);
  }
  const named = [...out.values()];
  for (const m of plain.matchAll(ROLE)) {
    const noun = m[2].toLowerCase();
    // "Mia, a young girl" is Mia.
    if (named.some((n) => n.description.toLowerCase().includes(noun)) || [...out.keys()].some((k) => k === noun)) continue;
    add(cap(noun), cap(m[1].toLowerCase()), m.index!);
  }
  return [...out.values()].sort((a, b) => a.at - b.at).slice(0, 12).map(({ name, description }) => ({ name, description }));
}
const names = (text: string, cast: string[]) => cast.map((n) => ({ n, at: text.search(new RegExp(`\\b${n.replace(/[^\p{L}\p{N} ]/gu, ".")}(?:'s)?\\b`, "iu")) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.n);

const placeIn = (text: string) => {
  const m = text.replace(/[“"][^”"]*[”"]/g, " ").match(PLACE)?.[1];
  if (!m) return "";
  const words = m.trim().split(/\s+/);
  while (words.length > 1 && /^(?:the|a|an|of|and|his|her|their|big|its)$/i.test(words[0])) words.shift();
  return cap(words.join(" ").toLowerCase());
};

const HEAD = /^\s*(?:#+\s*|(?:scene|act|chapter)\s+[\dIVX]+\s*[:.\-–]?\s*|(?=(?:INT|EXT|INT\/EXT|I\/E)[.\s]))(.*)$/i;
function split(text: string): { head: string; body: string }[] {
  const out: { head: string; body: string }[] = [];
  const headed = text.split("\n").some((l) => HEAD.test(l));
  for (const part of text.split(headed ? /\n/ : /\n\s*\n/)) {
    const line = part.trim();
    if (!line) continue;
    const h = headed ? line.match(HEAD) : null;
    if (h) {
      // "Scene 1: The robot walks in." is a scene and its first sentence at once.
      const rest = h[1].trim();
      const sentence = /[.!?]\s*$/.test(rest) || rest.split(/\s+/).length > 9;
      out.push({ head: sentence ? "" : rest || line, body: sentence ? rest : "" });
    } else if (headed && out.length) out.at(-1)!.body += `\n${line}`;
    else {
      // Without headings a paragraph is a scene, and "Later," or "Meanwhile," starts another one. Script-style dialogue stays with what came before.
      if (out.length && /^[A-Z][\w .'-]{0,24}:\s/.test(line)) out.at(-1)!.body += `\n${line}`;
      else
        for (const s of sentences(line)) {
          if (!out.length || s === sentences(line)[0] || NEW_SCENE.test(s)) out.push({ head: "", body: s });
          else out.at(-1)!.body += ` ${s}`;
        }
    }
  }
  return out.filter((x) => x.body.trim() || x.head);
}

/** Full stops inside quotes do not end a sentence. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "“") quoted = true;
    else if (ch === "”") quoted = false;
    else if (ch === '"') quoted = !quoted;
    const end = /[.!?…]/.test(ch) && !quoted && /^[.!?…]*(?:\s|$)/.test(text.slice(i + 1)) && !/\b(?:Mr|Mrs|Ms|Dr|St|INT|EXT)$/i.test(text.slice(0, i));
    const closed = (ch === "”" || (ch === '"' && !quoted)) && /[.!?…]/.test(text[i - 1] ?? "") && /^\s+[A-Z“"]/.test(text.slice(i + 1));
    if (end || closed || ch === "\n") {
      while (end && /[.!?…]/.test(text[i + 1] ?? "")) i++;
      const s = text.slice(from, i + 1).trim();
      if (s) out.push(s);
      from = i + 1;
    }
  }
  const rest = text.slice(from).trim();
  return rest ? [...out, rest] : out;
}

const SAYS = /\b(says?|said|asks?|asked|shouts?|shouted|whispers?|whispered|yells?|yelled|mutters?|replies|replied|answers?|answered|screams?|calls?(?: out)?|sings?|announces?|explains?|begs?|tells?(?: \w+)?)\b/i;
const DELIVERY: [RegExp, string][] = [[/whisper/i, "whispering"], [/shout|yell|scream|call/i, "shouting"], [/mutter/i, "muttering"], [/beg/i, "pleading"], [/sing/i, "singing"], [/ask/i, "asking"]];
const PRONOUN = /^(?:he|she|they|it|his|her|their)\b/i;

function beatsOf(body: string, cast: string[], called: Map<string, string>): ReadBeat[] {
  const out: ReadBeat[] = [];
  let last = "";
  let waiting = "";
  for (const raw of sentences(body)) {
    const spoken = raw.match(/^([A-Z][\w .'-]{0,24}?)\s*(?:\(([^)]*)\))?:\s+(.+)$/);
    const speaker = spoken && cast.find((c) => c.toLowerCase() === spoken[1].trim().toLowerCase());
    if (spoken && speaker) {
      const line = { who: speaker, text: spoken[3].replace(/^[“"]|[”"]$/g, "").trim(), delivery: spoken[2] ?? "" };
      const b = out.at(-1);
      if (b && !b.lines.length) (b.lines.push(line), b.who.includes(speaker) || b.who.push(speaker));
      else out.push({ action: "", who: [speaker], sound: "", lines: [line], shot: "" });
      last = speaker;
      continue;
    }
    const quotes = [...raw.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => m[1].trim());
    const shots: string[] = [];
    let action = raw.replace(/[“"][^”"]+[”"]/g, " ").replace(FRAMING, (m) => (shots.push(m.replace(/:$/, "").trim()), " "));
    const who = names(action, cast);
    const pronoun = who.length ? undefined : raw.match(/^(?:\w+ly,?\s+|then,?\s+)?(he|she)\b/i)?.[1].toLowerCase();
    if (pronoun && !called.has(pronoun) && last && ![...called.values()].includes(last)) called.set(pronoun, last);
    const meant = (pronoun && called.get(pronoun)) || last;
    if (!who.length && meant) who.push(meant);
    const delivery = quotes.length ? (DELIVERY.find(([re]) => re.test(action))?.[1] ?? action.match(/\b(\w+ly)\b/)?.[1] ?? "") : "";
    // What is left once the words and "she says" are gone is what she does.
    if (quotes.length) action = action.replace(new RegExp(`(?:\\b(?:and|then)\\s+)?(?:\\b(?:${[...cast.map((c) => `(?:the\\s+)?${c}`), "he", "she", "they", "it"].join("|")})\\s+)?${SAYS.source}(?:\\s+(?:${cast.map((c) => `(?:the\\s+)?${c}`).join("|") || "nobody"})\\b)?`, "gi"), " ");
    action = action.replace(/\s+/g, " ").replace(/\s+([.,!?])/g, "$1").replace(/^[\s,:;.!?-]+|[\s,:;-]+$/g, "").replace(/,\s*\.$/, ".").trim();
    if (!/[a-z]{3,}/i.test(action) || (quotes.length && action.split(/\s+/).length < 2 && !who.length)) action = "";
    if (shots.length && !quotes.length && (action.split(/\s+/).length < 5 || !new RegExp(`\\b${VERB}\\b`, "i").test(action))) {
      // "Close up on her face." is all camera.
      const note = raw.replace(/[.\s]+$/, "");
      if (out.length) out.at(-1)!.shot = [out.at(-1)!.shot, note].filter(Boolean).join(", ");
      else waiting = note;
      continue;
    }
    if (waiting) (shots.unshift(waiting), (waiting = ""));
    const lines = quotes.map((text) => ({ who: who[0] ?? cast[0] ?? "", text: text.replace(/,$/, "."), delivery }));
    // A bare line belongs to the moment before it, when that moment has nobody speaking yet.
    const b = out.at(-1);
    if (!action && lines.length && b && !b.lines.length && b.who[0] === who[0]) b.lines.push(...lines);
    else if (action || lines.length) out.push({ action: cap(action), who: who.slice(0, 4), sound: soundIn(action), lines, shot: shots.join(", ") });
    else if (shots.length && out.length) out.at(-1)!.shot = [out.at(-1)!.shot, ...shots].filter(Boolean).join(", ");
    if (who[0]) last = who[0];
  }
  return out;
}

/** The sound the words themselves speak of. Everything else is worked out from the move when the scene is laid out. */
function soundIn(action: string): string {
  const heard = action.match(/\b(?:sound of|hears?|we hear)\s+([^.,;]{3,60})/i)?.[1];
  return heard ? cap(heard.replace(/\s+and\s.*$/, "")) : "";
}

/** `brought`: people who are in the film already. They are recognised by name, whatever they are called. */
export function readStory(text: string, brought: string[] = []): ReadStory {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  const has = (name: string, inside: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[^\p{L}\p{N} ]/gu, ".")}(?![\\p{L}\\p{N}])`, "iu").test(inside);
  const cameUp = brought.filter((n) => n.trim() && has(n, clean));
  // "Captain Ama" is one person, not a captain and an Ama.
  const characters = [...cameUp.map((name) => ({ name, description: "" })), ...peopleIn(clean).filter((c) => !cameUp.some((n) => has(c.name, n)))];
  // Names above their lines count as people too.
  for (const m of clean.matchAll(/^([A-Z][\w'-]*(?: [A-Z][\w'-]*)?)(?:\s*\([^)]*\))?:\s/gm)) {
    const name = m[1] === m[1].toUpperCase() ? cap(m[1].toLowerCase()) : m[1];
    if (!/^(?:scene|act|int|ext|title|chapter)$/i.test(name) && !characters.some((c) => c.name.toLowerCase() === name.toLowerCase())) characters.push({ name, description: "" });
  }
  const cast = characters.map((c) => c.name);
  const places = new Map<string, { name: string; description: string }>();
  let place = "";
  // Who "she" and "he" are, from the first time each is used.
  const called = new Map<string, string>();
  const scenes = split(clean).map(({ head, body }, i): ReadScene => {
    const slug = head.match(/^(?:INT|EXT|INT\/EXT|I\/E)[.\s]+(.+?)(?:\s*[-–]\s*(.+))?$/i);
    const found = slug ? cap(slug[1].toLowerCase()) : placeIn(`${head}. ${body}`) || (head && new RegExp(`\\b(?:${PLACE_NOUNS})\\b`, "i").test(head) ? cap(head.replace(/^(?:the|a)\s+/i, "")) : "");
    place = found || place || "Open stage";
    const key = place.toLowerCase();
    if (!places.has(key)) places.set(key, { name: place, description: [place, slug?.[2]?.toLowerCase()].filter(Boolean).join(", ") });
    const beats = beatsOf(body, cast, called);
    const first = sentences(body)[0] ?? "";
    return { name: head && !slug ? cap(head) : nameFor(beats, place, i), place, summary: first.length > 140 ? `${first.slice(0, 138)}…` : first, pace: paceOf(body), beats };
  });
  // "INT. KITCHEN - DAY" says where, not what the film is called.
  const top = clean.split("\n").find((l) => l.trim() && !/^\s*(?:INT|EXT|I\/E)[.\s/]/i.test(l)) ?? "";
  const line = sentences(top.replace(HEAD, "$1"))[0] ?? "";
  const known = characters.slice(0, 2).map((c) => c.name).join(" and ");
  const title = line.split(/\s+/).length > 7 && known ? known : line.replace(/[“”".!?]/g, "").split(/\s+/).slice(0, 7).join(" ").replace(/(?:\s+(?:a|an|the|to|into|in|on|at|of|and|with|from|for|his|her|their|through|across|over))+$/i, "");
  // Somebody has to be on stage: a pronoun story is about one nameless hero.
  if (!characters.length && /\b(?:he|she|they|someone|person|people|man|woman)\b/i.test(clean)) characters.push({ name: brought[0] ?? "Hero", description: "" });
  if (!cast.length && characters[0]) for (const s of scenes) for (const b of s.beats) if (!b.who.length && PRONOUN.test(b.action)) b.who = [characters[0].name];
  return { title: cap(title), scenes, characters, places: [...places.values()] };
}

/** "The chase", "At the harbour": a scene is called after what it is, short enough for a card. */
function nameFor(beats: ReadBeat[], place: string, i: number): string {
  const text = beats.map((b) => b.action).join(" ");
  const what = /\bchas/i.test(text) ? "The chase" : /\b(?:fight|punch|attack)/i.test(text) ? "The fight" : /\bescap/i.test(text) ? "The escape" : "";
  return what || (place && place !== "Open stage" ? cap(place) : `Scene ${i + 1}`);
}
