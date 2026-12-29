// Who and what a sentence needs on stage. "A robot jumps over a crate" on an empty stage brings the robot, the
// crate, and room to jump. Nothing that is already there is added twice.
import type { Vec3 } from "@/lib/types";
import { makeElement } from "./make";
import type { AnimDoc, AnimElement } from "./types";

type Preset = { name: string; words: string; make: Partial<AnimElement> };
export const PEOPLE: Preset[] = [
  { name: "Average", words: "person|man|guy|actor|character|someone|he|she|they", make: { build: "average", height: 1.7, color: "#e0a07a", accent: "#3b78c4", hair: "tuft" } },
  { name: "Slim", words: "woman|girl|dancer|teenager|ninja|thief", make: { build: "slim", height: 1.8, color: "#c98a63", accent: "#8b6cf6", hair: "long" } },
  { name: "Big", words: "giant|monster|ogre|bouncer|wrestler|boxer|brute|warrior|big guy", make: { build: "stocky", height: 1.9, color: "#d98a5b", accent: "#e4532f", cloth: "skirt" } },
  { name: "Child", words: "child|kid|boy|toddler", make: { build: "average", height: 1.1, color: "#efb48e", accent: "#ffb020", hair: "tuft" } },
  { name: "Hero", words: "hero|heroine|superhero|knight|king|wizard", make: { build: "stocky", height: 1.85, color: "#5b7fd6", accent: "#d8362f", hair: "none", cloth: "cape" } },
  { name: "Robot", words: "robot|android|machine", make: { build: "stocky", height: 1.6, color: "#aab4bd", accent: "#16b8a6", hair: "none", cloth: "none" } },
];
export const OBJECTS: Preset[] = [
  { name: "Ball", words: "ball|football|basketball|rock|stone", make: { shape: "sphere", size: [0.3, 0.3, 0.3], color: "#ff7a59" } },
  { name: "Shuttlecock", words: "shuttlecock|birdie", make: { shape: "cone", size: [0.12, 0.13, 0.12], color: "#f7f4ea" } },
  { name: "Crate", words: "crate|box|block", make: { shape: "box", size: [0.7, 0.7, 0.7], color: "#b98a56" } },
  { name: "Seat", words: "seat|chair|stool|bench", make: { shape: "box", size: [0.6, 0.42, 0.5], color: "#7a5c43" } },
  { name: "Table", words: "table|desk|counter", make: { shape: "box", size: [1.4, 0.75, 0.8], color: "#9c7350" } },
  { name: "Wall", words: "wall|door", make: { shape: "box", size: [4, 2.6, 0.15], color: "#d9d4c5" } },
  { name: "Tree", words: "tree|palm", make: { shape: "tree", size: [0.6, 7, 0.6], color: "#a98f7a" } },
  { name: "Post", words: "post|pole|pillar|column", make: { shape: "cylinder", size: [0.2, 2.5, 0.2], color: "#7d8790" } },
  { name: "Cone", words: "cone", make: { shape: "cone", size: [0.4, 0.6, 0.4], color: "#ff8a1f" } },
  { name: "Car", words: "car|van|taxi|truck", make: { shape: "car", size: [1.8, 1.4, 4], color: "#3ba7f5" } },
];

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
/** The words of a list that a text uses, in the order it uses them, each with the word itself. */
const found = (list: Preset[], text: string) =>
  list
    .flatMap((p) => {
      const m = text.match(new RegExp(`\\b(${p.words})\\b`, "i"));
      return m ? [{ p, word: m[1].toLowerCase(), at: m.index! }] : [];
    })
    .sort((a, b) => a.at - b.at);

/** Turned three quarters away from the camera, so an action is seen from the side. */
const FACING = 65;

/** New elements for these words. Empty when everything they name is already on stage. */
export function castFor(text: string, doc: Pick<AnimDoc, "elements">): AnimElement[] {
  const out: AnimElement[] = [];
  const has = (name: string) => [...doc.elements, ...out].some((e) => new RegExp(`\\b${e.name.replace(/ \d+$/, "").replace(/[^a-z0-9 ]/gi, ".")}\\b`, "i").test(name));
  let who = doc.elements.filter((e) => e.kind === "character");
  // Words in quotes are spoken, not on stage.
  const plain = text.replace(/[“"][^”"]*[”"]/g, " ");
  const people = found(PEOPLE, plain).filter((x) => !/^(he|she|they|someone|character)$/.test(x.word));
  // With somebody there already, only a character called by a word of their own is new.
  for (const { p, word } of people.slice(0, 3)) if (!has(word) && !(who.length && p.name === "Average")) out.push(makeElement({ kind: "character", ...p.make, name: title(word), facing: FACING, pos: [0, 0, 0] }));
  if (!who.length && !out.length) out.push(makeElement({ kind: "character", ...PEOPLE[0].make, name: "Hero", facing: FACING, pos: [0, 0, 0] }));
  // A second character stands opposite the first, looking back.
  const lead = who[0] ?? out[0];
  const ahead = (d: number, side = 0): Vec3 => {
    const a = (lead.facing * Math.PI) / 180;
    const r = (v: number) => Math.round(v * 100) / 100;
    return [r(lead.pos[0] + Math.sin(a) * d + Math.cos(a) * side), 0, r(lead.pos[2] + Math.cos(a) * d - Math.sin(a) * side)];
  };
  out.filter((e) => e !== lead).forEach((e, i) => Object.assign(e, { pos: ahead(2 + i, i * 0.9), facing: lead.facing - 180 }));
  who = [...who, ...out];
  const jumps = /\b(?:jump|leap|vault|hop|dive|flip)/i.test(plain);
  let far = 0;
  for (const { p, word } of found(OBJECTS, plain)) {
    if (has(word)) continue;
    const size = p.make.size!;
    const e = makeElement({ kind: "prop", ...p.make, name: title(word), facing: p.make.shape === "car" ? 0 : lead.facing });
    if (p.make.shape === "sphere" && /\b(?:throw|toss|hurl|pitch|drop|carr|hold)/i.test(plain)) e.attach = { to: lead.id, ball: "handR" };
    else e.pos = ahead((p.make.shape === "sphere" ? 0.8 : jumps ? 1.4 : 1.1) + size[2] / 2 + far);
    far += 1;
    out.push(e);
  }
  return out;
}
