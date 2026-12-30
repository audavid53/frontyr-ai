// The acting and animation skill: what the app knows about good movement, in one place. The Style panel shows it,
// the beat writer (app/api/ai/beats) is given it, and the engine, the manners and the checks carry the same rules out.
// It is made of principles taken from studying motion. It holds no motion to copy.
import { AIM_POSTURE } from "./aims";
import { MANNERS } from "./acting";
import { POSES, type PoseId } from "./poses";
import { BALLS, STYLES, type AnimElement } from "./types";

export const PRINCIPLES: { title: string; text: string }[] = [
  { title: "Movement first, poses second", text: "Ask where the energy comes from, where it goes and what is left of it. A wind-up stores it, the action spends it, the settle uses up the rest. If the wind-up is shallow the action is small. Direct the energy and the poses follow." },
  { title: "One beat, one action", text: "A complicated passage is a chain of simple actions, each with its own wind-up, release and settle. The end of one is the beginning of the next, and what is left of a landing goes into the next jump." },
  { title: "Favour one end", text: "Motion that spends equal time everywhere is dull. Linger in the wind-up and then go, or be there at once and ease in. Choose which drawing the audience should remember and give it the frames." },
  { title: "Smooth for acting, stepped for impact", text: "Acclaimed stylized films do not move everything the same way. Quiet scenes play smoothly. Heightened action drops to a new drawing every second, third or fourth frame, holds the strong pose and leaves out the blur, so each drawing reads like a panel. Change the rate for a reason and change it back." },
  { title: "Everyone has their own rhythm", text: "Two characters should never share a beat. A heavy one spends long in the wind-up and settles once. A nervous one has short wind-ups and never quite stops. Rhythm tells them apart before the design does." },
  { title: "First, wind-up, last", text: "A beat is told by where the body starts, how it winds up and where it ends, with its strongest moment on the way. Each could stand alone in a comic strip. Nothing between them is drawn: springs, weight and gravity move the body, so change what drives it, never the in-betweens." },
  { title: "Push the pose, then the opposite", text: "One clear line runs from the feet through the spine to the head: curved forward, curved back or leaning. Emphasis comes from the change between two poses, so bend one way before you bend the other. Fold before you stretch, go small before you go big." },
  { title: "Squash and stretch the whole pose", text: "An impact is a pose where hips, chest and head crowd together and the shoulders rise. A burst is a pose where they pull apart in one long line. Save the biggest one for the moment the beat is about." },
  { title: "Easing belongs to the driver", text: "Start from the part that leads. It eases in when it lets go, pushes off or falls. It eases out when something arrives, reaches or is caught. A wind-up eases both ways and is held for a moment. A change of mind snaps and holds. Constant is only for sliding and rolling." },
  { title: "Everything is a bouncing ball", text: "Hips, chest, head, hands and feet are balls on strings. If the hips alone read as heavy, light or scared, the body will too." },
  { title: "Hips and head balance each other", text: "When the hips go back the head goes forward. The weight stays over the feet until the moment it is given up, and that moment is where the fall gets fast." },
  { title: "Down is fast, up is slow", text: "In the sitting studies the last drop took three to six frames, half a second when it was done with care. Coming back up took three to seven times as long, and it uncurled in order: hips, chest, head." },
  { title: "Nothing arrives together", text: "One hand lands, then the other. The head comes last, or first when the thought leads. Two hands doing the same thing at the same time look like a puppet: let one side start, do more, or stay." },
  { title: "Shoulders carry the attitude", text: "Low and back is sure. Low and forward is spent or sorry. High and forward hides something or is cold. High and back is a fright. One up is a doubt or a joke. They lift on the breath before a strong word and drop on the word." },
  { title: "Conversation is smaller than acting", text: "A person talking to someone keeps one posture for a whole thought. The want is in how the chest leans, where the shoulders are and where the eyes go. Gestures come from the elbow, stay between waist and chest, and most words get none. Change the pose when the thought changes, not when the sentence does." },
  { title: "The listener is acting too", text: "They stay almost still, tip the head, breathe, and answer with the face a moment after the point lands. A look away starts a thought and a look back ends it." },
  { title: "Eyes first, then the body", text: "Eyes, head, chest, hips, in that order, when someone decides to move. The other way round when something moves them. If the eyes stay on something else, the body does the job badly, and that is a character." },
  { title: "A pause before a reaction", text: "News takes a moment to land. Hold two to six frames of nothing between the cause and the first sign of it. The bigger the shock, the stiller that moment; then the body closes before it bursts." },
  { title: "Business shows who they are", text: "What happens just before and just after an action says more than the action: a glance back, a hand that tests the seat, a skirt smoothed, no glance at all." },
  { title: "Contrast and stillness", text: "Fast against slow, a heavy body against delicate hands. After a big moment do almost nothing. A hold floats a little and never freezes." },
  { title: "Every ball draws an arc", text: "A head going across dips under, in a U. A hand is drawn in and low before it goes out, and comes home by another way." },
  { title: "Speech is movement", text: "One strong word per phrase. The head lifts before it, scoops under on it and comes up on the far side. The hand reaches each turn about four frames after the head." },
  { title: "Loose parts are late", text: "Hair, cloth and chains start late, pass the stop and swing back." },
];

