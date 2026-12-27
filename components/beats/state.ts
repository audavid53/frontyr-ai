"use client";
// What the animation editor is looking at. The document itself lives in the project store (undo, versions,
// sync); this holds the clock, the selection and the view.
import { create } from "zustand";
import { createContext, useContext } from "react";
import type { Project } from "@/lib/types";
import type { Compiled } from "@/lib/beats/engine";
import type { AnimDoc, Ball } from "@/lib/beats/types";
import type { Handle, PoseLayer } from "@/lib/beats/pose-tools";

export type Look = "body" | "balls" | "dots";
export type Selection = { kind: "beat" | "element" | "shot"; id: string } | null;
export type PanelId = "script" | "world" | "elements" | "beats" | "shots" | "skill";

interface Player {
  t: number;
  playing: boolean;
  loop: boolean;
  /** Real time while recording: the clock is driven from outside. */
  seek: (t: number) => void;
  play: (on: boolean) => void;
}
/** The clock. Moving parts subscribe to it directly, so playing never re-renders the editor. */
export const usePlayer = create<Player>((set) => ({ t: 0, playing: false, loop: true, seek: (t) => set({ t: Math.max(0, t) }), play: (playing) => set({ playing }) }));

interface View {
  mode: "action" | "layout";
  look: Look;
  /** Through the shot's camera, or walking around freely. */
  camera: "shot" | "free";
  /** The view has been turned around the selected beat; letting go of the beat goes back to the shot camera. */
  orbit: boolean;
  arcs: boolean;
  thirds: boolean;
  reference: boolean;
  /** The set and the props around the characters. */
  panel: PanelId | null;
  sel: Selection;
  /** The ball whose arc and pose are being worked on. */
  ball: Ball | null;
  /** The pose tool: one layer of the body at a time, so nothing is pulled by accident. Null when it is off. */
  layer: PoseLayer | null;
  /** The part of the pose being worked on, and the key pose it belongs to. */
  handle: Handle | null;
  pose: string | null;
  /** Suggested reactions somebody has turned down. */
  dismissed: string[];
  /** Pixels per second. */
  zoom: number;
  set: (v: Partial<Omit<View, "set">>) => void;
}
export const useView = create<View>((set) => ({ mode: "action", look: "body", camera: "shot", orbit: false, arcs: true, thirds: false, reference: false, panel: "beats", sel: null, ball: null, layer: null, handle: null, pose: null, dismissed: [], zoom: 150, set: (v) => set((s) => ("sel" in v && (v.sel?.kind !== "beat" || v.sel.id !== s.sel?.id) ? { pose: null, handle: null, ...(v.sel?.kind !== "beat" ? { orbit: false } : {}), ...v } : v)) }));

export interface EditorApi {
  project: Project;
  doc: AnimDoc;
  compiled: Compiled;
  aspect: number;
  /** Change the document: one undo step. */
  edit: (fn: (d: AnimDoc) => void) => void;
  /** Change it while dragging: shown at once, stored by `commit`. */
  live: (fn: (d: AnimDoc) => void) => void;
  commit: () => void;
  /** Put another document on the stage for a moment. Nothing is stored. */
  show: (doc: AnimDoc | null) => void;
}
export const EditorContext = createContext<EditorApi | null>(null);
export function useEditorApi(): EditorApi {
  const v = useContext(EditorContext);
  if (!v) throw new Error("The animation editor is not mounted.");
  return v;
}
