"use client";
// The models this person works with. Kept in the browser, used by every AI request (lib/api.ts, lib/pictures.ts).
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_TEXT, isTextModel, type ImageChoice, type TextModel } from "./ai-options";

interface Choice {
  text: TextModel;
  image: ImageChoice;
  /** Video option id (lib/video-options.ts). Missing = the cheapest the server has. */
  video?: string;
  set: (v: Partial<Pick<Choice, "text" | "image" | "video">>) => void;
}
export const useAiChoice = create<Choice>()(persist((set) => ({ text: DEFAULT_TEXT, image: "nano-banana", set: (v) => set(v) }), {
  name: "frontyr-models",
  partialize: ({ text, image, video }) => ({ text, image, video }),
  // A model that was taken off the list goes back to the default.
  merge: (old, now) => ({ ...now, ...(old as Partial<Choice>), ...(isTextModel((old as Partial<Choice> | undefined)?.text) ? {} : { text: DEFAULT_TEXT }) }),
}));
export const choice = () => useAiChoice.getState();
