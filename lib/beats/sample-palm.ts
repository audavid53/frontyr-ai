// Sample: the villager who slides down the palm and shows off a coconut, rebuilt as two body beats plus
// the coconut toss that overlaps them. Positions and timing come from lib/beats/reference-palm.ts.
import type { Project } from "@/lib/types";
import { makeBeat, makeElement } from "./make";
import { PALM_HEIGHT } from "./reference-palm";
import type { AnimDoc } from "./types";

export const PALM_SAMPLE_ID = "sample-palm-slide";
export const PALM_SAMPLE_VERSION = 1;

const H = PALM_HEIGHT;
/** The roots of the palm, where his feet stop. */
const ROOTS: [number, number, number] = [-0.74 * H, 0.28 * H, 0];

export function palmDoc(): AnimDoc {
  const hero = makeElement({ id: "villager", kind: "character", name: "Villager", color: "#d98a5b", accent: "#e4532f", height: H, build: "stocky", hair: "tuft", cloth: "skirt", pos: [ROOTS[0], ROOTS[1] + 3.1, 0], facing: -90, pose: "hug" });
  const nut = makeElement({ id: "coconut", kind: "prop", name: "Coconut", color: "#e6b422", shape: "sphere", size: [0.27, 0.27, 0.27], attach: { to: hero.id, ball: "handR" } });
  const palm = (id: string, name: string, x: number, z: number, size: [number, number, number], color: string) => makeElement({ id, kind: "prop", name, color, shape: "tree", size, pos: [x, 0, z] });
  return {
    v: 1,
    style: "feature",
    sky: "#cfe6df",
    floor: "#b9cf7c",
    elements: [
      hero,
      nut,
      palm("palm-main", "Big palm", ROOTS[0] - 0.78, -0.1, [1.3, 9, 1.3], "#a98f8a"),
      palm("palm-2", "Palm", 2.7, -3.2, [0.5, 8, 0.5], "#b7a59a"),
      palm("palm-3", "Palm", -0.9, -5, [0.45, 8, 0.45], "#a59a90"),
      palm("palm-4", "Palm", 4.6, -5.5, [0.5, 8, 0.5], "#b7a59a"),
      palm("palm-5", "Palm", -4.6, -4.5, [0.5, 8, 0.5], "#b0a097"),
    ],
    beats: [
      makeBeat(hero.id, "slide", 0.2, {
        id: "beat-slide",
        label: "Slides down the palm",
        text: "The villager slides down the palm trunk and his feet jam at the roots.",
        dur: 0.71,
        antic: { secs: 0.33, text: "Holds on at the top, out of frame." },
        action: "Slides down the trunk, stretched long, arms above his head.",
        settle: { secs: 0.024, text: "His feet jam at the roots and his hips drop almost to his heels.", pose: "trunk-squash" },
        path: { shape: "straight", to: [0, -3.1, 0], height: 0, bend: 0 },
        spacing: "ease-out",
        weight: 0.7,
        driver: "footL",
        force: "Gravity pulls him; the roots stop his feet first.",
        secondary: { amount: 0.12, text: "The topknot streams up; the skirt rides up, then flops at the stop." },
        intent: "confident",
        feeling: 0,
        arc: 0,
      }),
      makeBeat(hero.id, "leap", 0.91, {
        id: "beat-leap",
        label: "Springs off and shows off",
        text: "He springs off the trunk, lands one foot at a time and rises into a proud pose.",
        dur: 1.15,
        antic: { secs: 0.1, text: "His hips swing away while his hands and feet still hold the trunk." },
        action: "Springs clear of the trunk, hips first, legs split wide.",
        settle: { secs: 0.75, text: "Left foot, then right; sinks into a deep crouch, stretches tall and drops into the pose.", pose: "present" },
        path: { shape: "arc", to: [-ROOTS[0], -ROOTS[1], 0], height: 0.11 * H, bend: 0 },
        weight: 0.7,
        driver: "hips",
        force: "The right foot kicks off the trunk; the hips lead, the chest and head follow.",
        secondary: { amount: 0.12, text: "The right hand and foot trail. The topknot and skirt swing past and settle." },
        intent: "confident",
        feeling: 0,
        arc: 0,
        turn: 0,
      }),
      makeBeat(hero.id, "toss", 1.3, {
        id: "beat-toss",
        label: "Tosses hand to hand",
        text: "As he rises he tosses the coconut from his right hand to his left.",
        dur: 0.78,
        antic: { secs: 0.21, text: "Both hands dip with the landing." },
        action: "The rise of the body throws the coconut up.",
        settle: { secs: 0.15, text: "The left hand takes it and gives a little.", pose: "present" },
        weight: 0.7,
        secondary: { amount: 0.12, text: "The empty hand floats down last." },
        intent: "confident",
        feeling: 0,
        arc: 0,
      }),
      makeBeat(nut.id, "prop-toss", 1.47, {
        id: "beat-nut",
        label: "Coconut flies",
        text: "The coconut flies up and drops into his left hand.",
        dur: 0.46,
        settle: { secs: 0, text: "Lands in the left hand." },
        path: { shape: "arc", to: [0, 0, 0], height: 0.7, bend: 0 },
        catchBy: { to: hero.id, ball: "handL" },
        intent: "confident",
        feeling: 0,
        arc: 0,
      }),
    ],
    shots: [
      {
        id: "shot-palm",
        name: "The palm",
        start: 0,
        dur: 3.2,
        rule: "thirds",
        size: "full",
        on: [hero.id],
        // Framed as in the film: the trunk on the left third, his landing just right of centre.
        camera: { pos: [-0.27, 1.55, 11.5], target: [-0.27, 1.27, 0], fov: 16 },
        follow: 0,
        marks: {},
      },
    ],
  };
}

