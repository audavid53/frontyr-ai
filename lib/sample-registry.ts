// The built-in samples. Each is rebuilt from code when the app ships a newer version, and none is
// pushed to the cloud (they are the same for everyone).
import { COURIER_SAMPLE_ID, COURIER_SAMPLE_VERSION, nightCourierProject } from "./sample-courier";
import { LAB_SAMPLE_VERSION, labShortProject } from "./samples";
import { PALM_SAMPLE_ID, PALM_SAMPLE_VERSION, palmProject } from "./beats/sample-palm";
import { CHAIR_SAMPLE_ID, CHAIR_SAMPLE_VERSION, chairProject } from "./beats/sample-chair";
import { SITS_SAMPLE_ID, SITS_SAMPLE_VERSION, sitsProject } from "./beats/sample-sits";
import { RUN_SAMPLE_ID, RUN_SAMPLE_VERSION, runProject } from "./beats/sample-run";
import { SUNSET_SAMPLE_ID, SUNSET_SAMPLE_VERSION, sunsetProject } from "./film/sample-sunset";
import type { Project } from "./types";

export interface Sample {
  id: string;
  version: number;
  title: string;
  blurb: string;
  make: () => Project;
}

export const SAMPLES: Sample[] = [
  { id: RUN_SAMPLE_ID, version: RUN_SAMPLE_VERSION, title: "Crate run", blurb: "One sentence, played by the physics rig: a jump, a flip, a kick and a cheer.", make: runProject },
  { id: PALM_SAMPLE_ID, version: PALM_SAMPLE_VERSION, title: "Down the palm", blurb: "Two overlapping beats on a body made of balls.", make: palmProject },
  { id: CHAIR_SAMPLE_ID, version: CHAIR_SAMPLE_VERSION, title: "The long way home", blurb: "Acting to a line of dialogue: free arcs for the head and hand, a talking mouth and a face.", make: chairProject },
  { id: SITS_SAMPLE_ID, version: SITS_SAMPLE_VERSION, title: "Eight ways to sit", blurb: "The same word, \"sits\", for eight characters: key poses, manners and moving cameras.", make: sitsProject },
  { id: COURIER_SAMPLE_ID, version: COURIER_SAMPLE_VERSION, title: "Night Courier", blurb: "Four block-out oners: follow, lead, orbit and crane on colour-coded block bodies.", make: nightCourierProject },
  { id: "sample-lab-short", version: LAB_SAMPLE_VERSION, title: "Lab Short", blurb: "A fully directed comedy short: script, cast, sets, cut coverage.", make: labShortProject },
];

/** Studies that open from their link and are not offered to everybody. */
const UNLISTED: Sample[] = [{ id: SUNSET_SAMPLE_ID, version: SUNSET_SAMPLE_VERSION, title: "Sunset games", blurb: "A minute of action staged by hand.", make: sunsetProject }];

export const sampleById = (id: string) => [...SAMPLES, ...UNLISTED].find((s) => s.id === id);
export const isSample = (id: string) => !!sampleById(id);
/** The sample's current project if the stored copy is missing or older, else undefined. */
export function refreshedSample(id: string, stored?: Project): Project | undefined {
  const s = sampleById(id);
  return s && stored?.sampleVersion !== s.version ? s.make() : undefined;
}
