// What a character wears, from their words or from their picture, so that the 3D body tells the same person apart: skin,
// hair, the colours of the clothes and the one thing everybody remembers (a cap, a visor, braids).
import type { Wear } from "../beats/types";
import type { Character, Environment } from "../types";
import { furnish } from "./kit";

export const COLOURS: [RegExp, string][] = [
  [/^dark$/, "#2f3540"], [/navy/, "#26386b"], [/sky blue|light blue/, "#7cc4f0"], [/teal|turquoise|cyan/, "#17a8a0"], [/blue/, "#2f6fd0"], [/dark green/, "#1f6b3f"], [/lime/, "#9bd136"], [/green/, "#2f9d55"], [/yellow|gold(?:en)?/, "#f5c22e"], [/orange/, "#f2812c"], [/maroon|burgundy/, "#7d2436"], [/red|crimson|scarlet/, "#d9352f"], [/pink|magenta/, "#ef6aa8"], [/purple|violet/, "#7d53c4"], [/blonde?/, "#e8bf62"], [/ginger|auburn/, "#b5562b"], [/brown/, "#7a4d30"], [/beige|cream|tan/, "#e0cba4"], [/black/, "#24211f"], [/white|silver/, "#eceae4"], [/gr[ae]y/, "#8d949c"],
];
const NAMES = "dark(?= (?:jacket|coat|suit|shirt|top|hoodie|dress))|navy|sky blue|light blue|dark green|teal|turquoise|cyan|blue|green|lime|yellow|golden|gold|orange|maroon|burgundy|crimson|scarlet|red|pink|magenta|purple|violet|blonde|blond|ginger|auburn|brown|beige|cream|tan|black|white|silver|grey|gray";
const hexOf = (w: string) => COLOURS.find(([re]) => re.test(w))?.[1];
/** The colour said just before a thing: "a glowing red visor", "long black braids". The words are used up. */
function take(text: { w: string }, thing: string): string | null | undefined {
  const m = text.w.match(new RegExp(`(?:\\b(${NAMES})\\b[\\w\\s-]{0,18}?)?\\b(?:${thing})\\b`));
  if (!m) return undefined;
  // "blue suit and red cap": only the colour nearest to the thing is its own.
  const own = m[0].match(new RegExp(`\\b(${NAMES})\\b(?!.*\\b(?:${NAMES})\\b)`));
  const at = own ? m.index! + own.index! : m.index!;
  text.w = `${text.w.slice(0, at)} ${text.w.slice(m.index! + m[0].length)}`;
  return own ? hexOf(own[1])! : null;
}
export const SKINS = ["#e0a07a", "#a86b4a", "#f0c3a0", "#7c4a33", "#c98a63"];

export function wearFromWords(words: string, skin = SKINS[0]): Wear | undefined {
  const text = { w: words.toLowerCase() };
  const said = new RegExp(`\\b(?:${NAMES})\\b|\\bbald\\b`).test(text.w);
  if (!said) return undefined;
  const tone = text.w.match(/\b(very dark|dark|deep brown|brown|black|light|pale|fair|white|olive|tan)[\s-]skin/)?.[1];
  if (tone) text.w = text.w.replace(/\b[\w\s]{0,12}[\s-]skin\w*/, " ");
  const bald = /\bbald\b/.test(text.w);
  const braids = take(text, "braids?|cornrows|dreadlocks|locs");
  const afro = braids === undefined ? take(text, "afro") : undefined;
  const bun = take(text, "(?:hair )?bun");
  const long = take(text, "long (?:\\w+ )?hair|ponytail");
  const hair = take(text, "hair");
  const cap = take(text, "cap|baseball cap|beanie|hat");
  const visor = take(text, "visor|goggles|shades|sunglasses|glasses");
  const gloves = take(text, "gloves");
  const cape = take(text, "cape|cloak");
  const shoes = take(text, "shoes|boots|sneakers|trainers");
  const bottom = take(text, "trousers|shorts|jeans|pants|skirt|leggings");
  const vest = /\b(?:vest|singlet|sleeveless|tank top)\b/.test(text.w);
  const rest = [...text.w.matchAll(new RegExp(`\\b(${NAMES})\\b`, "g"))].map((m) => hexOf(m[1])!);
  const top = rest[0] ?? "#8d949c";
  const suit = /\b(?:suit|jumpsuit|overalls?|tracksuit|uniform)\b/.test(text.w);
  const pick = (v: string | null | undefined, plain: string) => (v === undefined ? undefined : (v ?? plain));
  return {
    skin: tone ? (/very dark/.test(tone) ? "#4e2f22" : /dark|brown|black/.test(tone) ? "#7c4a33" : /olive|tan/.test(tone) ? "#c98a63" : "#f0c3a0") : skin,
    hair: { style: bald ? "bald" : braids !== undefined ? "braids" : afro !== undefined ? "afro" : bun !== undefined ? "bun" : long !== undefined ? "long" : "short", color: braids ?? afro ?? bun ?? long ?? hair ?? "#24201e" },
    top, ...(rest[1] && rest[1] !== top ? { trim: rest[1] } : {}),
    bottom: pick(bottom, "#3d4a5c") ?? (suit || !vest ? top : "#3d4a5c"),
    shoes: pick(shoes, "#eceae4") ?? rest[1] ?? "#eceae4",
    ...(vest ? { sleeveless: true } : {}), ...(cap !== undefined ? { cap: cap ?? "#d9352f" } : {}), ...(visor !== undefined ? { visor: visor ?? "#2b3340" } : {}), ...(gloves !== undefined ? { gloves: gloves ?? "#eceae4" } : {}), ...(cape !== undefined ? { cape: cape ?? "#d9352f" } : {}),
  };
}

const worn = new WeakMap<Character, Wear | null>();
/** How a character looks in 3D: matched to their picture when it was, otherwise from their words. */
export function wearOf(c: Character | undefined, n = 0): Wear | undefined {
  if (!c) return undefined;
  if (c.wear) return c.wear;
  if (c.blockout?.kind === "robot") return undefined;
  if (!worn.has(c)) worn.set(c, wearFromWords([c.appearance || c.description, c.clothes ?? "", c.appearance || c.description ? "" : c.prompt].join(". "), SKINS[(c.tone ?? n) % SKINS.length]) ?? null);
  return worn.get(c) ?? undefined;
}
const built = new WeakMap<Environment, Environment>();
/** A place with its set: as it was matched or built, or put together from its words. */
export function placeWithSet(e: Environment): Environment;
export function placeWithSet(e: Environment | undefined): Environment | undefined;
export function placeWithSet(e: Environment | undefined): Environment | undefined {
  if (!e) return undefined;
  if (!built.has(e)) built.set(e, furnish(e));
  return built.get(e);
}
