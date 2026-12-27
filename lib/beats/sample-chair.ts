// Sample: a chief makes a point from his chair. One body beat of free arcs, drawn from the seated speech of the
// arcs lesson (lib/beats/reference-chair.ts), with the words playing over it. The line is ours, not the film's.
import type { Project, Vec3 } from "@/lib/types";
import { makeBeat, makeElement } from "./make";
import { CHAIR_HEIGHT, CHAIR_OFFSET } from "./reference-chair";
import { palmProject } from "./sample-palm";
import type { AnimDoc, ArcKey } from "./types";

export const CHAIR_SAMPLE_ID = "sample-chair-speech";
export const CHAIR_SAMPLE_VERSION = 1;

const H = CHAIR_HEIGHT;
const DUR = 4.6;
/** Keys at measured seconds. Depth is ours: the lesson shows one flat picture. */
const keys = (...list: [number, ...Vec3][]): ArcKey[] => list.map(([t, ...p]) => ({ t: t / DUR, p }));

export function chairDoc(): AnimDoc {
  const chief = makeElement({ id: "chief", kind: "character", name: "Chief", color: "#e3a57f", accent: "#2f6f73", height: H, build: "stocky", hair: "tuft", cloth: "outfit", pos: [0, 0, 0], facing: 0, pose: "sit-arms" });
  const page = makeElement({ id: "listener", kind: "character", name: "Listener", color: "#f0c3a0", accent: "#8b6cf6", height: 1.6, build: "slim", hair: "long", cloth: "outfit", pos: [-1.75, 0.08, 0], facing: 28, pose: "sit" });
  const box = (id: string, name: string, pos: Vec3, size: Vec3, color: string) => makeElement({ id, kind: "prop", name, shape: "box", pos, size, color });
  return {
    v: 1,
    style: "feature",
    sky: "#e9dcc9",
    floor: "#c9ae8c",
    elements: [
      chief,
      page,
      box("seat", "Seat", [0, 0, -0.3], [1.25, 0.28, 0.85], "#7a5338"),
      box("back", "Chair back", [0, 0, -0.78], [1.45, 2.25, 0.14], "#8a6042"),
      box("arm-r", "Right arm", [-0.76, 0, -0.02], [0.24, 0.51, 0.75], "#6d4930"),
      box("arm-l", "Left arm", [0.76, 0, -0.02], [0.24, 0.51, 0.75], "#6d4930"),
      box("stool", "Stool", [-1.75, 0, -0.15], [0.55, 0.32, 0.5], "#7a5338"),
    ],
    beats: [
      makeBeat(chief.id, "talk", CHAIR_OFFSET, {
        id: "beat-point",
        label: "Makes his point",
        text: "The chief thinks, draws his hand in, swings it out wide on the strong word and lays it down again.",
        dur: DUR,
        antic: { secs: 0.75, text: "The head lifts and the hand is drawn in low across the body." },
        action: "Makes his point: the head scoops down and under, the hand swings out and up in a loop.",
        settle: { secs: 1.2, text: "The hand falls through an arc, bounces a little and rests; the head floats." },
        weight: 0.8,
        driver: "chest",
        force: "The chest leans in on the strong word; the head follows, and the hand last.",
        secondary: { amount: 0, text: "The hand reaches each turn about a sixth of a second after the head." },
        intent: "confident",
        speech: { line: "You want my advice? Take the LONG way home. You'll see more.", energy: 0.7 },
        face: { eyes: "open" },
        free: {
          balls: {
            hips: keys([1.1, 0, 0.29, -0.13], [1.7, -0.04, 0.285, -0.09], [2.7, -0.045, 0.28, -0.09], [4.5, -0.03, 0.285, -0.1]),
            chest: keys([0.65, 0.008, 0.503, -0.12], [1.05, 0, 0.525, -0.14], [1.4, -0.01, 0.505, -0.11], [1.62, -0.09, 0.45, -0.03], [1.86, -0.125, 0.475, -0.02], [2.3, -0.105, 0.495, -0.05], [2.66, -0.14, 0.45, -0.02], [3.1, -0.125, 0.46, -0.03], [4.5, -0.1, 0.48, -0.06]),
            head: keys([0.08, 0.029, 0.703, -0.09], [0.9, 0.043, 0.713, -0.1], [1.1, 0.003, 0.746, -0.12], [1.36, -0.027, 0.724, -0.08], [1.53, -0.046, 0.68, 0], [1.66, -0.195, 0.636, 0.05], [1.82, -0.232, 0.656, 0.06], [1.96, -0.216, 0.71, 0.03], [2.4, -0.187, 0.714, 0.01], [2.52, -0.194, 0.703, 0.02], [2.68, -0.25, 0.626, 0.06], [2.92, -0.238, 0.643, 0.05], [3.12, -0.236, 0.633, 0.05], [3.4, -0.206, 0.672, 0.03], [4.4, -0.205, 0.677, 0.01]),
            handL: keys([0.1, 0.388, 0.325, 0.12], [4.5, 0.388, 0.325, 0.12]),
            handR: keys([0.05, -0.388, 0.322, 0.12], [0.9, -0.383, 0.314, 0.12], [1.06, -0.303, 0.329, 0.17], [1.22, -0.188, 0.371, 0.21], [1.46, -0.133, 0.346, 0.22], [1.6, -0.122, 0.298, 0.23], [1.78, -0.2, 0.248, 0.26], [1.92, -0.525, 0.329, 0.27], [2.01, -0.583, 0.43, 0.25], [2.1, -0.522, 0.56, 0.23], [2.22, -0.45, 0.571, 0.21], [2.42, -0.405, 0.558, 0.2], [2.54, -0.348, 0.49, 0.21], [2.7, -0.319, 0.303, 0.17], [2.86, -0.338, 0.307, 0.15], [3.24, -0.332, 0.307, 0.15], [3.46, -0.338, 0.328, 0.15], [3.74, -0.331, 0.29, 0.14], [4.5, -0.338, 0.293, 0.14]),
          },
          look: [{ t: 0.2 , yaw: -6, pitch: 0 }, { t: 0.25, yaw: 6, pitch: -8 }, { t: 0.36, yaw: -22, pitch: 10 }, { t: 0.44, yaw: -26, pitch: -2 }, { t: 0.6, yaw: -24, pitch: 10 }, { t: 0.95, yaw: -20, pitch: 2 }],
        },
      }),
      makeBeat(page.id, "nod", 3.3, { id: "beat-nod", label: "Nods", text: "The listener nods.", intent: "playful", feeling: 0.4, face: { eyes: "happy", mouth: "smile" } }),
    ],
    shots: [{ id: "shot-chair", name: "The advice", start: 0, dur: 5, rule: "thirds", size: "medium", on: [chief.id, page.id], camera: { pos: [-0.75, 1.35, 8.2], target: [-0.6, 1.02, 0], fov: 18 }, follow: 0, marks: {} }],
  };
}

