"use client";
// The library follows the account, like the projects do: this device first, the cloud a moment later. The newer side wins,
// item by item. Without cloud storage, or as a guest, everything simply stays here.
import { useEffect } from "react";
import { useMe } from "@/lib/use-me";
import type { Saved } from "./items";
import { useLibrary } from "./store";

interface Row {
  id: string;
  updated_at: string;
  deleted: boolean;
}
const ms = (t: string) => new Date(t).getTime();

/** What each side is missing. Pure, so that it can be tested. */
export function plan(me: string, items: Record<string, Saved>, gone: Record<string, { at: string; owner?: string }>, remote: Row[]) {
  const there = new Map(remote.map((r) => [r.id, r]));
  const mine = (owner?: string) => !owner || owner === me;
  const pull: string[] = [];
  const drop: string[] = [];
  for (const r of remote) {
    const here = items[r.id]?.updatedAt ?? gone[r.id]?.at;
    if (here && ms(here) >= ms(r.updated_at)) continue;
    if (!r.deleted) pull.push(r.id);
    else if (items[r.id]) drop.push(r.id);
  }
  const newer = (id: string, at: string) => !there.has(id) || ms(at) > ms(there.get(id)!.updated_at);
  return {
    pull,
    drop,
    push: Object.values(items).filter((i) => mine(i.owner) && newer(i.id, i.updatedAt)).map((i) => i.id),
    // An item the cloud never had needs no goodbye.
    bury: Object.entries(gone).filter(([id, g]) => mine(g.owner) && there.has(id) && !there.get(id)!.deleted && newer(id, g.at)).map(([id]) => id),
  };
}

async function ask<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { credentials: "same-origin", ...init });
  if (!r.ok) throw new Error(`Library sync failed (${r.status})`);
  return (await r.json()) as T;
}
const at = (id: string) => `/api/library/${encodeURIComponent(id)}`;

async function run(me: string) {
  const { sync, items: remote } = await ask<{ sync: boolean; items: Row[] }>("/api/library");
  if (!sync) return;
  const { items, gone } = useLibrary.getState();
  const todo = plan(me, items, gone, remote);
  const failed: unknown[] = [];
  const each = async (ids: string[], work: (id: string) => Promise<void>) => {
    // One item that cannot be sent does not hold up the others.
    for (const id of ids) await work(id).catch((e) => void failed.push(e));
  };
  await each(todo.pull, async (id) => {
    const { item } = await ask<{ item: Saved }>(at(id));
    const here = useLibrary.getState();
    // Changed here while it was on its way.
    if (here.items[id] !== items[id] || here.gone[id] !== gone[id]) return;
    useLibrary.setState((s) => ({ items: { ...s.items, [id]: { ...item, owner: me } }, gone: Object.fromEntries(Object.entries(s.gone).filter(([k]) => k !== id)) }));
  });
  if (todo.drop.length)
    useLibrary.setState((s) => ({ items: Object.fromEntries(Object.entries(s.items).filter(([id, i]) => !todo.drop.includes(id) || i !== items[id])) }));
  await each(todo.push, async (id) => {
    const item = items[id];
    // Pictures that only exist on this device stay on it, as they do for projects.
    const body = JSON.stringify({ ...item, owner: undefined }, (_k, v) => (typeof v === "string" && v.startsWith("data:") && v.length > 50_000 ? undefined : v));
    await ask(at(id), { method: "PUT", headers: { "content-type": "application/json" }, body });
    useLibrary.setState((s) => (s.items[id] ? { items: { ...s.items, [id]: { ...s.items[id], owner: me } } } : s));
  });
  await each(todo.bury, (id) => ask(at(id), { method: "DELETE", headers: { "x-deleted-at": gone[id].at } }));
  if (failed.length) console.warn("[frontyr] library sync", failed[0]);
}

let timer: ReturnType<typeof setTimeout> | undefined;
let busy: Promise<void> = Promise.resolve();
const soon = (me: string, wait: number) => {
  clearTimeout(timer);
  timer = setTimeout(() => (busy = busy.then(() => run(me)).catch((e) => console.warn("[frontyr] library sync", e))), wait);
};

/** Mounted by every page that shows or changes the library. */
export function useLibrarySync() {
  const me = useMe();
  const id = me?.features.db && me.user && !me.user.guest ? me.user.id : null;
  const hydrated = useLibrary((s) => s.hydrated);
  useEffect(() => {
    if (!id || !hydrated) return;
    soon(id, 0);
    const key = (s: ReturnType<typeof useLibrary.getState>) => Object.values(s.items).map((i) => i.id + i.updatedAt).join() + Object.keys(s.gone).join();
    // Only what the person changed starts another round, not what a round itself brought in.
    return useLibrary.subscribe((s, before) => void ((s.items !== before.items || s.gone !== before.gone) && key(s) !== key(before) && soon(id, 2500)));
  }, [id, hydrated]);
}
