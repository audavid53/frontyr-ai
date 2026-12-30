import "server-only";
import { dbError, must, rpc, supa } from "./supabase";

// One row keeps the project document (jsonb) per user, in Supabase Postgres.
// Schema: supabase/migrations/*.sql

export interface ProjectRow {
  id: string;
  title: string;
  updated_at: string;
  data?: unknown;
}

export async function upsertUser(u: { id: string; name: string; email?: string; picture?: string }) {
  const s = supa();
  if (!s) return;
  const { error } = await s.from("users").upsert({ id: u.id, name: u.name, email: u.email ?? null, picture: u.picture ?? null, last_seen_at: new Date().toISOString() });
  dbError(error);
}

/** An email account (password sign-in), matched case-insensitively. */
export async function findEmailUser(email: string): Promise<{ id: string; name: string; email: string; password_hash: string } | null> {
  const s = supa();
  if (!s) return null;
  const { data, error } = await s.from("users").select("id,name,email,password_hash").ilike("email", email.replace(/[%_\\]/g, "\\$&")).not("password_hash", "is", null).limit(1).maybeSingle();
  dbError(error);
  return (data as { id: string; name: string; email: string; password_hash: string } | null) ?? null;
}

export async function createEmailUser(u: { id: string; name: string; email: string; passwordHash: string }) {
  const s = supa();
  if (!s) return;
  const { error } = await s.from("users").insert({ id: u.id, name: u.name, email: u.email, password_hash: u.passwordHash });
  dbError(error);
}

export async function listProjects(userId: string): Promise<ProjectRow[]> {
  const s = supa();
  if (!s) return [];
  const { data, error } = await s.from("projects").select("id,title,updated_at").eq("user_id", userId).is("deleted_at", null).order("updated_at", { ascending: false }).limit(100);
  dbError(error);
  return (data ?? []) as ProjectRow[];
}

export async function getProject(userId: string, id: string): Promise<ProjectRow | null> {
  const s = supa();
  if (!s) return null;
  const { data, error } = await s.from("projects").select("id,title,updated_at,data").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  dbError(error);
  return (data as ProjectRow | null) ?? null;
}

/** False when the id already belongs to someone else (the function refuses the overwrite). */
export async function saveProject(userId: string, id: string, title: string, data: unknown): Promise<boolean> {
  if (!supa()) return false;
  return rpc<boolean>("fy_save_project", { p_user: userId, p_id: id, p_title: title, p_data: data });
}

export async function deleteProject(userId: string, id: string) {
  const s = supa();
  if (!s) return;
  const { error } = await s.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId);
  dbError(error);
}

/* ───────────── the library ───────────── */

export interface LibraryRow {
  id: string;
  updated_at: string;
  deleted: boolean;
}
/** The migration has not been run on this database yet: the library then stays on the device. */
const noTable = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";

/** Null when this database has no library. */
export async function listLibrary(userId: string): Promise<LibraryRow[] | null> {
  const s = supa();
  if (!s) return null;
  const { data, error } = await s.from("library_items").select("id,updated_at,deleted_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(1000);
  if (noTable(error)) return null;
  dbError(error);
  return (data ?? []).map((r) => ({ id: r.id as string, updated_at: r.updated_at as string, deleted: !!r.deleted_at }));
}

export async function getLibraryItem(userId: string, id: string): Promise<unknown | null> {
  const { data, error } = await must().from("library_items").select("data").eq("user_id", userId).eq("id", id).is("deleted_at", null).maybeSingle();
  dbError(error);
  return data?.data ?? null;
}

export async function saveLibraryItem(userId: string, item: { id: string; kind: string; name: string; updatedAt: string }) {
  const { error } = await must().from("library_items").upsert({ user_id: userId, id: item.id, kind: item.kind, name: item.name, data: item, updated_at: item.updatedAt, deleted_at: null });
  dbError(error);
}

/** The row stays, emptied, so that the person's other devices hear of it. */
export async function deleteLibraryItem(userId: string, id: string, at: string) {
  const { error } = await must().from("library_items").update({ deleted_at: at, updated_at: at, data: {}, name: "" }).eq("user_id", userId).eq("id", id);
  dbError(error);
}
