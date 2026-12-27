// The ball-body animation skill: what the app knows about good movement, in one place. The Skill panel shows
// it, the beat writer (app/api/ai/beats) is given it, and lib/beats/engine.ts carries the same rules out.
import { STYLES } from "./types";

export const PRINCIPLES: { title: string; text: string }[] = [
  { title: "Everything is a bouncing ball", text: "Hips, chest, head, hands and feet are balls on strings. Each one draws its own arc with its own timing. Start with the hips alone: if that ball reads as heavy, light or scared, the body will too." },
  { title: "Never move the balls together", text: "The driver goes first and the rest arrive link by link. The distance between hips and chest opening and closing is where the energy is. If the two trace the same curve, the move is stiff." },
  { title: "Anticipation, action, settle", text: "A move is wound up, spent and paid for. The wind-up goes the other way. The settle passes the final pose, comes back and rests." },
  { title: "Every ball draws an arc", text: "Nothing alive moves in a straight line. A head going from side to side dips under, in a U. A hand travels in loops: drawn in and low first, then out and over, and home by another way. Check the line each ball leaves behind: it should look drawn in one stroke." },
  { title: "The arcs do not share a clock", text: "In the seated speech the hand reaches every turn about four frames after the head, and the chest goes just before it. The same idea arrives in three places at three moments." },
  { title: "Speech is movement", text: "A line has one strong word per phrase. The head lifts before it, scoops under on it and comes up on the far side. Open vowels stretch the head, closed lips squash it. Small words get small moves, and most words get none." },
  { title: "A hold is alive", text: "Between ideas the pose floats a tiny way on, in the direction it was going. It never freezes and never sets off early." },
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

DRAWING FREE MOTION (move "free")
- Draw each ball on its own: its own keys, at its own times (t from 0 to 1 through the whole beat). Do not give several balls the same times.
- Units are body heights from the floor point the character stands on when the beat begins: x = its left, y = up, z = the way it faces then. Travel is part of the arcs: if the body moves 2 heights forward, the hips' z goes from 0 to 2 and the feet step there one after the other.
- Standing: hips 0,.47,0 · chest 0,.68,0 · head 0,.89,.02 · handL .21,.44,.05 · handR -.21,.44,.05 · footL .1,.03,.03 · footR -.1,.03,.03. The scene tells you where the balls really are when the beat begins. The arcs start there by themselves: your first key is where the ball goes next.
- Between keys a smooth curve is drawn. Put a key at each turn of the arc and one in the middle of a wide swing, off the straight line. Two keys almost on top of each other are a hold: move the second a little (.01 to .03) so it floats.
- 4 to 8 keys a second for a busy hand, 2 to 4 for a head, fewer for hips. A ball you leave out is carried by the one it hangs on; feet you leave out stay planted.
- Hips to chest and chest to head stay about .21 apart (.14 folded, .27 stretched). A hand stays within .5 of the chest. A foot that carries weight keeps exactly the same numbers. Feet never go below .03, or below the top of what they stand on.
- Touch and use what is in the scene: put the hand on the table's top, sit on the seat, look at the person spoken to.

MEASURED EXAMPLE: a big man in a chair makes a point (3.4 s, x negative = his right, on screen left)
- head, seconds:x,y → .9:.04,.71 · 1.1:0,.75 (lifts) · 1.36:-.03,.72 · 1.53:-.05,.68 · 1.66:-.2,.64 (scoops under) · 1.82:-.23,.66 · 1.96:-.22,.71 (up on the far side) · 2.4:-.19,.71 (floats) · 2.68:-.25,.63 (second hit) · 3.4:-.21,.67
- right hand → .9:-.38,.31 · 1.22:-.19,.37 (drawn in) · 1.46:-.13,.35 · 1.6:-.12,.3 · 1.78:-.2,.25 (low, the head is already across) · 1.92:-.53,.33 · 2.01:-.58,.43 (widest) · 2.1:-.52,.56 (over the top) · 2.42:-.41,.56 (floats home) · 2.54:-.35,.49 · 2.7:-.32,.3 (lands) · 3.46:-.34,.33 (a small bounce) · 3.74:-.33,.29

FACES
- Choose eyes and mouth for the thought, not for the whole beat: a change of thought is a new beat. With speech the words move the mouth; set the mouth only for a look the words must not break.`;

export const STYLE_NOTES = Object.entries(STYLES).map(([id, s]) => ({ id: id as keyof typeof STYLES, ...s }));
