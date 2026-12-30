import { z } from "zod";
import { deleteLibraryItem, getLibraryItem, saveLibraryItem } from "@/lib/server/db";
import { features } from "@/lib/server/env";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";

type Ctx = { params: Promise<{ id: string }> };
/** A device whose clock runs ahead must not win over every later change. */
const Time = z.iso.datetime().transform((t) => (Date.parse(t) > Date.now() + 60_000 ? new Date().toISOString() : t));
const Envelope = { v: z.literal(1), id: z.string().min(1).max(64), name: z.string().max(200), updatedAt: Time };
const Card = z.object({ id: z.string().max(200), name: z.string().max(200) }).passthrough();
const Body = z.discriminatedUnion("kind", [
  z.object({ ...Envelope, kind: z.literal("character"), character: Card }),
  z.object({ ...Envelope, kind: z.literal("place"), place: Card }),
  z.object({ ...Envelope, kind: z.literal("scene"), scene: Card, characters: z.array(Card).max(200), place: Card.optional() }),
]);

async function owner() {
  const user = await requireUser();
  if (user.guest) throw new HttpError(403, "Sign in to keep your library in the cloud.");
  if (!features.db) throw new HttpError(501, "Cloud sync is not configured (SUPABASE_URL, SUPABASE_SECRET_KEY).");
  return user;
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await owner();
    const item = await getLibraryItem(user.id, (await ctx.params).id);
    if (!item) throw new HttpError(404, "Not found");
    return json({ item }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    const user = await owner();
    if (!(await limit(user.id, "library", 300, 60))) throw new HttpError(429, "Too many changes at once. Try again shortly.");
    const item = await readBody(req, Body as unknown as z.ZodType<z.infer<typeof Body>>);
    if (item.id !== (await ctx.params).id) throw new HttpError(400, "id mismatch");
    await saveLibraryItem(user.id, item);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  try {
    const user = await owner();
    const at = Time.safeParse(req.headers.get("x-deleted-at"));
    await deleteLibraryItem(user.id, (await ctx.params).id, at.success ? at.data : new Date().toISOString());
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
