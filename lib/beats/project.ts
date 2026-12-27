// A new, empty animation project. Its script and world can be filled in later, or never.
import type { Aspect, Project } from "@/lib/types";
import { uid } from "@/lib/utils";
import { emptyDoc } from "./types";

export function blankAnimation(aspect: Aspect = "16:9"): Project {
  const now = new Date().toISOString();
  return {
    id: uid("p"),
    version: 2,
    title: "Untitled animation",
    type: "story",
    aspect,
    idea: "",
    createdAt: now,
    updatedAt: now,
    phase: "direct",
    approved: { story: true, world: true },
    story: { logline: "", premise: "", tone: "", charactersOverview: "", environmentsOverview: "" },
    outline: [],
    script: [],
    style: { name: "", look: "", palette: [], lighting: "", lens: "", references: "", prompt: "" },
    characters: [],
    environments: [],
    timeline: { duration: 0, beats: [], tracks: [], clips: [] },
    render: { chunk: 10, model: "generic", segments: [] },
    overlays: [],
    engine: "beats",
    anim: emptyDoc(),
  };
}
