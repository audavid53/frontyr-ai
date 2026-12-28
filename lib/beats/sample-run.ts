// Sample: one sentence, played by the physics rig. Every beat is one action; what is left of a landing goes into the next.
import type { Project } from "@/lib/types";
import { compose } from "./compose";
import { actOut, readBeats } from "./direct";
import { compile } from "./engine";
import { makeElement, makeShot } from "./make";
import { palmProject } from "./sample-palm";
import { docEnd, emptyDoc, type AnimDoc } from "./types";

export const RUN_SAMPLE_ID = "sample-crate-run";
export const RUN_SAMPLE_VERSION = 1;
export const RUN_WORDS = "Kit jumps onto the crate, then front flips off it, then kicks the ball, then cheers";

export function runDoc(aspect = 16 / 9): AnimDoc {
  const doc: AnimDoc = { ...emptyDoc(), style: "snappy", sky: "#ffd9b8", floor: "#c98d6b" };
  doc.elements = [
    makeElement({ id: "kit", kind: "character", name: "Kit", height: 1.6, build: "slim", color: "#8a5a3c", accent: "#2ec4b6", hair: "long", facing: 72 }),
    makeElement({ id: "crate", kind: "prop", name: "Crate", shape: "box", size: [0.8, 0.8, 0.8], color: "#8d5b35", facing: 72, pos: [1.7, 0, 0.55] }),
    makeElement({ id: "ball", kind: "prop", name: "Ball", shape: "sphere", size: [0.3, 0.3, 0.3], color: "#ff5a4e", pos: [4.4, 0, 1.43] }),
  ];
  doc.beats = actOut(doc, readBeats(RUN_WORDS, doc, "kit", 0.3)).map((b, i) => ({ ...b, id: `kit-${i + 1}`, ...(b.rig ? { on: 2 as const } : {}) }));
  const shot = makeShot(doc, 0, docEnd(doc) + 0.4, ["kit"], { id: "run-shot", name: "Crate run", rule: "centre", size: "wide", follow: 1 });
  doc.shots = [shot];
  shot.camera = compose(compile(doc), shot, aspect);
  return doc;
}

export function runProject(): Project {
  const base = palmProject();
  return {
    ...base,
    id: RUN_SAMPLE_ID,
    title: "Crate run",
    idea: RUN_WORDS,
    story: { ...base.story, logline: "Up, over, and one good kick.", tone: "Quick and bright." },
    outline: [{ id: "o1", sequence: "01 Crate run", beat: "Up and over", summary: RUN_WORDS }],
    script: [{ ...base.script[0], id: "sb1", sequence: "01 Crate run", title: "Up and over", summary: RUN_WORDS, scenes: [] }],
    characters: [{ ...base.characters[0], id: "char-kit", name: "Kit", color: "#2ec4b6", role: "Runner", description: "Light on their feet.", appearance: "", personality: "Never walks where a jump would do.", want: "To get over everything.", prompt: "a slim young runner, stylised 3D feature animation character" }],
    environments: [{ ...base.environments[0], id: "yard", name: "Yard", description: "A bare yard at sunset.", mood: "Warm.", lighting: "Low sun.", prompt: "a bare yard at sunset", floorColor: "#c98d6b", skyColor: "#ffd9b8" }],
    anim: runDoc(),
    sampleVersion: RUN_SAMPLE_VERSION,
  };
}