const f = (v: number) => String(Math.round(v * 100) / 100).replace(/^(-?)0\./, "$1.");
const MEASURED: PoseId[] = ["stand", "sit", "crouch", "kneel", "kneel-both", "kneel-low", "sit-back", "reach-low", "push-lean", "punch-back", "stretch", "droop", "lie"];
const poseTable = MEASURED.map((id) => `- ${id}: ${BALLS.map((b) => `${b} ${POSES[id].balls[b].map(f).join(",")}`).join(" · ")}`).join("\n");

export const BEAT_SKILL = `ACTING AND ANIMATION SKILL
A character is seven balls (hips, chest, head, handL, handR, footL, footR) with elbows, knees and shoulders between them.
${PRINCIPLES.map((p) => `- ${p.title}. ${p.text}`).join("\n")}

READING A THIN DIRECTION
The person directing may not be an animator. "Character sits" is a complete request. Before you pose anything, decide as a director would, and write it in "reading" in one or two plain sentences:
1. Who is this? Use their manner, build and name, and what they were just doing. With nothing to go on, choose something specific that fits the scene, never "neutral".
2. What do they want, and is it easy for them?
3. Which one moment is the beat about? That is the action: the furthest from rest, with the clearest change of speed.
4. What small business before or after shows who they are?
5. Which part leads, and what do the shoulders do?
6. Where does the energy come from, and how much is left at the end?
Stay inside what was asked: add attitude and business, not plot. When the direction is specific, follow it exactly.

MANNERS (how kinds of people do anything)
${MANNERS.map((m) => `- ${m.id}: ${m.principle}`).join("\n")}

WHAT A SPEAKER WANTS (posture under the words)
${Object.entries(AIM_POSTURE).map(([id, a]) => `- ${id}: ${a.blurb}`).join("\n")}

NUMBERS
- In the air: seconds = 2 × √(2 × height / 9.8). A drop takes half of that.
- Walk 1.4 m/s, run 5 m/s, sneak 0.6 m/s.
- Wind-up 0.1 to 0.2 s when quick, 0.3 to 0.6 s when heavy or elegant. A hit or a drop onto a seat 0.13 to 0.25 s. The squash after it comes 0.06 to 0.15 s later. Coming back from it 0.35 to 0.9 s.
- Hold the pose that matters 0.3 s or more.

DIRECTING THE PHYSICS (every beat of a character)
- Set three stances: windup, action (only on the ground) and end. The start is wherever the body is. Springs, weight and gravity make the rest, including the timing: the seconds you give are replaced, except for steps and spoken lines.
- Units are body heights from the floor point the character stands on when the beat begins: x = its left, y = up, z = the way it faces then. These axes stay put while it moves and turns. "turn" is degrees turned from that first facing, positive towards its left.
- Give hips, head, hands and feet. The chest, elbows and knees follow. Hips to head is .28 folded to .45 stretched, .42 standing. A hand reaches .5 from the chest, a foot .5 from the hips.
- A foot or hand that keeps still has exactly the same numbers in every stance. The scene tells you where the balls are when the beat begins; carry on from there. What the body rests on is a surface: hips sit .085 above it, hands and feet .03.
- Quiet acting is the same, only smaller: a wind-up of .02 to .05 the other way, power .5 to .8, and the action held (holdAction) for as long as it is stayed in. Looking: the wind-up looks slightly away or down, the action looks at it.
- Sitting: the wind-up tips the head forward and the hips back over the feet, the action is the hips meeting the seat with the trunk folded, the end sits up again. Kneeling: the foot goes about .22 behind the hip, the hips to .28.
- A wave, a nod or a shake is one beat: wind-up at one side, action at the other, "again" for the repeats.
- The wind-up goes against the action. For a jump the hips sink to .26 to .32 and .06 to .12 back over planted feet, the head comes forward to about .17 ahead and .63 up, the hands go behind. Deeper stores more: .40 is a hop, .24 is all it has.
- For a hit, turn the hips away 30 to 60 degrees, take the hand or foot back and lift the front foot. The action is the frame of contact: hips turned through, weight on the front foot, the limb at full reach. Measure the distance: the hand gets .5 from the chest, the foot .5 from the hips.
- In the air, the end pose is the landing: feet where they land, on top of a thing if it lands on it. Jump distance up to about 1.6 body heights, a step in an action up to .7.
- touch names the object and the limb: hit, push (both hands, stand .4 in front of its face), throw (must already be in that hand), catch, pick. The object then moves by itself.
- snap .3 for cartoon action, 0 for weight, -.3 for menace. Hold the wind-up 1 to 4 frames, the action 0 to 6 when it is the drawing to remember.
- A fall: draw the last thing the body tries, then set fall.
- Chain beats of this kind so each starts while the last one settles, about half way through.

REAL POSES to measure yours against (standing on the spot)
${poseTable}

FACES
- Choose eyes and mouth for the thought. A change of thought is a new beat. With speech the words move the mouth; set the mouth only for a look the words must not break.`;

export const mannerWords = (el: Pick<AnimElement, "manner">) => MANNERS.find((m) => m.id === el.manner)?.id;
export const STYLE_NOTES = Object.entries(STYLES).map(([id, s]) => ({ id: id as keyof typeof STYLES, ...s }));
