// The moves in the side panel. A move is a short list of key poses placed in the three parts of a beat
// (anticipation, action, settle). Everything else (how long, how heavy, which path, which feeling) comes
// from the beat's own properties, so one move covers many performances.
import type { Vec3 } from "@/lib/types";
import type { Ball, PathShape, Spacing } from "./types";
import type { PoseId } from "./poses";

export type Phase = "antic" | "action" | "settle";
export interface MoveKey {
  phase: Phase;
  at: number;
  pose: PoseId;
  /** How far towards the pose, before weight and style (default 1). */
  amount?: number;
  /** Deeper when heavy, shallower when light. */
  byWeight?: boolean;
}
export interface Move {
  id: string;
  label: string;
  group: "Travel" | "Body" | "Arms and head" | "Speech" | "Objects";
  /** Words that mean this move. */
  verbs: string[];
  /** The part of the body it takes over; the rest carries on with whatever it was doing. */
  region: "body" | "arms" | "head" | "voice" | "prop";
  keys: MoveKey[];
  /** Steps along the path instead of key poses. */
  gait?: "walk" | "run" | "sneak";
  /** The action ends in a hit: things squash. */
  impact?: number;
  /** In the air during the action. */
  airborne?: boolean;
  /** Poses are drawn for travel to its left; mirrored when it goes right. */
  sided?: boolean;
  /** How far through the action the turn is finished (default 0.8). */
  turnBy?: number;
  /** Ends in the pose of the last key unless the beat names another. */
  end?: PoseId;
  dur: number;
  antic: number;
  settle: number;
  path: PathShape;
  to: Vec3;
  height: number;
  spacing: Spacing;
  driver: Ball;
  words: { antic: string; action: string; settle: string; force: string };
}

const k = (phase: Phase, at: number, pose: PoseId, extra: Partial<MoveKey> = {}): MoveKey => ({ phase, at, pose, ...extra });
const move = (m: Partial<Move> & Pick<Move, "id" | "label" | "group" | "verbs" | "keys" | "dur" | "antic" | "settle" | "words">): Move => ({ region: "body", path: "none", to: [0, 0, 0], height: 0, spacing: "ease-in-out", driver: "hips", ...m });

