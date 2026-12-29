// What the app knows about camera work, as text for the AI that writes shots. shot-plan.ts carries the same rules
// out without an AI, and reviewSequence checks them. How they were found: docs/reference-camera.md.
import { PACE_INFO, PACES } from "./shot-plan";

export const CAMERA_SKILL = `CAMERA STANDARD (from the first idea to the last cut)

ORDER OF THINKING
1. The scene in one sentence: who wants what, and what is different when it ends. The one shot that shows that difference is the key shot. Give it the biggest size, the lowest angle or the longest hold, and spend nothing like it earlier.
2. Whose scene is it? The camera stands nearer to them, and shows what they see.
3. The pace of each passage, read from what happens in it. A scene may change pace; the change is worth more than the speed.
4. For each moment one question: what must be seen now? That is the subject of the shot. A new shot begins when the answer changes.
5. Then size, angle, place in the frame, and last of all movement.

PACE (seconds a shot lasts: least, usual, most)
${PACES.map((p) => `- ${PACE_INFO[p].label}: ${PACE_INFO[p].least}, ${PACE_INFO[p].usual}, ${PACE_INFO[p].most}. ${PACE_INFO[p].blurb}`).join("\n")}
- Fast can also mean one longer shot with several actions and a travelling camera. Quick cutting and busy camera moves together only confuse.
- Vary the lengths. After a run of short shots, hold one. Hold after the biggest hit.
- A series of steps (making, packing, searching) is a run of details, about a second each, under one continuing line of speech.

SIZE AND ANGLE
- Wide says where, full says what the body does, medium says how they deal with it, close says what it means to them.
- Open a new place wide, or open on a detail and show the place second. Go back to a wide when somebody enters, leaves or changes sides, and at least every sixth shot.
- Move closer as a conversation gets personal. Keep the closest shot for the strongest line.
- Low angle gives power, high angle takes it away. Eye level is the normal state, so that the others mean something.
- Show size and threat with depth: one of them large and near, the other tiny and far, in the same frame.

LAYOUT
- Subject on a third, with the empty side where they look or go. Centre only for a confrontation, a joke or a ceremony.
- Foreground, subject, background: three depths where the place allows it.
- Eyes on the upper third. Never cut the frame at the neck, knees or ankles.
- One thing to look at. Nobody stands between the camera and the face the shot is about.

THE CUT
- Every cut changes the subject, or the size by a clear step, or the angle by 30 degrees or more. Otherwise do not cut.
- Cut in the middle of a movement: leave when the wind-up has begun, arrive while it carries on.
- Stay on one side of the line between two people, or of the direction of travel. Whoever runs to the right keeps running to the right.
- Put the next point of interest near where the eye already is.
- A line may run on over the next picture. Show the listener when the line lands on them.
- Reasons to cut, strongest first: feeling, story, rhythm, where the eye is, screen direction, true space.

MOVEMENT
- The camera moves because someone moves, or because a thought grows. If you cannot say which, it stands still.
- It starts a moment after the subject and settles after them. Push in to the eyes.
- Push in: it gets serious. Pull back: they are left alone with it. Travel alongside: we go with them. Circle: power changes hands. Do not use the same move twice in a row.
- One move per shot, and in a fast passage fewer than half the shots have one of their own.`;
