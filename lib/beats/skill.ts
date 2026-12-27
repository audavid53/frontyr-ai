// The ball-body animation skill: what the app knows about good movement, in one place. The Skill panel shows
// it, the beat writer (app/api/ai/beats) is given it, and lib/beats/engine.ts carries the same rules out.
import { STYLES } from "./types";

export const PRINCIPLES: { title: string; text: string }[] = [
  { title: "Everything is a bouncing ball", text: "Hips, chest, head, hands and feet are balls on strings. Each one draws its own arc with its own timing. Start with the hips alone: if that ball reads as heavy, light or scared, the body will too." },
  { title: "Never move the balls together", text: "The driver goes first and the rest arrive link by link. The distance between hips and chest opening and closing is where the energy is. If the two trace the same curve, the move is stiff." },
  { title: "Anticipation, action, settle", text: "A move is wound up, spent and paid for. The wind-up goes the other way. The settle passes the final pose, comes back and rests." },
  { title: "Timing is weight, spacing is force", text: "How long says how heavy. How the distance is shared between frames says what pushed. In the air a ball is slow at the top and fast at the bottom, whatever the mood." },
  { title: "Contrast makes rhythm", text: "Fast against slow, long against short. The palm slide drops three metres in a third of a second, jams in two frames, then takes most of a second to rise and pose." },
  { title: "Squash keeps its volume", text: "Speed makes a ball longer along its travel, a hit makes it flatter and wider. Heavy bodies fold more and wobble less." },
  { title: "Loose parts are late", text: "Hair, cloth, tails and chains start late, pass the stop and swing back. They show the force after the body has finished." },
  { title: "Intent bends everything", text: "Decide why before how. Panic raises the hands and cuts the wind-up; tiredness drops the head and doubles the time." },
  { title: "One idea at a time", text: "Overlap beats so that one is ending while the next begins, but let only one ask for the eye." },
];

export const BEAT_SKILL = `BALL-BODY ANIMATION SKILL
A character is seven balls: hips, chest, head, handL, handR, footL, footR. The rest of the body hangs between them.
${PRINCIPLES.map((p) => `- ${p.title}. ${p.text}`).join("\n")}

NUMBERS
- In the air: seconds = 2 × √(2 × height / 9.8). A drop takes half of that. The action of a jump is only its air time.
- Walk 1.4 m/s, run 5 m/s, sneak 0.6 m/s. Twice the size moves about 1.4 times slower.
- Wind-up 0.1 to 0.2 s when quick, 0.3 to 0.6 s when heavy. Settle 0.3 to 0.8 s: contact, lowest point, past the pose, pose.
- A snap is a few frames of travel with a hold on both sides.
- Give the pose that matters 0.3 s or more of hold: leave a gap before the next beat.

KEY POSES (only when no ready-made move fits)
- Units are body heights, from the floor point between the feet: x = its left, y = up, z = forward.
- Standing: hips 0,.47,0 · chest 0,.68,0 · head 0,.89,.02 · handL .21,.44,.05 · handR -.21,.44,.05 · footL .1,.03,.03 · footR -.1,.03,.03.
- Hips to chest and chest to head stay about .21 apart (.14 folded, .27 stretched). A hand is at most .46 from the chest. Feet never go below 0.
- 3 to 7 keys. The hips lead, so put the chest and head one key behind them. Feet that carry weight keep the same numbers from key to key.`;

export const STYLE_NOTES = Object.entries(STYLES).map(([id, s]) => ({ id: id as keyof typeof STYLES, ...s }));
