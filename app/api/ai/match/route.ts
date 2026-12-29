import { z } from "zod";
import { structured } from "@/lib/ai/openai";
import { PRICES } from "@/lib/server/credits";
import { features } from "@/lib/server/env";
import { aiRoute } from "@/lib/server/http";
import { ownPath, signedUrl } from "@/lib/server/storage";
import { PERSON_INSTRUCTIONS, PersonAI, PLACE_INSTRUCTIONS, PlaceAI } from "@/lib/world/match";

export const maxDuration = 300;

// The 3D stand-in of a character or a place, read from its picture.
const Body = z.object({
  kind: z.enum(["character", "place"]),
  name: z.string().max(120),
  words: z.string().max(4000).default(""),
  picture: z.string().max(4_000_000).refine((s) => s.startsWith("data:image/") || s.startsWith("/media/"), "must be a picture of yours"),
});

export const POST = aiRoute(
  Body,
  async (b, user) => {
    if (!features.ai) return { offline: true };
    const url = b.picture.startsWith("/media/") ? await signedUrl(ownPath(b.picture, user.id), 600) : b.picture;
    const ask = { input: `${b.kind === "place" ? "Place" : "Character"}: ${b.name}\n${b.words}`, images: [{ url }], effort: "low" as const, timeoutMs: 130_000 };
    return b.kind === "place" ? { offline: false, place: await structured({ schema: PlaceAI, name: "place_match", instructions: PLACE_INSTRUCTIONS, ...ask }) } : { offline: false, person: await structured({ schema: PersonAI, name: "person_match", instructions: PERSON_INSTRUCTIONS, ...ask }) };
  },
  { credits: PRICES.vision, reason: "match" },
);
