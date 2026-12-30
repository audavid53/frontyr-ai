"use client";
// The library on this device. It is kept next to the projects, not inside one, and follows the account through lib/saved/sync.ts.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage, laterStorage } from "@/lib/idb";
import { isSample } from "@/lib/sample-registry";
import { useProjects } from "@/lib/store";
import { useMe } from "@/lib/use-me";
import type { Character, Environment, Project } from "@/lib/types";
import type { FilmScene } from "@/lib/film/types";
import { useMemo } from "react";
import { fromCharacter, fromPlace, fromScene, makeSaved, type Loose, type Saved } from "./items";

interface Library {
  items: Record<string, Saved>;
  /** Deleted here, and when: other devices still have to hear of it. */
  gone: Record<string, { at: string; owner?: string }>;
  hydrated: boolean;
  put: (item: Saved) => void;
  /** Change an item; the copies in films stay as they are. */
  change: (id: string, fn: (draft: Saved) => void) => void;
  remove: (id: string) => void;
}
const now = () => new Date().toISOString();

export const useLibrary = create<Library>()(
  persist(
    (set, get) => ({
      items: {},
      gone: {},
      hydrated: false,
      put: (item) => set((s) => ({ items: { ...s.items, [item.id]: item } })),
      change: (id, fn) => {
        const cur = get().items[id];
        if (!cur) return;
        const draft = structuredClone(cur);
        fn(draft);
        set((s) => ({ items: { ...s.items, [id]: { ...draft, updatedAt: now() } } }));
      },
      remove: (id) =>
        set((s) => {
          const items = { ...s.items };
          const owner = items[id]?.owner;
          delete items[id];
          return { items, gone: { ...s.gone, [id]: { at: now(), owner } } };
        }),
    }),
    { name: "frontyr-library", version: 1, storage: laterStorage(idbStorage), partialize: (s) => ({ items: s.items, gone: s.gone }), onRehydrateStorage: () => () => useLibrary.setState({ hydrated: true }) },
  ),
);

/** The items of whoever is signed in, the latest first. Somebody else's, left on a shared computer, are not shown. */
export function useSaved(): Saved[] {
  const items = useLibrary((s) => s.items);
  const me = useMe()?.user?.id;
  return useMemo(() => Object.values(items).filter((i) => !i.owner || i.owner === me).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [items, me]);
}
export const useOwnFilms = (): Project[] => {
  const projects = useProjects((s) => s.projects);
  return useMemo(() => Object.values(projects).filter((p) => !isSample(p.id)), [projects]);
};

type Card = { kind: "character"; x: Character } | { kind: "place"; x: Environment } | { kind: "scene"; x: FilmScene };
export const contentOf = (p: Pick<Project, "characters" | "environments">, c: Card) => (c.kind === "character" ? fromCharacter(c.x, Math.max(0, p.characters.findIndex((y) => y.id === c.x.id))) : c.kind === "place" ? fromPlace(c.x) : fromScene(p, c.x));

/** Saves a card of a film, or brings its item up to date, and remembers which one it is. */
export function saveCard(projectId: string, kind: Card["kind"], id: string): { item: Saved; fresh: boolean } | null {
  const p = useProjects.getState().projects[projectId];
  const x = kind === "character" ? p?.characters.find((c) => c.id === id) : kind === "place" ? p?.environments.find((e) => e.id === id) : p?.film?.scenes.find((s) => s.id === id);
  if (!p || !x) return null;
  const { items, put } = useLibrary.getState();
  const old = x.savedAs ? items[x.savedAs] : undefined;
  const item = makeSaved(contentOf(p, { kind, x } as Card), old?.id, old?.owner);
  put(item);
  const mark = (y: { savedAs?: string; tone?: number } | undefined) => void (y && Object.assign(y, { savedAs: item.id }, item.kind === "character" ? { tone: item.character.tone } : {}));
  if (!old) {
    if (kind === "scene") useProjects.getState().updateScene(projectId, id, mark, { track: false });
    else useProjects.getState().update(projectId, (d) => mark((kind === "character" ? d.characters : d.environments).find((y) => y.id === id)), { track: false });
  }
  return { item, fresh: !old };
}
export const saveLoose = (l: Loose) => saveCard(l.project, l.content.kind, l.id)?.item;
