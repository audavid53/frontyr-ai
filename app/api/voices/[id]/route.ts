import { errorResponse, json, requireUser } from "@/lib/server/http";
import { removeObject } from "@/lib/server/storage";
import { dropVoice, getVoice } from "@/lib/server/voices";

/** Deletes the voice, its recording and the agreement. Lines already spoken stay in the films they belong to. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const voice = await getVoice(user.id, (await ctx.params).id);
    // The recording first: if this fails, the voice stays listed and can be deleted again.
    await removeObject(voice.ref_path);
    await dropVoice(user.id, voice.id);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
