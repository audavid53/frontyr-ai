// The film: any number of scenes, each with its own short script and its own timeline. Only one scene is ever open, so a
// film can be as long as it likes and the editor only carries the part that is being worked on.
import type { AnimDoc } from "@/lib/beats/types";
import type { VideoJob } from "@/lib/types";

export const STEPS = ["script", "world", "animatic", "motion", "export"] as const;
export type Step = (typeof STEPS)[number];

export const PACES = ["slow", "steady", "fast"] as const;
export type Pace = (typeof PACES)[number];
export const PACE_INFO: Record<Pace, { label: string; blurb: string }> = {
  slow: { label: "Flowing", blurb: "Long shots that travel, a cut every 6 to 10 seconds." },
  steady: { label: "Steady", blurb: "A cut every 3 to 5 seconds, on the action." },
  fast: { label: "Fast", blurb: "A cut every 2 to 3 seconds." },
};

export interface StoryLine {
  id: string;
  /** Character id. */
  who: string;
  text: string;
  delivery: string;
}
/** One beat of the script: what is seen and what is heard. */
export interface StoryBeat {
  id: string;
  action: string;
  /** Character ids, in the order they matter. */
  who: string[];
  sound: string;
  lines: StoryLine[];
  /** The framing in words, when somebody asked for one. */
  shot: string;
}

/** One rendered attempt at one stretch of a scene. */
export interface Take {
  id: string;
  /** The first shot of the stretch it covers. */
  shot: string;
  /** Seconds of the scene. */
  from: number;
  to: number;
  /** Video option id (lib/video-options.ts). */
  model: string;
  /** What the animatic looked like when it was sent, to tell when a take is out of date. */
  key: string;
  at: number;
  job?: VideoJob;
  videoUrl?: string;
}

/** One frame of the storyboard. */
export interface Board {
  /** The key spot it belongs to (its shot), or its own id when somebody added it. */
  id: string;
  /** Seconds of the scene. */
  t: number;
  note: string;
  url?: string;
  /** What the animatic looked like when it was drawn. */
  key?: string;
  /** Added by hand at a moment of its own. */
  own?: boolean;
}

export interface FilmScene {
  id: string;
  name: string;
  /** World place id. */
  place?: string;
  summary: string;
  pace: Pace;
  beats: StoryBeat[];
  anim: AnimDoc;
  /** What the script said when the scene was laid out (layoutKey). Missing = never laid out by the app. */
  laid?: string;
  boards?: Board[];
  /** The library item it was saved as, or taken from (lib/saved). */
  savedAs?: string;
  takes?: Take[];
  /** The take used for each stretch, by its first shot. Missing = the newest finished one. */
  picked?: Record<string, string>;
}

export interface Film {
  v: 1;
  scenes: FilmScene[];
  step: Step;
}
