"use client";
import { create } from "zustand";
import { api } from "./api";

export interface OwnVoice { id: string; name: string; source: "clone" | "design"; language: string; url: string }

/** The user's own voices, loaded once and shared by every picker. */
export const useVoices = create<{ list: OwnVoice[] | null; load: () => void; add: (v: OwnVoice) => void; remove: (id: string) => Promise<void> }>((set, get) => ({
  list: null,
  load: () => {
    if (get().list) return;
    set({ list: [] });
    api<{ voices: OwnVoice[] }>("/api/voices").then((r) => set({ list: r.voices })).catch(() => set({ list: null }));
  },
  add: (v) => set((s) => ({ list: [v, ...(s.list ?? [])] })),
  remove: async (id) => {
    await api(`/api/voices/${id}`, undefined, "DELETE");
    set((s) => ({ list: (s.list ?? []).filter((v) => v.id !== id) }));
  },
}));
