import { errorResponse, json, requireUser } from "@/lib/server/http";
import { listLibrary } from "@/lib/server/db";

/** What the person's library holds, without its contents: enough to see what is newer where. */
export async function GET() {
  try {
    const user = await requireUser();
    const items = user.guest ? null : await listLibrary(user.id);
    return json({ sync: !!items, items: items ?? [] }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
