import { errorResponse, json, requireUser } from "@/lib/server/http";
import { getBalance, PRICES } from "@/lib/server/credits";
import { features } from "@/lib/server/env";
import { availableOptions } from "@/lib/server/video";
import { imageModels } from "@/lib/server/images";

export async function GET() {
  try {
    const user = await requireUser();
    return json(
      {
        balance: await getBalance(user.id),
        prices: PRICES,
        video: features.video && !user.guest,
        videoOptions: features.video ? availableOptions() : [],
        images: imageModels(),
        audio: features.audio,
        effects: features.effects ? !user.guest : features.audio,
        ownEffects: features.effects,
        /** The user's own voices, and whether new ones can be made (that needs a transcript of the agreement). */
        voices: features.voices && !user.guest,
        cloning: features.voices && features.ai && !user.guest,
        casting: features.casting && !user.guest,
        tripo: features.tripo && !user.guest,
        motion: { unimate: features.unimate && !user.guest, blender: features.blender && !user.guest },
        billing: features.billing && !user.guest,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
