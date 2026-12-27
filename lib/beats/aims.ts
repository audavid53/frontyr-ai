// What a speaker wants, as posture. People in conversation move less than actors in a scene: the want shows in where
// the chest leans, what the shoulders do and how much of the gesture is left, and the words only ride on top.
import type { Vec3 } from "@/lib/types";
import type { Aim, Shoulder } from "./types";

export interface Posture {
  label: string;
  /** Said to the person choosing it, and to the AI. */
  blurb: string;
  /** Body heights, the speaker's own axes; `hands` is for the left one and mirrored. */
  chest: Vec3;
  head: Vec3;
  hands: Vec3;
  L: Shoulder;
  R: Shoulder;
  look: [number, number];
  /** How much of the ordinary talking gesture is left. */
  gesture: number;
}

export const AIM_POSTURE: Record<Aim, Posture> = {
  explain: { label: "Explain", blurb: "Upright and open. The hands lay the idea out between the two people; the shoulders stay low.", chest: [0, 0, 0.01], head: [0, 0.005, 0.01], hands: [-0.03, 0.07, 0.08], L: [-0.005, 0], R: [-0.005, 0], look: [0, 0], gesture: 1 },
  persuade: { label: "Persuade", blurb: "The chest goes to the other person, the hands follow open and low, the head tips under to catch their eye.", chest: [0, -0.02, 0.06], head: [0.01, -0.015, 0.03], hands: [0, 0.08, 0.12], L: [0.005, 0.02], R: [0.005, 0.02], look: [0, -4], gesture: 1.15 },
  confide: { label: "Confide", blurb: "Everything gets smaller and closer: chin down, shoulders up and in as if to hide the words, hands near the chest.", chest: [0, -0.03, 0.05], head: [0.02, -0.02, 0.05], hands: [-0.09, 0.1, 0.09], L: [0.022, 0.03], R: [0.028, 0.035], look: [8, 6], gesture: 0.35 },
  tease: { label: "Tease", blurb: "One shoulder up, the head tipped towards it, weight back. The smile comes before the words and stays after.", chest: [-0.02, 0, -0.02], head: [0.04, -0.01, 0], hands: [0.01, 0.03, 0.02], L: [0.045, 0.01], R: [-0.015, -0.01], look: [-10, -5], gesture: 0.7 },
  refuse: { label: "Refuse", blurb: "The chest pulls back and turns a little off line while the eyes stay. The chin rises, the hands close the space.", chest: [0.01, 0.01, -0.05], head: [0, 0.015, -0.03], hands: [-0.06, 0.12, 0.07], L: [0.01, -0.02], R: [0.012, 0.01], look: [12, -7], gesture: 0.5 },
  admit: { label: "Admit", blurb: "The breath goes out and the shoulders drop with it. The eyes leave first, the head follows down, and the hands stop.", chest: [0, -0.035, 0.015], head: [0.015, -0.03, 0.035], hands: [-0.04, -0.01, 0.03], L: [-0.03, 0.025], R: [-0.03, 0.025], look: [16, 16], gesture: 0.25 },
};
