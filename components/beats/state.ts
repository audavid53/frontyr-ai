"use client";
// What the animation editor is looking at. The document itself lives in the project store (undo, versions,
// sync); this holds the clock, the selection and the view.
import { create } from "zustand";
import { createContext, useContext } from "react";
import { toast } from "@/components/ui/toast";
import type { Project } from "@/lib/types";
import type { FilmScene, Step } from "@/lib/film/types";
import type { Compiled } from "@/lib/beats/engine";
import type { AnimDoc, Ball, RigStage } from "@/lib/beats/types";
import type { Handle, PoseLayer } from "@/lib/beats/pose-tools";

export type Look = "body" | "balls" | "dots";
export type Selection = { kind: "beat" | "element" | "shot" | "audio" | "place"; id: string } | null;
export type PanelId = "add";
/** Which rows the timeline shows. */
export const FILTERS = ["all", "character", "thing", "place", "camera", "sound"] as const;
export type Filter = (typeof FILTERS)[number];
/** The four drawings of a physical action. */
export type RigTab = "start" | RigStage;

interface Player {
  t: number;
  playing: boolean;
  loop: boolean;
  muted: boolean;
  /** Real time while recording: the clock is driven from outside. */
  seek: (t: number) => void;
  play: (on: boolean) => void;
}
/** The clock. Moving parts subscribe to it directly, so playing never re-renders the editor. */
export const usePlayer = create<Player>((set) => ({ t: 0, playing: false, loop: true, muted: false, seek: (t) => set({ t: Math.max(0, t) }), play: (playing) => set({ playing }) }));

/** What the floating prompt is open for. */
export type Tool = "say" | "poses" | "moves" | "feel" | "mood" | "body" | "frame" | "camera" | "sound";

interface View {
  mode: "action" | "layout";
  /** Looking, or changing. While looking, no drag on the stage or the timeline moves anything. */
  editing: boolean;
  tool: Tool | null;
  look: Look;
  /** Through the shot's camera, or walking around freely. */
  camera: "shot" | "free";
  /** The view has been turned around the selected beat; letting go of the beat goes back to the shot camera. */
  orbit: boolean;
  arcs: boolean;
  /** The other drawings of the action, standing behind the one being worked on. */
  ghosts: boolean;
  thirds: boolean;
  reference: boolean;
  /** The set and the props around the characters. */
  panel: PanelId | null;
  sel: Selection;
  /** The ball whose arc and pose are being worked on. */
  ball: Ball | null;
  /** The pose tool: one layer of the body at a time, so nothing is pulled by accident. Null when it is off. */
  layer: PoseLayer | null;
  /** The drawing of a physical action that is open for pulling. */
  tab: RigTab | null;
  /** The part of the pose being worked on, and the key pose it belongs to. */
  handle: Handle | null;
  pose: string | null;
  /** On a phone: the dials of the selected beat are open over the timeline. */
  tune: boolean;
  /** Words waiting to be generated, brought from the start page. */
  ask: string | null;
  /** An idea from the start page, waiting to become a script. */
  write: string | null;
  /** Suggested reactions somebody has turned down. */
  dismissed: string[];
  filter: Filter;
  /** While filming: the block-out alone, or with the finished takes in it. */
  filming: "stage" | "takes" | null;
  /** The scene that is open. Null = the first one. */
  scene: string | null;
  /** Pixels per second. */
  zoom: number;
  set: (v: Partial<Omit<View, "set">>) => void;
}
export const useView = create<View>((set) => ({ mode: "action", editing: false, tool: null, look: "body", camera: "shot", orbit: false, arcs: true, ghosts: true, thirds: false, reference: false, panel: null, sel: null, ball: null, layer: null, handle: null, tab: null, pose: null, ask: null, write: null, tune: false, dismissed: [], filter: "all", filming: null, scene: null, zoom: 90, set: (v) => set((s) => {
  // Shots are arranged on the plan; everything else happens on the stage.
  const place: Partial<View> = !("mode" in v) && v.sel?.kind === "beat" && s.mode === "layout" ? { mode: "action" } : {};
  return "sel" in v && (v.sel?.kind !== "beat" || v.sel.id !== s.sel?.id) ? { ...(v.sel?.kind !== s.sel?.kind || !v.sel ? { tool: null } : {}), pose: null, handle: null, tab: null, tune: false, ...(v.sel?.kind !== "beat" ? { orbit: false } : {}), ...place, ...v } : { ...place, ...v };
}) }));

export interface EditorApi {
  project: Project;
  scene: FilmScene;
  step: Step;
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
/** Let go of whatever is selected. */
export const letGo = () => useView.getState().set({ sel: null, ball: null, layer: null });
let hinted = 0;
/** Whether a drag may change something. While looking it says, now and then, how to. */
export function mayEdit(): boolean {
  if (useView.getState().editing) return true;
  if (Date.now() - hinted > 8000) {
    hinted = Date.now();
    toast("You are looking, so nothing moves. Press Edit to change things.");
  }
  return false;
}
export const EditorContext = createContext<EditorApi | null>(null);
export function useEditorApi(): EditorApi {
  const v = useContext(EditorContext);
  if (!v) throw new Error("The animation editor is not mounted.");
  return v;
}