export function palmProject(): Project {
  const now = "2026-12-27T00:00:00.000Z";
  return {
    id: PALM_SAMPLE_ID,
    version: 2,
    title: "Down the palm",
    type: "story",
    aspect: "16:9",
    idea: "A big, proud villager slides down a palm, springs off the trunk and shows off a coconut.",
    createdAt: now,
    updatedAt: now,
    phase: "direct",
    approved: { story: true, world: true },
    story: { logline: "A proud villager comes down from a palm with the best coconut of the day.", premise: "", tone: "Warm, showy, playful.", charactersOverview: "", environmentsOverview: "" },
    outline: [{ id: "o1", sequence: "01 The palm", beat: "Entrance", summary: "He slides in, springs off and presents the coconut." }],
    script: [
      {
        id: "sb1",
        sequence: "01 The palm",
        title: "Entrance",
        summary: "He slides in, springs off and presents the coconut.",
        color: "#ff7a59",
        scenes: [
          {
            id: "sc1",
            environmentId: "grove",
            blocks: [
              { id: "x1", kind: "action", start: 0, end: 0.9, text: "The villager slides down the palm trunk and his feet jam at the roots." },
              { id: "x2", kind: "action", start: 0.9, end: 2.1, text: "He springs off the trunk, lands in a crouch and rises into a proud pose, tossing the coconut from hand to hand." },
            ],
          },
        ],
      },
    ],
    style: { name: "Sunny feature cartoon", look: "Rounded shapes, warm light, saturated greens.", palette: ["#e4532f", "#d98a5b", "#b9cf7c", "#a98f8a"], lighting: "Bright dappled sun.", lens: "50 mm, still camera.", references: "", prompt: "Stylised 3D feature animation, rounded shapes, warm dappled sunlight, saturated greens." },
    characters: [
      {
        id: "char-villager", name: "Villager", color: "#ff7a59", role: "Hero", description: "A big, heavy, very light-footed man in a red wrap skirt.", appearance: "Broad chest, short legs, dark topknot, red wrap skirt.", personality: "Proud and playful.", want: "To be admired.", need: "", flaw: "", arc: "", voice: "Booming and warm.", prompt: "a big broad man with a dark topknot and a red wrap skirt",
        blockout: { kind: "humanoid", height: H, build: "stocky", head: "sphere", body: "capsule", color: "#d98a5b", accent: "#e4532f", eyes: 2, rig: "big" },
      },
    ],
    environments: [{ id: "grove", name: "Palm grove", description: "A sunny clearing under tall palms.", mood: "Lazy afternoon.", lighting: "Dappled sun.", prompt: "a sunny clearing in a palm grove", size: [16, 14], floorColor: "#b9cf7c", skyColor: "#cfe6df", objects: [] }],
    timeline: { duration: 0, beats: [], tracks: [], clips: [] },
    render: { chunk: 10, model: "generic", segments: [] },
    overlays: [],
    engine: "beats",
    anim: palmDoc(),
    sampleVersion: PALM_SAMPLE_VERSION,
  };
}