export const MOVES: Move[] = [
  move({
    id: "walk", label: "Walk", group: "Travel", verbs: ["walk", "stroll", "wander", "march", "step", "approach", "enter", "pace", "stride", "shuffle"], gait: "walk", keys: [],
    dur: 2.4, antic: 0.2, settle: 0.35, path: "straight", to: [2.4, 0, 0], driver: "hips",
    words: { antic: "Weight shifts onto the back foot.", action: "Walks", settle: "The last step closes and the body rises over it.", force: "The back foot pushes; the hips lead." },
  }),
  move({
    id: "run", label: "Run", group: "Travel", verbs: ["run", "dribble", "sprint", "dash", "chase", "race", "flee", "rush", "jog", "flash", "zip"], gait: "run", keys: [k("antic", 0.8, "crouch", { amount: 0.6 })],
    dur: 1.8, antic: 0.25, settle: 0.4, path: "straight", to: [5, 0, 0], driver: "hips",
    words: { antic: "Drops and leans back before going.", action: "Runs", settle: "Skids up, chest still carrying forward, then rocks back.", force: "Each foot drives off the ground." },
  }),
  move({
    id: "sneak", label: "Sneak", group: "Travel", verbs: ["sneak", "creep", "tiptoe", "prowl", "stalk"], gait: "sneak", keys: [],
    dur: 3, antic: 0.3, settle: 0.4, path: "straight", to: [1.8, 0, 0], driver: "footL",
    words: { antic: "Shrinks down and checks around.", action: "Sneaks", settle: "Freezes low.", force: "The toe tests the ground before the weight follows." },
  }),
  move({
    id: "jump", label: "Jump", group: "Travel", verbs: ["jump", "hop", "vault", "bound"], airborne: true, impact: 1,
    keys: [k("antic", 0.75, "wind-up", { byWeight: true }), k("antic", 1, "stretch", { amount: 0.85 }), k("action", 0.45, "tuck"), k("action", 0.93, "reach"), k("settle", 0.25, "crouch", { byWeight: true }), k("settle", 0.65, "stretch", { amount: 0.18 })],
    dur: 1.6, antic: 0.45, settle: 0.6, path: "arc", to: [1.4, 0, 0], height: 0.6, spacing: "constant", driver: "footL",
    words: { antic: "Sinks, arms swing back.", action: "Jumps", settle: "Lands toes first, sinks into a crouch, comes up.", force: "Both feet push off the ground." },
  }),
  move({
    id: "leap", label: "Leap aside", group: "Travel", verbs: ["leap", "spring", "swing off", "push off", "swing forward", "swing from", "swing through", "sling"], airborne: true, impact: 1, sided: true, turnBy: 0.2, end: "present",
    keys: [k("antic", 0.8, "trunk-push"), k("action", 0.2, "launch"), k("action", 0.6, "split"), k("action", 0.87, "land-reach"), k("settle", 0.08, "contact"), k("settle", 0.29, "low", { byWeight: true }), k("settle", 0.53, "rise-tall"), k("settle", 0.8, "dip")],
    dur: 1.25, antic: 0.12, settle: 0.75, path: "arc", to: [1.4, 0, 0], height: 0.22, spacing: "constant", driver: "hips",
    words: { antic: "Hips swing away while the hands and feet hold on.", action: "Leaps clear", settle: "Lands one foot at a time, sinks, stretches tall and drops into a pose.", force: "One foot kicks off; the hips lead." },
  }),
  move({
    id: "slide", label: "Slide down", group: "Travel", verbs: ["slide", "slip down", "climb down", "shimmy", "descend"], impact: 1, end: "trunk-squash",
    keys: [k("antic", 0.5, "hug", { amount: 0.9 }), k("action", 0, "hug"), k("action", 0.9, "hug")],
    dur: 1.1, antic: 0.35, settle: 0.14, path: "straight", to: [0, -3, 0], spacing: "constant", driver: "footL",
    words: { antic: "Holds on at the top.", action: "Slides down", settle: "Feet jam at the bottom and the hips drop almost to the heels.", force: "Gravity pulls; the feet stop first." },
  }),
  move({
    id: "fall", label: "Fall over", group: "Travel", verbs: ["fall", "trip", "tumble", "collapse", "faint", "slip"], impact: 1.2, end: "lie",
    keys: [k("antic", 0.7, "flail", { amount: 0.5 }), k("action", 0.55, "flail"), k("settle", 0.12, "lie"), k("settle", 0.4, "lie", { amount: 0.86 })],
    dur: 1.3, antic: 0.35, settle: 0.5, path: "straight", to: [0, 0, -0.5], spacing: "ease-in", driver: "chest",
    words: { antic: "Teeters, arms out.", action: "Falls over", settle: "Hits, bounces once, lies still.", force: "Balance goes; gravity does the rest." },
  }),
  move({
    id: "sit", label: "Sit down", group: "Body", verbs: ["sit", "take a seat", "perch"], impact: 0.5, end: "sit",
    keys: [k("antic", 0.7, "stretch", { amount: 0.14 }), k("action", 0.5, "sit-back"), k("settle", 0.3, "sit", { amount: 1.1 }), k("settle", 0.65, "sit", { amount: 0.93 })],
    dur: 1.6, antic: 0.35, settle: 0.5, spacing: "ease-in",
    words: { antic: "Rises a little and checks behind.", action: "Sits down", settle: "Sinks into the seat and rebounds a little.", force: "The hips lead back and down; the chest leans forward to balance." },
  }),
  move({
    id: "rise", label: "Stand up", group: "Body", verbs: ["stand up", "stand", "rise", "get up", "straighten"], end: "stand",
    keys: [k("antic", 0.8, "sit-back", { amount: 0.8 }), k("action", 0.5, "crouch", { amount: 0.7 }), k("settle", 0.35, "stretch", { amount: 0.15 })],
    dur: 1.3, antic: 0.35, settle: 0.4, driver: "chest",
    words: { antic: "The chest tips over the feet.", action: "Stands up", settle: "Goes slightly past tall, then relaxes.", force: "Legs push once the weight is over the feet." },
  }),
  move({
    id: "crouch", label: "Crouch", group: "Body", verbs: ["crouch", "duck", "squat", "hide", "cower"], end: "crouch",
    keys: [k("antic", 0.7, "stretch", { amount: 0.18 }), k("settle", 0.35, "crouch", { amount: 1.12 })],
    dur: 0.8, antic: 0.15, settle: 0.3,
    words: { antic: "A small lift.", action: "Drops into a crouch", settle: "Goes a little too low and comes back.", force: "The knees let go." },
  }),
  move({
    id: "kneel", label: "Kneel, one knee", group: "Body", verbs: ["kneel", "take a knee", "genuflect", "propose"], impact: 0.35, end: "kneel",
    keys: [k("antic", 0.7, "stretch", { amount: 0.16 }), k("action", 0.55, "kneel-low"), k("settle", 0.3, "kneel", { amount: 1.05 }), k("settle", 0.65, "kneel", { amount: 0.97 })],
    dur: 1.5, antic: 0.25, settle: 0.5, spacing: "ease-in",
    words: { antic: "Rises a little and draws one foot back.", action: "Goes down on one knee", settle: "The knee takes the weight, the chest dips and comes back up.", force: "The back knee meets the ground; the front foot steers." },
  }),
  move({
    id: "kneel-both", label: "Kneel, both knees", group: "Body", verbs: ["drop to the knees", "fall to the knees", "pray", "beg"], impact: 0.6, end: "kneel-both",
    keys: [k("antic", 0.7, "stretch", { amount: 0.1 }), k("action", 0.6, "kneel-low"), k("settle", 0.3, "kneel-both", { amount: 1.05 }), k("settle", 0.65, "kneel-both", { amount: 0.97 })],
    dur: 1.6, antic: 0.25, settle: 0.6, spacing: "ease-in",
    words: { antic: "The breath goes in.", action: "Sinks to both knees", settle: "The hips drop towards the heels, then the back lengthens.", force: "The knees give; the ground stops them." },
  }),
  move({
    id: "cheer", label: "Cheer", group: "Body", verbs: ["cheer", "celebrate", "rejoice"], end: "cheer",
    keys: [k("antic", 0.7, "crouch", { amount: 0.8 }), k("action", 0.6, "cheer", { amount: 1.1 }), k("settle", 0.3, "crouch", { amount: 0.25 }), k("settle", 0.6, "cheer", { amount: 1.04 })],
    dur: 1.2, antic: 0.3, settle: 0.5, driver: "chest",
    words: { antic: "Gathers down.", action: "Throws both arms up", settle: "Bounces once and holds.", force: "Up from the legs through the chest." },
  }),
  move({
    id: "turn", label: "Turn around", group: "Body", verbs: ["turn", "spin", "pivot", "face"], end: "stand",
    keys: [k("antic", 0.7, "crouch", { amount: 0.25 }), k("action", 0.5, "tuck", { amount: 0.2 })],
    dur: 0.9, antic: 0.2, settle: 0.3, driver: "head",
    words: { antic: "Eyes go first.", action: "Turns", settle: "The shoulders arrive last.", force: "The head leads, then chest, then hips." },
  }),
  move({
    id: "punch", label: "Punch", group: "Body", verbs: ["punch", "hit", "strike", "swing at", "jab"], impact: 0.4, end: "stand",
    keys: [k("antic", 0.8, "punch-back"), k("action", 0.5, "punch-out", { amount: 1.08 }), k("action", 1, "punch-out"), k("settle", 0.35, "punch-out", { amount: 0.85 })],
    dur: 1.1, antic: 0.4, settle: 0.5, spacing: "snap-hold", driver: "hips",
    words: { antic: "Winds up, shoulders turned away.", action: "Hits", settle: "Holds the contact, then recovers.", force: "Hips turn, then the shoulder, then the fist." },
  }),
  move({
    id: "push", label: "Push", group: "Body", verbs: ["push", "shove", "press", "lean on"], end: "push-lean",
    keys: [k("antic", 0.7, "crouch", { amount: 0.5 }), k("action", 0.3, "push-lean")],
    dur: 1.6, antic: 0.3, settle: 0.3, path: "straight", to: [0, 0, 0.5], driver: "footR",
    words: { antic: "Sets the back foot.", action: "Pushes", settle: "Leans, arms locked.", force: "The back foot drives into the ground." },
  }),
  move({
    id: "pick", label: "Pick up", group: "Body", verbs: ["pick", "grab", "lift", "collect", "take"], end: "stand",
    keys: [k("antic", 0.7, "crouch", { amount: 0.3 }), k("action", 0.6, "reach-low"), k("action", 1, "reach-low", { amount: 0.96 }), k("settle", 0.5, "crouch", { amount: 0.5 })],
    dur: 1.6, antic: 0.25, settle: 0.6,
    words: { antic: "Looks at it.", action: "Bends and takes it", settle: "Comes up with the legs.", force: "The knees bend; the back stays long." },
  }),
  move({
    id: "guard", label: "Guard", group: "Body", verbs: ["guard", "defend", "block", "mark"], end: "guard",
    keys: [k("antic", 0.8, "crouch", { amount: 0.6 }), k("action", 0.2, "guard"), k("action", 0.45, "guard-high"), k("action", 0.72, "guard"), k("action", 0.95, "guard-high", { amount: 0.9 })],
    dur: 2, antic: 0.2, settle: 0.3, path: "none", spacing: "ease-in-out", driver: "hips",
    words: { antic: "Drops low, eyes on the ball.", action: "Guards, arms out", settle: "Stays low, ready to go.", force: "Off the inside edge of the foot, hips level." },
  }),
  move({
    id: "dunk", label: "Dunk", group: "Travel", verbs: ["dunk", "slam dunk", "slam the ball"], airborne: true, impact: 1.1,
    keys: [k("antic", 0.75, "wind-up", { byWeight: true }), k("action", 0.34, "dunk-up", { amount: 0.8 }), k("action", 0.56, "dunk-up", { amount: 1.04 }), k("action", 0.72, "dunk-down"), k("action", 0.95, "reach"), k("settle", 0.28, "crouch", { byWeight: true }), k("settle", 0.65, "stretch", { amount: 0.14 })],
    dur: 1.9, antic: 0.35, settle: 0.6, path: "arc", to: [2.4, 0, 0], height: 0.95, spacing: "constant", driver: "handR",
    words: { antic: "Gathers the ball and sinks.", action: "Flies up and dunks", settle: "Lands, sinks deep and comes up.", force: "One long push off the floor into the hand." },
  }),
  move({
    id: "swing", label: "Swing a racket", group: "Arms and head", region: "arms", verbs: ["swing", "serve", "smash the shuttlecock", "hit the shuttlecock", "bat the shuttlecock", "hit it back", "bat it", "return it", "lob", "play badminton", "play tennis", "rally"], end: "stand",
    keys: [k("antic", 0.8, "swing-back"), k("action", 0.5, "swing-out", { amount: 1.06 }), k("action", 0.9, "swing-out", { amount: 0.8 })],
    dur: 0.9, antic: 0.32, settle: 0.3, spacing: "snap-hold", driver: "handR",
    words: { antic: "The racket drops behind the shoulder.", action: "Swings through", settle: "The arm carries on across the body.", force: "The hips open first and the wrist arrives last." },
  }),
  move({
    id: "selfie", label: "Take a selfie", group: "Arms and head", region: "arms", verbs: ["take a selfie", "selfie", "film themselves", "hold up her phone", "hold up his phone", "hold up their phone", "hold up a phone", "hold up the phone"], end: "selfie",
    keys: [k("antic", 0.8, "present", { amount: 0.4 }), k("action", 0.6, "selfie", { amount: 1.05 })],
    dur: 1.8, antic: 0.25, settle: 0.4, driver: "handR",
    words: { antic: "Lifts the phone.", action: "Holds the phone out and poses", settle: "Holds still for the picture.", force: "The arm goes out and the head tips in." },
  }),
  move({
    id: "soar", label: "Fly", group: "Travel", verbs: ["soar", "fly", "zoom", "swoop"], airborne: true, end: "fly",
    keys: [k("antic", 0.8, "wind-up"), k("action", 0.25, "fly", { amount: 0.9 }), k("action", 0.7, "fly", { amount: 1.05 })],
    dur: 2, antic: 0.2, settle: 0.2, path: "straight", to: [6, 1.5, 0], spacing: "constant", driver: "handR",
    words: { antic: "Coils.", action: "Flies, fist first", settle: "Holds the line of the body.", force: "The fist pulls the body behind it." },
  }),
  move({
    id: "glide", label: "Fly, arms back", group: "Travel", verbs: ["glide", "fly on a beam", "jet along"], airborne: true, end: "glide",
    keys: [k("antic", 0.8, "wind-up"), k("action", 0.12, "glide", { amount: 0.95 }), k("action", 0.7, "glide", { amount: 1.04 })],
    dur: 2, antic: 0.2, settle: 0.2, path: "straight", to: [6, 0.5, 0], spacing: "constant", driver: "chest",
    words: { antic: "Coils.", action: "Flies head first, arms along the body", settle: "Holds the line of the body.", force: "The chest leads and the legs trail." },
  }),
  move({
    id: "hero-land", label: "Hero landing", group: "Travel", verbs: ["land like a hero", "crash down", "slam into the ground", "slam down", "land beside", "land next to", "land in front of", "jump down", "drop out of the sky"], impact: 1.6, end: "hero-land",
    keys: [k("action", 0.4, "tuck", { amount: 0.8 }), k("action", 0.88, "reach"), k("settle", 0.1, "hero-land", { amount: 1.1 }), k("settle", 0.4, "hero-land", { amount: 0.95 })],
    dur: 1.2, antic: 0.05, settle: 0.7, path: "straight", to: [0.8, -4, 0], spacing: "ease-in", driver: "hips",
    words: { antic: "Falls out of the sky.", action: "Comes down", settle: "Hits on one knee and a fist, and holds it.", force: "The whole weight into the ground." },
  }),
  // One physical action each. The rig plays these (lib/beats/actions.ts), so they carry no key poses of their own.
  ...([
    ["flip", "Flip", "Travel", ["flip", "backflip", "somersault", "cartwheel"], "Sinks deep and swings the arms back.", "Tucks and turns over", "Lands on both feet and sinks.", "The legs throw the body up, the tuck spins it."],
    ["spin-jump", "Spinning jump", "Travel", ["spin jump", "twirl", "pirouette"], "Coils away from the turn.", "Jumps and spins", "Lands and unwinds.", "The arms pull in, and the turn speeds up."],
    ["knocked", "Knocked back", "Travel", ["get knocked", "is knocked", "is hit", "is thrown", "be knocked"], "Folds around the hit.", "Flies backwards", "Hits the ground and lies there.", "Someone else's energy."],
    ["kick", "Kick", "Body", ["kick", "boot"], "The leg swings back, the arms open.", "Kicks through", "Steps down after the leg.", "The hip starts, the foot arrives last."],
    ["throw", "Throw", "Body", ["throw", "pitch", "hurl", "lob", "fling", "pass"], "Turns away and lifts the front foot.", "Steps in and throws", "The arm carries on and the back foot follows.", "Foot, hip, shoulder, hand, one after the other."],
    ["catch", "Catch", "Body", ["catch"], "Gets low, hands ready.", "Catches it", "The hand gives, then the body.", "The body soaks up what arrives."],
    ["lunge", "Lunge and reach", "Body", ["lunge", "dive", "reach", "stab", "thrust"], "Weight goes onto the back leg.", "Lunges", "Steps back under the hips.", "The back leg drives, the hand gets there last."],
    ["dodge", "Dodge", "Body", ["dodge", "sidestep", "evade", "swerve"], "A flick the wrong way.", "Drops aside", "Comes up, still turned to the danger.", "The hips go first, the head swings under."],
    ["slam", "Slam down", "Body", ["slam", "smash", "pound", "hammer", "chop"], "Up on the toes, both arms high.", "Brings both arms down", "Stays folded, then comes up.", "The whole weight falls into the hands."],
    ["stomp", "Stomp", "Body", ["stomp", "stamp"], "The knee comes up high.", "Stamps down", "The shock runs up the body.", "Gravity and the leg together."],
  ] as const).map(([id, label, group, verbs, antic, action, settle, force]) => move({ id, label, group, verbs: [...verbs], keys: [], impact: 0.4, dur: 1.6, antic: 0.45, settle: 0.7, ...(group === "Travel" ? { airborne: true, path: "arc" as const, to: [1.2, 0, 0] as Vec3, height: 0.6 } : {}), words: { antic, action, settle, force } })),
  move({
    id: "idle", label: "Hold pose", group: "Body", verbs: ["wait", "hold", "pose", "rest", "stand still", "pause"], keys: [],
    dur: 1.5, antic: 0, settle: 0.6,
    words: { antic: "", action: "Holds", settle: "Breathes.", force: "" },
  }),
  move({
    id: "wave", label: "Wave", group: "Arms and head", region: "arms", verbs: ["wave", "greet", "beckon"],
    keys: [k("antic", 0.8, "stand", { amount: 1.1 }), k("action", 0, "wave-out"), k("action", 0.25, "wave-in"), k("action", 0.5, "wave-out"), k("action", 0.75, "wave-in"), k("action", 1, "wave-out")],
    dur: 1.6, antic: 0.2, settle: 0.3, driver: "chest",
    words: { antic: "The arm dips.", action: "Waves", settle: "The hand falls back.", force: "From the shoulder; the hand arrives last." },
  }),
  move({
    id: "point", label: "Point", group: "Arms and head", region: "arms", verbs: ["point", "indicate", "gesture"], end: "point",
    keys: [k("antic", 0.8, "hands-on-hips", { amount: 0.6 }), k("action", 0.6, "point", { amount: 1.08 })],
    dur: 1, antic: 0.2, settle: 0.4, driver: "chest", spacing: "snap-hold",
    words: { antic: "The elbow draws back.", action: "Points", settle: "Goes slightly past and holds.", force: "The shoulder leads the hand." },
  }),
  move({
    id: "toss", label: "Toss and catch", group: "Arms and head", region: "arms", verbs: ["toss", "juggle"], end: "present",
    keys: [k("antic", 0.35, "contact"), k("antic", 0.9, "low"), k("action", 0.4, "rise-tall"), k("action", 1, "dip"), k("settle", 0.4, "present", { amount: 1.06 })],
    dur: 0.7, antic: 0.2, settle: 0.12, driver: "chest", spacing: "constant",
    words: { antic: "The hands dip with the landing.", action: "Tosses it up", settle: "The other hand takes it and gives.", force: "The body's rise throws it." },
  }),
  move({
    id: "shrug", label: "Shrug", group: "Arms and head", region: "arms", verbs: ["shrug"], end: "shrug",
    keys: [k("action", 0.6, "shrug", { amount: 1.12 })],
    dur: 1, antic: 0.15, settle: 0.35, driver: "chest",
    words: { antic: "The shoulders drop.", action: "Shrugs", settle: "The hands hang in the air.", force: "Shoulders first." },
  }),
  move({
    id: "look", label: "Look", group: "Arms and head", region: "head", verbs: ["look", "glance", "peek", "watch", "stare", "search"], end: "look-far",
    keys: [k("antic", 0.7, "droop", { amount: 0.4 }), k("action", 0.7, "look-far", { amount: 1.1 })],
    dur: 0.9, antic: 0.15, settle: 0.3, driver: "head", spacing: "snap-hold",
    words: { antic: "The head dips, eyes close.", action: "Looks", settle: "Holds the look.", force: "The eyes lead the head." },
  }),
  move({
    id: "nod", label: "Nod", group: "Arms and head", region: "head", verbs: ["nod", "agree"],
    keys: [k("antic", 0.8, "stretch", { amount: 0.2 }), k("action", 0.3, "droop"), k("action", 0.6, "stand"), k("action", 0.9, "droop", { amount: 0.6 })],
    dur: 0.9, antic: 0.12, settle: 0.25, driver: "head",
    words: { antic: "The chin lifts.", action: "Nods", settle: "Comes to rest.", force: "From the neck." },
  }),
  move({
    id: "listen", label: "Listen", group: "Arms and head", region: "head", verbs: ["listen", "consider", "take in"],
    keys: [k("antic", 0.8, "stand", { amount: 1 }), k("action", 0.2, "present", { amount: 0.35 }), k("action", 0.55, "present", { amount: 0.42 }), k("action", 0.68, "droop", { amount: 0.35 }), k("action", 0.8, "present", { amount: 0.4 }), k("settle", 0.5, "present", { amount: 0.36 })],
    dur: 2.4, antic: 0.2, settle: 0.5, driver: "head",
    words: { antic: "The eyes find the speaker.", action: "Listens, head a little to one side", settle: "One small nod, a beat after the point lands.", force: "The thought moves first, the head after it." },
  }),
  move({
    id: "talk", label: "Speak", group: "Speech", region: "voice", verbs: ["say", "speak", "talk", "tell", "ask", "reply", "shout", "yell", "whisper", "explain", "announce", "mutter", "argue"], keys: [],
    dur: 2.6, antic: 0.2, settle: 0.4, driver: "head", spacing: "constant",
    words: { antic: "Breathes in; the head lifts.", action: "Speaks", settle: "The last word hangs, then the hands float down.", force: "The strong word of each phrase drives the head down and under; the hand swings out after it." },
  }),
  move({
    id: "prop-toss", label: "Fly to a hand", group: "Objects", region: "prop", verbs: ["fly", "be tossed"], keys: [],
    dur: 0.5, antic: 0, settle: 0.1, path: "arc", height: 0.5, spacing: "constant",
    words: { antic: "", action: "Flies up", settle: "Is caught.", force: "Thrown by the hand that held it." },
  }),
  move({
    id: "prop-bounce", label: "Bounce", group: "Objects", region: "prop", verbs: ["bounce", "drop"], keys: [], impact: 1,
    dur: 2, antic: 0, settle: 0.3, path: "bounce", to: [2, 0, 0], height: 1.2, spacing: "constant",
    words: { antic: "", action: "Bounces", settle: "Loses height each time and stops.", force: "Gravity, and the ground." },
  }),
  move({
    id: "prop-roll", label: "Roll", group: "Objects", region: "prop", verbs: ["roll"], keys: [],
    dur: 1.8, antic: 0, settle: 0.4, path: "straight", to: [2.5, 0, 0], spacing: "ease-out",
    words: { antic: "", action: "Rolls", settle: "Rocks back and rests.", force: "A push at the start." },
  }),
  move({
    id: "prop-move", label: "Move", group: "Objects", region: "prop", verbs: ["move", "drive", "float", "slide"], keys: [],
    dur: 2, antic: 0.2, settle: 0.3, path: "straight", to: [3, 0, 0],
    words: { antic: "Rocks back.", action: "Moves", settle: "Stops and rocks forward.", force: "" },
  }),
];

const BY_ID = new Map(MOVES.map((m) => [m.id, m]));
export const moveOf = (id: string): Move => BY_ID.get(id) ?? BY_ID.get("idle")!;
export const isMove = (id: string) => BY_ID.has(id);
