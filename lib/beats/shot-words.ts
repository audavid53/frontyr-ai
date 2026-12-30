// A few plain words about a shot, turned into its size, its composition and its camera move.
import { CAMERA_MOVES, type CameraMoveId, type Composition, type Shot, type Size } from "./types";

const SIZE: [RegExp, Size][] = [[/\bclose(?:[- ]?up| on)?\b|\bface\b/, "close"], [/\bmedium\b|\bwaist\b|\bmid[- ]?shot\b/, "medium"], [/\bfull\b|\bhead to toe\b/, "full"], [/\bwide|\bwhole (?:place|scene|room)\b|\bestablish/, "wide"]];
const RULE: [RegExp, Composition][] = [[/\bover[- ](?:the[- ])?shoulder\b/, "over-shoulder"], [/\btwo[- ]?shot\b|\bboth\b/, "two-shot"], [/\bthirds?\b/, "thirds"], [/\bcent(?:re|er)(?:d|ed)?\b|\bmiddle\b/, "centre"], [/\blead(?: room)?\b/, "lead"], [/\bhero\b|\blow(?: angle)?\b|\blooking up\b|\bfrom below\b/, "hero"], [/\bsmall\b|\bhigh angle\b|\bfrom (?:above|high)\b|\blooking down\b/, "small"], [/\bdiagonal\b|\bthree[- ]quarter/, "diagonal"]];
const MOVE: [RegExp, CameraMoveId][] = [[/\bpush(?:es)?(?:[- ]?in)?\b|\bzooms? in\b|\bmoves? in\b/, "push-in"], [/\bpulls?(?:[- ](?:back|out))?\b|\bzooms? out\b/, "pull-back"], [/\bback(?:wards?)? track/, "backward-tracking"], [/\btrack(?:s|ing)?\b|\bfollows?\b|\balongside\b/, "side-tracking"], [/\b360\b|\ball (?:the way )?(?:a)?round\b|\bcircles?\b/, "arc-360"], [/\b180\b|\barcs?\b|\borbits?\b|\b(?:goes )?(?:a)?round\b/, "arc-180"], [/\bcrane|\bcomes? down\b/, "crane-down"], [/\bfpv\b/, "fpv"], [/\bdrone\b/, "drone"], [/\bpov\b|\btheir eyes\b/, "pov"], [/\bselfie\b/, "selfie"], [/\bpendulum\b|\bswings?\b/, "pendulum"]];

/** The shot as the words ask for it. Null when they name nothing a camera does. */
export function shotFrom(words: string, shot: Shot): Shot | null {
  const t = words.toLowerCase();
  const first = <T>(list: [RegExp, T][]) => list.find(([r]) => r.test(t))?.[1];
  const [size, rule, move] = [first(SIZE), first(RULE), first(MOVE)];
  const still = /\b(?:still|static|locked|no move|holds?)\b/.test(t);
  // Two people have to be in the shot for a picture of two.
  const can = rule && !((rule === "two-shot" || rule === "over-shoulder") && !shot.on[1]) ? rule : undefined;
  if (!size && !can && !move && !still) return null;
  const amount = /\b(?:slow|slowly|gentle|gently|slight|slightly|a little)\b/.test(t) ? 0.6 : /\b(?:fast|far|big|dramatic|all the way)\b/.test(t) ? 1.5 : (shot.move?.amount ?? 1);
  return {
    ...structuredClone(shot),
    ...(size ? { size } : {}),
    ...(can ? { rule: can } : size && shot.rule === "free" ? { rule: "thirds" as const } : {}),
    ...(still && !move ? { move: undefined, cameraEnd: undefined, follow: 0 } : move && CAMERA_MOVES.includes(move) ? { move: { id: move, amount }, cameraEnd: undefined } : {}),
  };
}