export function chairProject(): Project {
  const base = palmProject();
  const text = "You want my advice? Take the LONG way home. You'll see more.";
  return {
    ...base,
    id: CHAIR_SAMPLE_ID,
    title: "The long way home",
    idea: "A chief gives a traveller one piece of advice from his chair.",
    story: { ...base.story, logline: "A chief gives a traveller one piece of advice.", tone: "Warm and sure of himself." },
    outline: [{ id: "o1", sequence: "01 The chair", beat: "Advice", summary: "He makes his point with one hand." }],
    script: [{ id: "sb1", sequence: "01 The chair", title: "Advice", summary: "He makes his point with one hand.", color: "#2f6f73", scenes: [{ id: "sc1", environmentId: "hall", blocks: [{ id: "x1", kind: "dialogue", start: 0.2, end: 4.8, characterIds: ["char-chief"], delivery: "warm, certain", text }] }] }],
    style: { ...base.style, palette: ["#2f6f73", "#e3a57f", "#8a6042", "#e9dcc9"], lighting: "Warm hall light.", prompt: "Stylised 3D feature animation, rounded shapes, warm firelit hall." },
    characters: [
      { ...base.characters[0], id: "char-chief", name: "Chief", color: "#2f6f73", role: "Chief", description: "A broad, sure old chief in a teal shirt.", appearance: "Broad chest, dark topknot, teal shirt.", personality: "Sure and warm.", want: "To be listened to.", prompt: "a broad old chief with a dark topknot and a teal shirt" },
      { ...base.characters[0], id: "char-listener", name: "Listener", color: "#8b6cf6", role: "Traveller", description: "A slim young traveller in a violet shirt.", appearance: "Slim, long dark hair, violet shirt.", personality: "Patient.", want: "Directions.", prompt: "a slim young traveller with long dark hair and a violet shirt" },
    ],
    environments: [{ ...base.environments[0], id: "hall", name: "Hall", description: "A plain wooden hall.", mood: "Warm.", lighting: "Firelight.", prompt: "a plain wooden hall, warm firelight", floorColor: "#c9ae8c", skyColor: "#e9dcc9" }],
    anim: chairDoc(),
    sampleVersion: CHAIR_SAMPLE_VERSION,
  };
}
