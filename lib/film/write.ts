"use client";
// Writing the script from the browser: an outline first, then scene after scene, so there is something to read within
// seconds and a long film can be stopped and picked up again. Without a key the person's own words are the script.
import { api } from "@/lib/api";
import { saveVersion, useProjects } from "@/lib/store";
import type { Project } from "@/lib/types";
import { applyBeats, applyStory } from "./apply";
import { readStory, type ReadScene, type ReadStory } from "./read";
import type { FilmScene } from "./types";

type Outline = { offline: boolean; data: (ReadStory & { more: boolean; logline: string; tone: string }) | null };
type Beats = { offline: boolean; data: { beats: ReadScene["beats"] } | null };
const now = (id: string) => useProjects.getState().projects[id];

/** Who and what was brought along before a word of the script was written. */
export const castWords = (p: Project) =>
  [p.characters.length && `Characters:\n${p.characters.map((c) => `- ${c.name}: ${[c.appearance || c.description, c.personality, c.moves && `Moves: ${c.moves}`].filter(Boolean).join(" ") || "no description yet"}`).join("\n")}`, p.environments.length && `Places:\n${p.environments.map((e) => `- ${e.name}: ${e.description || "no description yet"}`).join("\n")}`].filter(Boolean).join("\n\n").slice(0, 19_000);
export const filmWords = (p: Project) =>
  [`Title: ${p.title}`, p.story.logline, p.story.tone && `Tone: ${p.story.tone}`, `Characters:\n${p.characters.map((c) => `- ${c.name}: ${c.appearance || c.description}`).join("\n")}`, `Places:\n${p.environments.map((e) => `- ${e.name}: ${e.description}`).join("\n")}`, `Scenes:\n${(p.film?.scenes ?? []).map((s, i) => `${i + 1}. ${s.name}: ${s.summary}`).join("\n")}`].filter(Boolean).join("\n\n").slice(0, 19_000);
const beatLine = (p: Project, b: FilmScene["beats"][number]) => [b.action, ...b.lines.map((l) => `${p.characters.find((c) => c.id === l.who)?.name ?? "Someone"}${l.delivery ? ` (${l.delivery})` : ""}: “${l.text}”`), b.sound && `[sound: ${b.sound}]`, b.shot && `[shot: ${b.shot}]`].filter(Boolean).join(" ");
export const sceneWords = (p: Project, s: FilmScene) => s.beats.map((b) => `- ${beatLine(p, b)}`).join("\n");

export interface Progress {
  /** What is being worked on, for the button. */
  step: (words: string) => void;
  stopped: () => boolean;
}

/** One scene's beats. `notes` changes a scene that is there; without them it is written new from its summary. */
export async function writeScene(id: string, sceneId: string, notes = ""): Promise<"written" | "offline"> {
  const p = now(id);
  const list = p.film?.scenes ?? [];
  const i = list.findIndex((s) => s.id === sceneId);
  if (i < 0) return "offline";
  const s = list[i];
  const place = p.environments.find((e) => e.id === s.place)?.name;
  const before = list[i - 1];
  const r = await api<Beats>("/api/ai/film", {
    mode: "scene", film: filmWords(p), notes: notes.slice(0, 2000),
    scene: `Scene ${i + 1}, ${s.name}${place ? `, at ${place}` : ""}. Pace: ${s.pace}. ${s.summary}`.slice(0, 7900),
    before: before ? sceneWords(p, { ...before, beats: before.beats.slice(-3) }).slice(0, 3900) : "",
    after: list[i + 1] ? `${list[i + 1].name}: ${list[i + 1].summary}`.slice(0, 1900) : "",
    now: notes ? sceneWords(p, s).slice(0, 11_900) : "",
  });
  if (!r.data) return "offline";
  if (s.beats.length) await saveVersion(id, `Before rewriting “${s.name}”`);
  useProjects.getState().update(id, (d) => applyBeats(d, sceneId, { characters: [], places: [], beats: r.data!.beats }));
  return "written";
}

/** Scenes that only have a summary so far. */
export const unwritten = (p: Project) => (p.film?.scenes ?? []).filter((s) => !s.beats.length && s.summary.trim());

export async function writeWaiting(id: string, on: Progress): Promise<void> {
  const list = unwritten(now(id));
  // Two at a time keeps a long film moving without running into the limit on requests a minute.
  let next = 0;
  let failed: unknown = null;
  const work = async () => {
    while (next < list.length && !on.stopped() && !failed) {
      const s = list[next++];
      on.step(`Writing ${s.name}`);
      try {
        await writeScene(id, s.id);
      } catch (e) {
        failed = e;
      }
    }
  };
  await Promise.all([work(), work()]);
  if (failed) throw failed;
}

/** From an idea to a script. `more` adds scenes at the end of the film. */
export async function writeFilm(id: string, idea: string, on: Progress, more = false): Promise<{ offline: boolean; scenes: string[] }> {
  on.step("Planning the scenes");
  const made: string[] = [];
  let offline = false;
  if (now(id).film?.scenes.some((s) => s.beats.length)) await saveVersion(id, more ? "Before adding scenes" : "Before writing the script");
  for (let part = 0; part < 12 && !on.stopped(); part++) {
    const p = now(id);
    const r = await api<Outline>("/api/ai/film", { mode: "outline", idea: idea.slice(0, 60_000), aspect: p.aspect, before: more || part ? filmWords(p) : "", cast: more || part ? "" : castWords(p) });
    const story = r.data ?? readStory(idea, p.characters.map((c) => c.name));
    offline = !r.data;
    useProjects.getState().update(id, (d) => {
      if (!more) d.idea = idea;
      const home = d.environments[0]?.id;
      made.push(...applyStory(d, story, more || part > 0));
      // Words that name no place happen in the one that was brought along.
      if (offline && !more && home) for (const s of d.film!.scenes) s.place ??= home;
      if (r.data && !d.story.logline) Object.assign(d.story, { logline: r.data.logline, tone: r.data.tone });
    });
    if (offline || !r.data!.more || !r.data!.scenes.length) break;
    on.step(`${made.length} scenes planned`);
  }
  if (!offline) await writeWaiting(id, on);
  return { offline, scenes: made };
}
