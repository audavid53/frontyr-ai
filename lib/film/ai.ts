// What the AI is asked for when it writes a film, and how its answer becomes the same story the offline reader makes.
// A film of any length is written in two goes: an outline of its scenes, then the beats of one scene at a time.
import { z } from "zod";
import { CAMERA_SKILL } from "@/lib/beats/camera-skill";
import { DIRECTOR_CORE } from "@/lib/ai/prompts";
import type { ReadScene, ReadStory } from "./read";
import { PACES } from "./types";

export const OutlineAI = z.object({
  title: z.string(),
  logline: z.string(),
  tone: z.string(),
  characters: z.array(z.object({ name: z.string().describe("one or two words, used exactly like this in every scene"), description: z.string().describe("age, build, clothes and one habit: what a drawing needs") })),
  places: z.array(z.object({ name: z.string(), description: z.string().describe("what is there, the light, the time of day") })),
  scenes: z.array(
    z.object({
      name: z.string().describe("two to five words"),
      place: z.string().describe("the name of one of the places"),
      who: z.array(z.string()),
      summary: z.string().describe("one or two sentences: who wants what, and what is different at the end"),
      pace: z.enum(PACES).describe("fast: a cut every 2 to 3 seconds; slow: long flowing shots; steady: between"),
    }),
  ),
  more: z.boolean().describe("true when the story needs more scenes after these"),
});
export const SceneAI = z.object({
  beats: z.array(
    z.object({
      action: z.string().describe("one short sentence in the present tense: one thing somebody does. Empty only when the beat is just a line"),
      who: z.array(z.string()).describe("names, the one who acts first"),
      sound: z.string().describe("the one sound that matters, as a sound designer would order it: 'Heavy boots on wet concrete'. Empty when it is silent"),
      lines: z.array(z.object({ who: z.string(), text: z.string(), delivery: z.string().describe("how it is said, in two or three words") })),
      shot: z.string().describe("only when the framing matters: size, angle and at most one move, such as 'close-up, low angle, slow push in'. Otherwise empty"),
    }),
  ),
});

export const OUTLINE_INSTRUCTIONS = `${DIRECTOR_CORE}

Plan a film as a list of SCENES. One scene is one place and one stretch of time in which something changes.
- Follow the person's own story and order. Keep every name, place and line they gave. Fill gaps, never replace.
- There is no length limit. Use as many scenes as the story needs: one or two for a single moment, a dozen for a short, more for a long film. If they name a length, plan about one scene per 20 to 60 seconds of it.
- Return at most 24 scenes. If the story goes on, set "more" to true and stop at a natural break; you will be asked to go on from there.
- Give each scene a pace from what happens in it, and let the paces differ.
- Characters: only those who are seen. Things and crowds are not characters.`;

export const SCENE_INSTRUCTIONS = `${DIRECTOR_CORE}

Write ONE scene as a simple script: a list of beats. A beat is one action and what is heard with it, nothing else.
- Plain, short, physical. "Mia jumps over the crate." Not what she feels, but what she does because of it.
- One verb per beat wherever possible, from what a body can do: walk, run, jump, sit, crouch, turn, look, point, push, pick up, throw, kick, fall, wave, and so on. Say where: "to the door", "behind the desk", "beside Tom".
- Use the characters' names in every action. Start the scene by saying who is where.
- Lines are short enough to say in one breath. A beat may have an action and a line together.
- Sound: one specific sound per beat, or none. Never music.
- Leave "shot" empty unless the framing carries meaning. The app's camera rules frame everything else.
- 4 to 14 beats, more only when the scene truly needs them.

For the shots you do ask for:
${CAMERA_SKILL}`;

/** The outline as a story whose scenes have no beats yet. */
export const outlineStory = (o: z.infer<typeof OutlineAI>): ReadStory & { more: boolean; logline: string; tone: string } => ({
  title: o.title, logline: o.logline, tone: o.tone, more: o.more,
  characters: o.characters.slice(0, 40), places: o.places.slice(0, 60),
  scenes: o.scenes.slice(0, 24).map((s): ReadScene => ({ name: s.name, place: s.place, summary: s.summary, pace: s.pace, beats: [] })),
});
export const sceneBeats = (s: z.infer<typeof SceneAI>): ReadScene["beats"] => s.beats.slice(0, 60).filter((b) => b.action.trim() || b.lines.some((l) => l.text.trim())).map((b) => ({ ...b, lines: b.lines.map((l) => ({ ...l, text: l.text.replace(/^[“"]|[”"]$/g, "") })) }));
