import { z } from "zod";
import { structured } from "@/lib/ai/openai";
import { OutlineAI, outlineStory, OUTLINE_INSTRUCTIONS, SceneAI, sceneBeats, SCENE_INSTRUCTIONS } from "@/lib/film/ai";
import { features } from "@/lib/server/env";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";

export const maxDuration = 300;

const text = (n: number) => z.string().trim().max(n);
const Body = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("outline"), idea: text(60_000).min(3, "Tell us a little more about the idea."), aspect: text(16), before: text(20_000).default(""), cast: text(20_000).default("") }),
  z.object({ mode: z.literal("scene"), film: text(20_000), scene: text(8000).min(2), before: text(4000).default(""), after: text(2000).default(""), now: text(12_000).default(""), notes: text(2000).default("") }),
]);

/** The script of a film: the list of its scenes, or the beats of one of them. */
export const POST = aiRoute(
  Body,
  async (b) => {
    if (!features.ai) return { offline: true, data: null };
    if (b.mode === "outline") {
      const o = await structured({ schema: OutlineAI, name: "film_outline", instructions: OUTLINE_INSTRUCTIONS, input: `Picture shape: ${b.aspect}\n\n${b.before ? `The film so far. Go on after its last scene and do not repeat it:\n${b.before}\n\n` : ""}${b.cast ? `Already chosen by the person. Use these characters and places under exactly these names, as they are described, and give every one of these characters a part. Do not invent others in their place; add one only when the story needs it:\n${b.cast}\n\n` : ""}What the person wrote:\n${b.idea}`, timeoutMs: 270_000, retries: 0 });
      return { offline: false, data: outlineStory(o) };
    }
    const s = await structured({
      schema: SceneAI, name: "film_scene", instructions: SCENE_INSTRUCTIONS, fast: true, effort: "medium", timeoutMs: 180_000, retries: 0,
      input: [`THE FILM\n${b.film}`, b.before && `HOW THE SCENE BEFORE ENDS\n${b.before}`, `THIS SCENE\n${b.scene}`, b.after && `WHAT COMES AFTER\n${b.after}`, b.now && `THE SCENE AS IT IS NOW\n${b.now}`, b.notes && `THE DIRECTOR ASKS\n${b.notes}\nChange what this calls for and keep the rest word for word.`].filter(Boolean).join("\n\n"),
    });
    return { offline: false, data: { beats: sceneBeats(s) } };
  },
  { credits: PRICES.script, reason: "film" },
);
