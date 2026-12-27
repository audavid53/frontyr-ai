"use client";
// The side panel: what you can add. Script and World are the same sections as in the rest of the app, with a
// button that brings their contents onto the stage and the timeline.
import { useState } from "react";
import { CircleNotch, FilmSlate, FilmScript, MagicWand, MapPin, Person, Plus, UserPlus, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { arrange, compose } from "@/lib/beats/compose";
import { actOut, elementFromCharacter, layOutScript, suggestAll } from "@/lib/beats/direct";
import { compile } from "@/lib/beats/engine";
import { coverBeats, ELEMENT_COLORS, makeBeat, makeElement, makeShot } from "@/lib/beats/make";
import { MOVES, type Move } from "@/lib/beats/moves";
import { LIBRARY } from "@/lib/beats/library";
import { PRINCIPLES, STYLE_NOTES } from "@/lib/beats/skill";
import { docEnd, type AnimElement } from "@/lib/beats/types";
import { saveVersion, useProjects } from "@/lib/store";
import type { Character, Environment, Project } from "@/lib/types";
import { cn, uid } from "@/lib/utils";
import { ScriptPhase } from "@/components/studio/phases/script-phase";
import { WorldPhase } from "@/components/studio/phases/world-phase";
import { writeBeats } from "./generate";
import { Section } from "./fields";
import { useEditorApi, usePlayer, useView, type PanelId } from "./state";

export function Panel({ id }: { id: PanelId }) {
  if (id === "script") return <ScriptPanel />;
  if (id === "world") return <WorldPanel />;
  if (id === "elements") return <ElementsPanel />;
  if (id === "beats") return <BeatsPanel />;
  if (id === "shots") return <ShotsPanel />;
  return <SkillPanel />;
}

/* ───────────── script ───────────── */

function ScriptPanel() {
  const { project, doc, edit } = useEditorApi();
  const update = useProjects((s) => s.update);
  const [idea, setIdea] = useState(project.idea);
  const [secs, setSecs] = useState("30");
  const [busy, setBusy] = useState(false);
  const write = async () => {
    if (idea.trim().length < 8) return toast("Tell us a little more about the idea.", "error");
    setBusy(true);
    try {
      const r = await api<{ offline: boolean; data: Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> & { style?: Project["style"] } }>("/api/ai/script", { idea, type: project.type === "motion" ? "story" : project.type, aspect: project.aspect, seconds: Number(secs) });
      await saveVersion(project.id, "Before writing the script");
      update(project.id, (d) => {
        // Characters and places already made in the World stay.
        d.idea = idea;
        if (d.title === "Untitled animation") d.title = r.data.title;
        Object.assign(d, { story: r.data.story, outline: r.data.outline, script: r.data.script });
        d.characters = [...d.characters, ...r.data.characters.filter((c) => !d.characters.some((x) => x.id === c.id))];
        d.environments = [...d.environments, ...r.data.environments.filter((e) => !d.environments.some((x) => x.id === e.id))];
        if (r.data.style && !d.style.prompt) d.style = r.data.style;
      });
      if (r.offline) toast("A sample draft was written. Add an OpenAI key for scripts from your idea.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not write the script", "error");
    } finally {
      setBusy(false);
    }
  };
  const lay = async () => {
    await saveVersion(project.id, "Before laying out the script");
    const r = layOutScript(project, doc);
    if (!r.beats) return toast("The script has no actions yet.", "error");
    const c = compile(r.doc);
    for (const s of r.doc.shots.slice(doc.shots.length)) s.camera = compose(c, s, 16 / 9);
    edit((d) => Object.assign(d, r.doc));
    toast(`${r.beats} beats and ${r.doc.shots.length - doc.shots.length} shots added.${r.unread ? ` ${r.unread} action lines had no move the reader knows; describe those in Beats.` : ""}`, "success");
  };
  if (!project.script.length)
    return (
      <Section title="Write a script">
        <p className="mb-2 text-xs leading-snug text-muted-foreground">Optional. You can also go straight to Elements and Beats.</p>
        <Textarea aria-label="Your idea" value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={4000} rows={5} placeholder="A courier leaps between rooftops to deliver one hot soup." />
        <Segmented className="mt-2" value={secs} onChange={setSecs} options={["15", "30", "60", "120", "180"].map((s) => ({ value: s, label: `${s}s` }))} />
        <Button variant="primary" className="mt-3 w-full" disabled={busy} onClick={write}>
          {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <FilmScript weight="fill" />} {busy ? "Writing…" : "Write the script"}
        </Button>
      </Section>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background pt-3">
      <ScriptPhase project={project} />
      <div className="border-t border-border bg-white p-3">
        <Button variant="primary" className="w-full" onClick={lay}>
          <FilmSlate weight="fill" /> Lay it out on the timeline
        </Button>
      </div>
    </div>
  );
}

/* ───────────── world ───────────── */

const newCharacter = (n: number): Character => ({
  id: uid("c"), name: `Character ${n + 1}`, color: ELEMENT_COLORS[n % ELEMENT_COLORS.length], role: "", description: "", appearance: "", personality: "", want: "", need: "", flaw: "", arc: "", voice: "", prompt: "",
  blockout: { kind: "humanoid", height: 1.7, build: "average", head: "sphere", body: "capsule", color: "#e0a07a", accent: ELEMENT_COLORS[n % ELEMENT_COLORS.length], eyes: 2 },
});
const newPlace = (n: number): Environment => ({ id: uid("e"), name: `Place ${n + 1}`, description: "", mood: "", lighting: "", prompt: "", size: [14, 12], floorColor: "#cddcae", skyColor: "#dbe9ef", objects: [] });

function WorldPanel() {
  const { project, doc, edit } = useEditorApi();
  const update = useProjects((s) => s.update);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex gap-2 px-4 py-3">
        <Button size="sm" className="flex-1" onClick={() => update(project.id, (d) => void d.characters.push(newCharacter(d.characters.length)))}>
          <UserPlus weight="fill" /> New character
        </Button>
        <Button size="sm" className="flex-1" onClick={() => update(project.id, (d) => void d.environments.push(newPlace(d.environments.length)))}>
          <MapPin weight="fill" /> New place
        </Button>
      </div>
      {project.characters.length || project.environments.length ? <WorldPhase project={project} /> : <p className="flex-1 px-4 text-sm leading-relaxed text-muted-foreground">Characters and places live here, with their pictures and 3D models. Add one, or write a script and they arrive with it.</p>}
      {project.environments.length ? (
        <div className="border-t border-border bg-white p-3">
          <label className="flex items-center gap-2 text-xs font-semibold">
            Set on the stage
            <select value={doc.envId ?? ""} onChange={(e) => edit((d) => void (d.envId = e.target.value || undefined))} className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-white px-2">
              <option value="">Plain ground</option>
              {project.environments.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
    </div>
  );
}

/* ───────────── elements ───────────── */

const PEOPLE: { name: string; make: Partial<AnimElement> }[] = [
  { name: "Average", make: { build: "average", height: 1.7, color: "#e0a07a", accent: "#3b78c4", hair: "tuft" } },
  { name: "Slim", make: { build: "slim", height: 1.8, color: "#c98a63", accent: "#8b6cf6", hair: "long" } },
  { name: "Big", make: { build: "stocky", height: 1.9, color: "#d98a5b", accent: "#e4532f", cloth: "skirt" } },
  { name: "Child", make: { build: "average", height: 1.1, color: "#efb48e", accent: "#ffb020", hair: "tuft" } },
  { name: "Hero", make: { build: "stocky", height: 1.85, color: "#5b7fd6", accent: "#d8362f", hair: "none", cloth: "cape" } },
  { name: "Robot", make: { build: "stocky", height: 1.6, color: "#aab4bd", accent: "#16b8a6", hair: "none", cloth: "none" } },
];
const OBJECTS: { name: string; make: Partial<AnimElement> }[] = [
  { name: "Ball", make: { shape: "sphere", size: [0.3, 0.3, 0.3], color: "#ff7a59" } },
  { name: "Crate", make: { shape: "box", size: [0.7, 0.7, 0.7], color: "#b98a56" } },
  { name: "Seat", make: { shape: "box", size: [0.6, 0.42, 0.5], color: "#7a5c43" } },
  { name: "Table", make: { shape: "box", size: [1.4, 0.75, 0.8], color: "#9c7350" } },
  { name: "Wall", make: { shape: "box", size: [4, 2.6, 0.15], color: "#d9d4c5" } },
  { name: "Tree", make: { shape: "tree", size: [0.6, 7, 0.6], color: "#a98f7a" } },
  { name: "Post", make: { shape: "cylinder", size: [0.2, 2.5, 0.2], color: "#7d8790" } },
  { name: "Cone", make: { shape: "cone", size: [0.4, 0.6, 0.4], color: "#ff8a1f" } },
  { name: "Car", make: { shape: "car", size: [1.8, 1.4, 4], color: "#3ba7f5" } },
];

/** Free ground beside whoever is already there. */
function spot(els: AnimElement[]): [number, number, number] {
  for (let i = 0; i < 40; i++) {
    const x = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.1;
    if (els.every((e) => e.attach || Math.hypot(e.pos[0] - x, e.pos[2]) > 0.9)) return [x, 0, 0];
  }
  return [0, 0, -2];
}

function ElementsPanel() {
  const { doc, project, edit, aspect } = useEditorApi();
  const add = (el: AnimElement) => {
    edit((d) => {
      if (!d.shots.length && el.kind === "character") {
        // The first character brings a camera with it, so there is a picture from the start.
        d.elements.push(el);
        const s = makeShot(d, 0, 6, [el.id], { rule: "centre", size: "wide", follow: 1 });
        s.camera = compose(compile(d), s, aspect);
        d.shots.push(s);
      } else d.elements.push(el);
    });
    useView.getState().set({ sel: { kind: "element", id: el.id } });
  };
  const count = (name: string) => {
    const n = doc.elements.filter((e) => e.name === name || e.name.startsWith(`${name} `)).length;
    return n ? `${name} ${n + 1}` : name;
  };
  const cast = project.characters.filter((c) => !doc.elements.some((e) => e.refId === c.id));
  return (
    <>
      {cast.length ? (
        <Section title="From your World">
          <div className="grid grid-cols-3 gap-2">
            {cast.map((c) => (
              <Tile
                key={c.id}
                label={c.name}
                onClick={() => {
                  const e = elementFromCharacter(project, c.id, doc.elements.filter((x) => x.kind === "character").length);
                  if (e) add({ ...e, pos: spot(doc.elements) });
                }}
              >
                {c.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.imageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <Person weight="fill" className="size-9" style={{ color: c.color }} />
                )}
              </Tile>
            ))}
          </div>
        </Section>
      ) : null}
      <Section title="Characters">
        <div className="grid grid-cols-3 gap-2">
          {PEOPLE.map((p) => (
            <Tile key={p.name} label={p.name} onClick={() => add(makeElement({ kind: "character", ...p.make, name: count(p.name), pos: spot(doc.elements) }))}>
              <BallFigure el={p.make} />
            </Tile>
          ))}
        </div>
      </Section>
      <Section title="Objects">
        <div className="grid grid-cols-3 gap-2">
          {OBJECTS.map((p) => (
            <Tile key={p.name} label={p.name} onClick={() => add(makeElement({ kind: "prop", ...p.make, name: count(p.name), pos: spot(doc.elements) }))}>
              <ObjectIcon el={p.make} />
            </Tile>
          ))}
        </div>
      </Section>
    </>
  );
}

function Tile({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="group rounded-xl border border-border bg-white p-1.5 text-center transition hover:border-brand-400 active:scale-[0.97]">
      <span className="grid h-16 place-items-center overflow-hidden rounded-lg bg-muted">{children}</span>
      <span className="mt-1 block truncate text-xs font-semibold">{label}</span>
    </button>
  );
}
function BallFigure({ el }: { el: Partial<AnimElement> }) {
  const w = el.build === "stocky" ? 1.3 : el.build === "slim" ? 0.8 : 1;
  const k = ((el.height ?? 1.7) / 1.9) * 54;
  const y = (v: number) => 60 - v * k;
  const c = el.color;
  const dressed = !el.cloth || el.cloth === "outfit";
  return (
    <svg viewBox="0 0 60 64" className="h-full" aria-hidden>
      {el.cloth === "cape" ? <path d={`M${30 - 7 * w} ${y(0.72)} L${30 - 13 * w} ${y(0.15)} H${30 + 13 * w} L${30 + 7 * w} ${y(0.72)}Z`} fill={el.accent} /> : null}
      <g stroke={c} strokeWidth={k * 0.075 * w} strokeLinecap="round" fill="none">
        <path d={`M${30 - 4 * w} ${y(0.44)} L${30 - 5 * w} ${y(0.05)} M${30 + 4 * w} ${y(0.44)} L${30 + 5 * w} ${y(0.05)}`} />
        <path d={`M${30 - 7 * w} ${y(0.71)} L${30 - 11 * w} ${y(0.44)} M${30 + 7 * w} ${y(0.71)} L${30 + 11 * w} ${y(0.44)}`} />
      </g>
      <circle cx={30} cy={y(0.47)} r={k * 0.115 * w} fill={el.cloth === "skirt" || el.cloth === "cape" ? el.accent : dressed ? "#3d4a5c" : c} />
      <circle cx={30} cy={y(0.67)} r={k * 0.122 * w} fill={dressed ? el.accent : c} />
      <circle cx={30} cy={y(0.89)} r={k * 0.108} fill={c} />
      {el.hair !== "none" ? <circle cx={30} cy={y(1)} r={k * 0.05} fill="#3a2a20" /> : null}
    </svg>
  );
}
function ObjectIcon({ el }: { el: Partial<AnimElement> }) {
  const [w = 1, h = 1] = el.size ?? [];
  const k = 44 / Math.max(w, h);
  const W = Math.max(5, w * k);
  const H = h * k;
  if (el.shape === "tree")
    return (
      <svg viewBox="0 0 60 60" className="h-full" aria-hidden>
        <path d="M27 56 29 20h3l2 36z" fill={el.color} />
        <path d="M30 20C20 10 12 14 8 22c8-4 14-4 22-2 8-2 14-2 22 2-4-8-12-12-22-2Zm0 0C28 10 22 6 16 7c6 3 10 7 14 13 4-6 8-10 14-13-6-1-12 3-14 13Z" fill="#5f9a3a" />
      </svg>
    );
  return (
    <svg viewBox="0 0 60 60" className="h-full" aria-hidden>
      {el.shape === "sphere" ? <circle cx={30} cy={30} r={18} fill={el.color} /> : el.shape === "cone" ? <path d="M30 8 46 50H14Z" fill={el.color} /> : el.shape === "car" ? <path d="M6 40v-9l9-2 6-9h17l8 9 8 3v8h-5a6 6 0 0 1-12 0H23a6 6 0 0 1-12 0Z" fill={el.color} /> : <rect x={30 - W / 2} y={52 - H} width={W} height={H} rx={2} fill={el.color} />}
    </svg>
  );
}

/* ───────────── beats ───────────── */

function BeatsPanel() {
  const { doc, project, edit, aspect, show } = useEditorApi();
  const sel = useView((s) => s.sel);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const chars = doc.elements.filter((e) => e.kind === "character");
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const target = doc.elements.find((e) => e.id === (sel?.kind === "element" ? sel.id : beat?.el)) ?? chars[0] ?? doc.elements[0];

  const add = (m: Move) => {
    if (!target) return toast("Add a character or an object first.", "error");
    const start = Math.round(usePlayer.getState().t * 24) / 24;
    const [b] = actOut(doc, [suggestAll(makeBeat(target.id, m.id, start), target)]);
    if (m.id === "jump" && !b.turn) b.turn = 90;
    edit((d) => {
      d.beats.push(b);
      coverBeats(d);
    });
    useView.getState().set({ sel: { kind: "beat", id: b.id } });
    usePlayer.getState().seek(Math.max(0, start - 0.05));
    usePlayer.getState().play(true);
  };
  const generate = async () => {
    if (!target) return toast("Add a character first, then say what they do.", "error");
    if (text.trim().length < 3) return toast("Say what happens first.", "error");
    setBusy("Generating");
    try {
      const start = Math.round(usePlayer.getState().t * 24) / 24;
      const r = await writeBeats(doc, text, target.id, start, { aspect, env: project.environments.find((e) => e.id === doc.envId), show, step: setBusy });
      if (!r.beats.length) return toast("No action found in those words. Try a verb such as jumps, sits, runs or waves.", "error");
      await saveVersion(project.id, "Before generating beats");
      edit((d) => {
        d.beats.push(...r.beats);
        coverBeats(d);
      });
      // One new beat is opened and loops; several play through together.
      useView.getState().set({ sel: r.beats.length === 1 ? { kind: "beat", id: r.beats[0].id } : null });
      usePlayer.getState().seek(start);
      usePlayer.getState().play(true);
      setText("");
      toast(`${r.beats.length} ${r.beats.length === 1 ? "beat" : "beats"} added.${r.problem ? ` ${r.problem}, so the built-in reader wrote them.` : r.offline ? " The built-in reader wrote them: add an OpenAI key for acting drawn for your scene." : r.found ? ` The check found ${r.found} ${r.found === 1 ? "fault" : "faults"} and ${r.left ? `${r.left} ${r.left === 1 ? "is" : "are"} left. Open a beat to see them.` : "all were corrected."}` : ""}`, "success");
    } finally {
      setBusy("");
    }
  };
  const prop = target?.kind === "prop";
  const groups = (["Speech", "Travel", "Body", "Arms and head", "Objects"] as const).filter((g) => (g === "Objects") === !!prop);
  return (
    <>
      <Section title="Describe it">
        <Textarea aria-label="Describe the action" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} placeholder={`${target?.name ?? "The hero"} jumps left and lands in a crouch, then says “That was EASY!”`} className="rounded-xl px-3 py-2 text-[13px]" onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && generate()} />
        <Button variant="primary" className="mt-2 w-full" disabled={!!busy} onClick={generate}>
          {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />} {busy ? `${busy}…` : "Generate beats"}
        </Button>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">Goes in at the playhead. “Then” follows on, “while” overlaps, and a name moves that character.</p>
      </Section>
      {doc.elements.length ? (
        <Section title="Or pick a move for">
          <select aria-label="Who moves" value={target?.id ?? ""} onChange={(e) => useView.getState().set({ sel: { kind: "element", id: e.target.value } })} className="mb-3 h-9 w-full rounded-xl border border-border bg-white px-3 text-sm font-semibold">
            {doc.elements.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          {groups.map((g) => (
            <div key={g} className="mb-3">
              {prop ? null : <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{g}</p>}
              <div className="grid grid-cols-2 gap-1.5">
                {MOVES.filter((m) => m.group === g).map((m) => (
                  <button key={m.id} onClick={() => add(m)} title={m.words.action} className="flex h-9 items-center justify-between rounded-lg border border-border bg-white pl-3 pr-2 text-left text-[13px] font-semibold hover:border-brand-400 active:scale-[0.98]">
                    {m.label}
                    <Plus weight="bold" className="size-3 text-foreground/40" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Section>
      ) : null}
    </>
  );
}

/* ───────────── shots ───────────── */

function ShotsPanel() {
  const { doc, compiled, aspect, edit } = useEditorApi();
  const sel = useView((s) => s.sel);
  const list = [...doc.shots].sort((a, b) => a.start - b.start);
  const add = () => {
    const start = list.length ? Math.max(...list.map((s) => s.start + s.dur)) : 0;
    const on = doc.elements.filter((e) => e.kind === "character").map((e) => e.id).slice(0, 2);
    const s = makeShot(doc, start, Math.max(3, docEnd(doc) - start), on, { rule: on.length > 1 ? "two-shot" : "thirds" });
    s.camera = compose(compiled, s, aspect);
    edit((d) => void d.shots.push(s));
    useView.getState().set({ sel: { kind: "shot", id: s.id }, mode: "layout" });
    usePlayer.getState().seek(start);
  };
  const composeAll = () => {
    edit((d) => {
      for (const s of d.shots) {
        if (s.rule === "free") continue;
        if (Object.keys(s.marks).length > 1) s.marks = arrange(d, s);
        s.camera = compose(compile(d), s, aspect);
      }
    });
    toast("Every shot framed again by its rule. Shots placed by hand were left alone.", "success");
  };
  return (
    <Section title="Shots">
      <p className="mb-3 text-xs leading-snug text-muted-foreground">Lay out each shot before you polish the acting: who is in it, where they stand, what the camera takes in.</p>
      <ol className="space-y-1.5">
        {list.map((s, i) => (
          <li key={s.id}>
            <button
              onClick={() => {
                useView.getState().set({ sel: { kind: "shot", id: s.id }, mode: "layout" });
                usePlayer.getState().seek(s.start);
              }}
              className={cn("flex w-full items-center gap-2.5 rounded-xl border-2 px-3 py-2 text-left", sel?.id === s.id ? "border-brand-500 bg-brand-50" : "border-border bg-white hover:border-brand-300")}
            >
              <span className="text-xs font-bold text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{s.name}</span>
              <span className="font-mono text-[11px] text-muted-foreground">{s.dur.toFixed(1)}s</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="primary" className="flex-1" onClick={add}>
          <Plus weight="bold" /> Add shot
        </Button>
        {list.length ? (
          <Button size="sm" className="flex-1" onClick={composeAll}>
            Frame all again
          </Button>
        ) : null}
      </div>
    </Section>
  );
}

/* ───────────── skill ───────────── */

function SkillPanel() {
  const { doc, edit } = useEditorApi();
  return (
    <>
      <Section title="Animation style">
        <div className="space-y-1.5">
          {STYLE_NOTES.map((s) => (
            <button key={s.id} aria-pressed={doc.style === s.id} onClick={() => (edit((d) => void (d.style = s.id)), usePlayer.getState().seek(0), usePlayer.getState().play(true))} className={cn("block w-full rounded-xl border-2 px-3 py-2 text-left", doc.style === s.id ? "border-brand-500 bg-brand-50" : "border-border bg-white hover:border-brand-300")}>
              <span className="block text-[13px] font-bold">{s.label}</span>
              <span className="block text-xs leading-snug text-muted-foreground">{s.blurb}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="References">
        <p className="mb-2 text-xs leading-snug text-muted-foreground">Numbers and lessons from measured motion. The closest ones are shown to the AI so it learns the build, never the moves. Save your own from any beat.</p>
        <ul className="space-y-2">
          {[...(doc.references ?? []), ...LIBRARY].map((r) => (
            <li key={r.id} className="flex items-start gap-2">
              <details className="min-w-0 flex-1 text-xs leading-snug">
                <summary className="cursor-pointer font-bold">{r.name}</summary>
                <p className="mt-0.5 text-foreground/75">
                  Ready {r.secs.ready.toFixed(2)} s, move {r.secs.move.toFixed(2)} s, rest {r.secs.rest.toFixed(2)} s. {r.lesson}
                </p>
              </details>
              {doc.references?.includes(r) ? (
                <button aria-label={`Remove ${r.name}`} onClick={() => edit((d) => void (d.references = d.references?.filter((x) => x.id !== r.id)))} className="grid size-6 place-items-center rounded-md hover:bg-black/5">
                  <X weight="bold" className="size-3" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="What every beat follows">
        <dl className="space-y-3">
          {PRINCIPLES.map((p) => (
            <div key={p.title}>
              <dt className="text-[13px] font-bold">{p.title}</dt>
              <dd className="text-xs leading-relaxed text-foreground/75">{p.text}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}
