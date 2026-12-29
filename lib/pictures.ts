// The two pictures the app draws for the user: a character sheet, and a finished opening frame drawn over the block-out.
import { api } from "./api";
import { segmentReferences, type PromptRef } from "./render";
import { choice } from "./ai-choice";
import type { BoardAsk } from "./film/board";
import type { Character, Environment, Project, RenderSegment } from "./types";
import { mapPerson, mapPlace, type PersonAI, type PlaceAI } from "./world/match";
import { useCreditsStore } from "./use-credits";
import { mainPicture, SHEET, sheetPicture } from "./world";

type Drawn = { url: string; offline: boolean };

/** The model that was chosen, when this server has it. Nano Banana otherwise: it keeps a person the same across pictures. */
const provider = () => {
  const { images } = useCreditsStore.getState();
  return images[choice().image] ? choice().image : images["nano-banana"] ? "nano-banana" : "auto";
};
export const canDraw = () => Object.values(useCreditsStore.getState().images).some(Boolean);
export const drawCost = () => {
  const { images, prices } = useCreditsStore.getState();
  const m = provider();
  return !canDraw() ? 0 : m === "nano-banana" ? (prices?.imageNanoBanana ?? 1) : m === "seedream" || (m === "auto" && images.seedream) ? (prices?.imageSeedream ?? 1) : (prices?.imageGpt ?? 2);
};

export const characterPrompt = (c: Character) => [c.prompt || c.appearance || c.description, c.clothes, c.carries && !/^nothing/i.test(c.carries) ? `Carries: ${c.carries}` : ""].filter(Boolean).join(". ");
const styleOf = (p: Project) => (p.style.prompt || p.style.look).slice(0, 2000);

/** A placeholder is never returned: it must not reach a video model. */
async function draw(body: Record<string, unknown>): Promise<string> {
  const r = await api<Drawn>("/api/ai/image", { provider: provider(), ...body });
  if (r.offline) throw new Error("No image model is set up on this server.");
  return r.url;
}

/** Outfit from the front without the head, outfit from behind, and the face close up, in one picture. */
export const drawSheet = (p: Project, c: Character) => draw({ kind: "character", title: c.name.slice(0, 120), prompt: characterPrompt(c).slice(0, 4000), style: styleOf(p), aspect: "landscape", view: SHEET, sourceUrl: mainPicture(c) });

/** The place as one wide picture, empty of people. */
export const placePrompt = (e: Environment) => [e.prompt || e.description || e.name, e.layout, e.landmarks, e.timeOfDay, e.lighting].filter(Boolean).join(". ").slice(0, 3800);
export const drawPlace = (p: Project, e: Environment) => draw({ kind: "environment", title: e.name.slice(0, 120), prompt: placePrompt(e), style: styleOf(p), aspect: "landscape", view: "Wide view" });

const openingRefs = (p: Project, s: RenderSegment): PromptRef[] => segmentReferences(p, s).slice(0, 5);
/** Changes when the block-out's first frame, or a picture it is drawn from, changes. */
export const openingKey = (p: Project, s: RenderSegment) => [s.frameUrl, ...openingRefs(p, s).map((r) => r.url), styleOf(p)].join("|");
export const openingReady = (p: Project, s: RenderSegment) => !!s.openingUrl && !!s.frameUrl && s.openingKey === openingKey(p, s);

/** The block-out's first frame, drawn over with the real characters, place and style. */
export function drawOpening(p: Project, s: RenderSegment): Promise<string> {
  const refs = openingRefs(p, s);
  const beat = p.timeline.beats.find((b) => b.id === s.beatId);
  const env = p.environments.find((e) => e.id === beat?.environmentId);
  const who = refs.map((r, i) => `Picture ${i + 2} is ${r.kind === "character" ? `${r.label}'s character sheet` : r.kind === "set" ? "the place" : "the style"}.`).join(" ");
  const cast = p.characters.filter((c) => refs.some((r) => r.kind === "character" && r.label === c.name)).map((c) => `${c.name}: ${characterPrompt(c)}`);
  return draw({
    kind: "frame",
    title: "Opening frame",
    prompt: [who, env ? `Place: ${env.name}. ${env.description} ${env.lighting}` : "", ...cast].filter(Boolean).join("\n").slice(0, 3200),
    style: styleOf(p),
    aspect: p.aspect === "9:16" ? "tall" : p.aspect === "1:1" ? "square" : "wide",
    sourceUrl: s.frameUrl,
    refs: refs.map((r) => r.url),
  });
}

/** One storyboard frame, painted over a still of the animatic. */
export const drawBoard = (p: Project, still: string, ask: BoardAsk) =>
  draw({ kind: "board", title: "Storyboard frame", prompt: ask.prompt, style: styleOf(p) || "Finished stylised 3D feature animation still.", aspect: p.aspect === "9:16" ? "tall" : p.aspect === "1:1" ? "square" : "wide", sourceUrl: still, refs: ask.pictures.map((x) => x.url).filter((u) => u.length <= 500) });
/** Nano Banana takes more reference pictures than the others. */
export const boardPictures = () => (provider() === "nano-banana" ? 7 : 4);

/* ───────────── the 3D matched to the pictures ───────────── */

type Card = Character | Environment;
const isPlace = (x: Card): x is Environment => "objects" in x;
const pictureOf = (x: Card) => (isPlace(x) ? mainPicture(x) : (sheetPicture(x) ?? mainPicture(x)));
/** Has a picture its 3D stand-in was not read from yet. */
export const unmatched = (x: Card) => !!pictureOf(x) && x.matched !== pictureOf(x);

/** Looks at the picture and returns what has to change on the card. Null without an AI key. */
export async function matchToPicture(x: Card): Promise<((d: Project) => void) | null> {
  const picture = pictureOf(x);
  if (!picture) return null;
  const r = await api<{ offline: boolean; place?: PlaceAI; person?: PersonAI }>("/api/ai/match", { kind: isPlace(x) ? "place" : "character", name: x.name.slice(0, 120), words: isPlace(x) ? placePrompt(x) : characterPrompt(x).slice(0, 4000), picture });
  if (r.offline) return null;
  if (r.place) {
    const place = r.place;
    return (d) => void (d.environments = d.environments.map((e) => (e.id === x.id ? { ...mapPlace(place, e), matched: picture } : e)));
  }
  const m = mapPerson(r.person!);
  return (d) => {
    const c = d.characters.find((y) => y.id === x.id);
    if (!c) return;
    Object.assign(c, { wear: m.wear, matched: picture });
    Object.assign(c.blockout, { height: m.height, build: m.build });
    // The same body in every scene that is laid out already.
    for (const s of d.film?.scenes ?? []) for (const e of s.anim.elements) if (e.refId === c.id) Object.assign(e, { height: m.height, build: m.build });
  };
}
