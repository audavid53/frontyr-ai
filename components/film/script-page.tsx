"use client";
// The script: scene by scene, what is seen, what is heard and what is said. Plain enough to read in a minute, and every
// part of it is what the animatic is laid out from.
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChatTeardropText, CircleNotch, FilmSlate, MagicWand, MapPin, PencilSimple, Plus, SpeakerHigh, Sparkle, Trash, VideoCamera } from "@phosphor-icons/react";
import { useView } from "@/components/beats/state";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { soundWords } from "@/lib/film/apply";
import { makeCharacter, newBeat } from "@/lib/film/film";
import { PACE_INFO, PACES, type FilmScene, type StoryBeat, type StoryLine } from "@/lib/film/types";
import { unwritten, writeFilm, writeScene, writeWaiting } from "@/lib/film/write";
import { useProjects } from "@/lib/store";
import { ModelPicker } from "./models";
import { CastRow } from "@/components/saved/cast-row";
import { addCharacter, addPlace } from "@/lib/saved/items";
import type { Character, Project } from "@/lib/types";
import { useMe } from "@/lib/use-me";
import { cn, uid } from "@/lib/utils";

type Editing = { beat: string; line?: string; what: "beat" | "line" } | null;

export function ScriptPage({ project, scene }: { project: Project; scene: FilmScene }) {
  const film = project.film!;
  const me = useMe();
  const ask = useView((s) => s.write);
  const [idea, setIdea] = useState(project.idea);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [sheet, setSheet] = useState<"rewrite" | "more" | null>(null);
  const [notes, setNotes] = useState("");
  const stop = useRef(false);
  const updateScene = useProjects((s) => s.updateScene);
  const change = (fn: (s: FilmScene) => void) => updateScene(project.id, scene.id, fn);
  const i = film.scenes.findIndex((s) => s.id === scene.id);
  const waiting = unwritten(project);
  const blank = !film.scenes.some((s) => s.beats.length || s.summary);
  const progress = { step: setBusy, stopped: () => stop.current };

  const run = async (first: string, work: () => Promise<string | void>) => {
    stop.current = false;
    setBusy(first);
    try {
      const said = await work();
      if (said) toast(said, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "The script could not be written.", "error");
    } finally {
      setBusy("");
    }
  };
  const write = (words: string, more = false) => {
    if (words.trim().length < 8) return toast("Say a little more about what happens.", "error");
    void run("Planning the scenes", async () => {
      const r = await writeFilm(project.id, words.trim(), progress, more);
      if (r.scenes[0]) useView.getState().set({ scene: r.scenes[0] });
      setSheet(null);
      setNotes("");
      const n = `${r.scenes.length} ${r.scenes.length === 1 ? "scene" : "scenes"}`;
      return r.offline ? `${n} read from your own words. With an OpenAI key the app writes the script itself.` : `${n} written.`;
    });
  };
  // An idea from the start page is written as soon as the page is there.
  const latest = useRef(write);
  useEffect(() => void (latest.current = write));
  useEffect(() => {
    if (!ask) return;
    const id = setTimeout(() => {
      useView.getState().set({ write: null });
      latest.current(ask);
    }, 200);
    return () => clearTimeout(id);
  }, [ask]);

  if (blank)
    return (
      <div className="flex-1 overflow-y-auto px-4 py-[6vh]">
        <section className="mx-auto max-w-[680px] rounded-[28px] bg-brand-gradient p-5 shadow-card">
          <h2 className="text-[26px] font-extrabold leading-tight tracking-tight text-[#16210c]">What is the film about?</h2>
          <div className="mt-4 rounded-[22px] bg-white p-3">
            <textarea aria-label="Your idea" value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={60_000} rows={7} disabled={!!busy} placeholder={"A courier races over rooftops with one hot soup. A pigeon wants it.\n\nA sentence is enough. You can also paste a whole story or script, of any length."} className="w-full resize-none bg-transparent px-1 text-base leading-relaxed outline-none placeholder:text-muted-foreground" />
            <CastRow
              project={project}
              cast={[...project.characters.map((c) => ({ kind: "character" as const, id: c.id, x: c })), ...project.environments.map((e) => ({ kind: "place" as const, id: e.id, x: e }))]}
              onRemove={(id) => useProjects.getState().update(project.id, (d) => { d.characters = d.characters.filter((c) => c.id !== id); d.environments = d.environments.filter((e) => e.id !== id); })}
              onAdd={(items) => useProjects.getState().update(project.id, (d) => { for (const i of items) { if (i.kind === "character") addCharacter(d, i); else if (i.kind === "place") addPlace(d, i); } })}
            />
            <div className="mb-1 flex justify-end"><ModelPicker /></div>
            <Button variant="dark" size="lg" className="mt-1 w-full" disabled={!!busy} onClick={() => write(idea)}>
              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />} {busy ? `${busy}…` : "Write the script"}
            </Button>
          </div>
        </section>
        <div className="mx-auto mt-4 max-w-[680px] text-center">
          <button className="text-sm font-bold text-brand-800 underline underline-offset-2" onClick={() => change((s) => void s.beats.push(newBeat()))}>
            Or write it yourself, beat by beat
          </button>
          {me && !me.features.ai ? <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-muted-foreground">No OpenAI key is set, so your own words are split into scenes and beats as they are. Write what happens, sentence by sentence.</p> : null}
        </div>
      </div>
    );

  const addBeat = () => {
    const b = newBeat();
    change((s) => void s.beats.push(b));
    setEditing({ beat: b.id, what: "beat" });
  };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-16 pt-3 lg:pt-5">
      <div className="mx-auto max-w-[720px]">
        {busy || waiting.length ? (
          <div className="mb-3 flex items-center gap-3 rounded-[20px] bg-white px-4 py-3 text-[13px] font-bold shadow-sm">
            {busy ? <CircleNotch weight="bold" className="size-4 animate-spin text-brand-700" /> : <Sparkle weight="fill" className="size-4 text-brand-600" />}
            <span className="flex-1">{busy ? `${busy}…` : `${waiting.length} ${waiting.length === 1 ? "scene is" : "scenes are"} planned but not written yet.`}</span>
            <Button size="sm" onClick={() => (busy ? ((stop.current = true), setBusy("Stopping after this one")) : void run("Writing", () => writeWaiting(project.id, progress)))}>
              {busy ? "Stop" : "Write them"}
            </Button>
          </div>
        ) : null}

        <section className="rounded-[26px] bg-brand-gradient p-4 text-[#16210c] shadow-card">
          <p className="text-[12.5px] font-extrabold">Scene {i + 1} of {film.scenes.length}</p>
          <input key={scene.name} aria-label="Scene name" defaultValue={scene.name} maxLength={80} onBlur={(e) => e.target.value.trim() && e.target.value !== scene.name && change((s) => void (s.name = e.target.value.trim()))} className="w-full bg-transparent text-2xl font-extrabold tracking-tight outline-none" />
          <textarea key={`s${scene.summary}`} aria-label="What the scene is about" defaultValue={scene.summary} rows={1} maxLength={2000} placeholder="What this scene is about" onBlur={(e) => e.target.value !== scene.summary && change((s) => void (s.summary = e.target.value))} className="field-sizing-content w-full resize-none bg-transparent text-[14px] font-semibold leading-snug outline-none placeholder:text-[#16210c]/60" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-white pl-3 pr-2 text-xs font-extrabold">
              <MapPin weight="fill" className="size-4 shrink-0 text-[#16b8a6]" />
              <select aria-label="Place" value={scene.place ?? ""} onChange={(e) => change((s) => void (s.place = e.target.value || undefined))} className="min-w-0 max-w-44 truncate bg-transparent outline-none">
                <option value="">Open stage</option>
                {project.environments.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </label>
            <span role="radiogroup" aria-label="Pace of the cutting" className="inline-flex h-9 items-center rounded-full bg-white p-1">
              {PACES.map((p) => (
                <button key={p} role="radio" aria-checked={scene.pace === p} title={PACE_INFO[p].blurb} onClick={() => change((s) => void (s.pace = p))} className={cn("h-7 rounded-full px-3 text-xs font-extrabold", scene.pace === p ? "bg-[#16210c] text-white" : "text-foreground/70")}>
                  {PACE_INFO[p].label}
                </button>
              ))}
            </span>
          </div>
          <p className="mt-2 text-xs font-semibold">{PACE_INFO[scene.pace].blurb}</p>
        </section>

        <ol className="mt-3 space-y-2.5">
          {scene.beats.map((b, n) => (
            <BeatCard key={b.id} n={n + 1} beat={b} chars={project.characters} onEdit={(line) => setEditing({ beat: b.id, line, what: line === undefined ? "beat" : "line" })} />
          ))}
        </ol>
        {scene.beats.length ? null : <p className="mt-5 text-center text-sm text-muted-foreground">Nothing happens here yet.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button className="flex-1" onClick={addBeat}>
            <Plus weight="bold" /> Add a beat
          </Button>
          <Button variant="soft" className="flex-1" disabled={!!busy} onClick={() => setSheet("rewrite")}>
            <Sparkle weight="fill" /> {scene.beats.length ? "Change this scene" : "Write this scene"}
          </Button>
          <Button variant="soft" className="flex-1" disabled={!!busy} onClick={() => setSheet("more")}>
            <FilmSlate weight="fill" /> Write more scenes
          </Button>
        </div>
      </div>

      {editing ? <Editor key={`${editing.beat}${editing.line}`} project={project} scene={scene} editing={editing} onOpen={setEditing} /> : null}
      <Sheet open={sheet === "rewrite"} onClose={() => setSheet(null)} title={scene.beats.length ? "Change this scene" : "Write this scene"}>
        <Textarea aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} maxLength={2000} placeholder={scene.beats.length ? "Make the ending land harder. Give the pigeon the last word." : "What happens in this scene?"} />
        <Button variant="primary" className="mt-3 w-full" disabled={!!busy || notes.trim().length < 3} onClick={() => void run(`Writing ${scene.name}`, async () => {
          const had = scene.beats.length > 0;
          if (!had) change((s) => void (s.summary = [s.summary, notes.trim()].filter(Boolean).join(" ")));
          const r = await writeScene(project.id, scene.id, had ? notes.trim() : "");
          if (r === "offline") throw new Error("Writing a scene needs an OpenAI key on the server. You can still add and edit beats by hand.");
          setSheet(null);
          setNotes("");
        })}>
          {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {busy ? `${busy}…` : "Write"}
        </Button>
      </Sheet>
      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title="Write more scenes">
        <p className="mb-3 text-sm text-muted-foreground">They go after the last scene, with the same characters and places. There is no limit to how long a film can be.</p>
        <Textarea aria-label="What happens next" value={notes} onChange={(e) => setNotes(e.target.value)} rows={6} maxLength={60_000} placeholder="What happens next?" />
        <Button variant="primary" className="mt-3 w-full" disabled={!!busy || notes.trim().length < 8} onClick={() => write(notes, true)}>
          {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {busy ? `${busy}…` : "Write them"}
        </Button>
      </Sheet>
    </div>
  );
}

function BeatCard({ n, beat, chars, onEdit }: { n: number; beat: StoryBeat; chars: Character[]; onEdit: (line?: string) => void }) {
  return (
    <li className="flex gap-3 rounded-[24px] bg-white p-3.5 shadow-sm">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-100 text-[13px] font-extrabold text-brand-900">{n}</span>
      <div className="min-w-0 flex-1 space-y-2.5">
        {beat.action || !beat.lines.length ? <button onClick={() => onEdit()} className="group flex w-full gap-2 text-left">
          <FilmSlate weight="fill" className="mt-[3px] size-[17px] shrink-0 text-[#ff7a59]" />
          <span className="min-w-0 flex-1 text-[15px] font-medium leading-relaxed">{beat.action ? <Named text={beat.action} chars={chars} /> : <i className="text-muted-foreground">What do we see?</i>}</span>
          <PencilSimple weight="fill" className="mt-1 size-4 shrink-0 text-foreground/25 group-hover:text-foreground/60" />
        </button> : null}
        {beat.lines.map((l) => {
          const c = chars.find((x) => x.id === l.who);
          const color = c?.color ?? "#64748b";
          return (
            <button key={l.id} onClick={() => onEdit(l.id)} className="relative block w-full py-1 pl-4 text-left">
              <span aria-hidden className="absolute inset-y-0 left-0 w-3 rounded-l-[16px] border-y-[2.5px] border-l-[3px]" style={{ borderColor: color }} />
              <span className="text-[13px] font-extrabold" style={{ color: `color-mix(in srgb, ${color} 70%, #16210c)` }}>{c?.name ?? "Someone"}</span>
              {l.delivery ? <span className="text-[13px] italic text-muted-foreground"> ({l.delivery})</span> : null}
              <span className="flex gap-1.5 text-[16px] font-bold leading-snug">
                <ChatTeardropText weight="fill" className="mt-[3px] size-4 shrink-0" style={{ color }} />
                {l.text}
              </span>
            </button>
          );
        })}
        {beat.sound || beat.shot ? (
          <button onClick={() => onEdit()} className="flex w-full flex-wrap gap-1.5 text-left text-[12.5px] font-semibold">
            {beat.sound ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-50 px-2.5 py-1 text-[#8a1f56]">
                <SpeakerHigh weight="fill" className="size-3.5 text-[#f25ca2]" /> {beat.sound}
              </span>
            ) : null}
            {beat.shot ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[#6b4300]">
                <VideoCamera weight="fill" className="size-3.5 text-[#ff9f1c]" /> {beat.shot}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
    </li>
  );
}

function Named({ text, chars }: { text: string; chars: Character[] }) {
  const names = chars.map((c) => c.name).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length) return text;
  const re = new RegExp(`\\b(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  return text.split(re).map((part, i) => {
    const c = chars.find((x) => x.name.toLowerCase() === part.toLowerCase());
    return c ? <b key={i} className="font-extrabold" style={{ color: `color-mix(in srgb, ${c.color} 72%, #16210c)` }}>{part}</b> : part;
  });
}

function Editor({ project, scene, editing, onOpen }: { project: Project; scene: FilmScene; editing: NonNullable<Editing>; onOpen: (e: Editing) => void }) {
  const updateScene = useProjects((s) => s.updateScene);
  const beat = scene.beats.find((b) => b.id === editing.beat);
  const [draft, setDraft] = useState<StoryBeat | undefined>(() => beat && structuredClone(beat));
  const [line, setLine] = useState<StoryLine>(() => beat?.lines.find((l) => l.id === editing.line) ?? { id: uid("ln"), who: beat?.who[0] ?? project.characters[0]?.id ?? "", text: "", delivery: "" });
  if (!beat || !draft) return null;
  const change = (fn: (b: StoryBeat, s: FilmScene) => void) => updateScene(project.id, scene.id, (s) => { const b = s.beats.find((x) => x.id === beat.id); if (b) fn(b, s); });
  const close = () => onOpen(null);
  const who = (ids: string[], onPick: (id: string) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {project.characters.map((c) => (
        <Chip key={c.id} active={ids.includes(c.id)} color={`color-mix(in srgb, ${c.color} 78%, #16210c)`} onClick={() => onPick(c.id)}>{c.name}</Chip>
      ))}
      <Chip onClick={() => {
        const c = makeCharacter(project, `Character ${project.characters.length + 1}`);
        useProjects.getState().update(project.id, (p) => void p.characters.push(c));
        onPick(c.id);
      }}><Plus weight="bold" /> New</Chip>
    </div>
  );
  if (editing.what === "line")
    return (
      <Sheet open onClose={close} title={editing.line ? "Line" : "New line"} actions={editing.line ? <Button size="iconSm" variant="danger" aria-label="Delete line" onClick={() => (change((b) => void (b.lines = b.lines.filter((l) => l.id !== line.id))), close())}><Trash weight="fill" /></Button> : null}>
        <div className="space-y-3 pb-2">
          <div><Label>Who speaks</Label>{who([line.who], (id) => setLine({ ...line, who: id }))}</div>
          <div><Label>How</Label><Input value={line.delivery} maxLength={160} onChange={(e) => setLine({ ...line, delivery: e.target.value })} placeholder="leaning in, whispering" className="italic" /></div>
          <div><Label>Line</Label><Textarea autoFocus rows={3} maxLength={800} value={line.text} onChange={(e) => setLine({ ...line, text: e.target.value })} /></div>
          <Button variant="primary" className="w-full" disabled={!line.text.trim()} onClick={() => {
            change((b) => {
              const i = b.lines.findIndex((l) => l.id === line.id);
              if (i >= 0) b.lines[i] = line;
              else b.lines.push(line);
              if (line.who && !b.who.includes(line.who)) b.who.push(line.who);
            });
            close();
          }}>Save</Button>
        </div>
      </Sheet>
    );
  const place = project.environments.find((e) => e.id === scene.place)?.name ?? "";
  const move = (by: number) => change((_, s) => {
    const i = s.beats.findIndex((b) => b.id === beat.id);
    const [x] = s.beats.splice(i, 1);
    s.beats.splice(Math.max(0, i + by), 0, x);
  });
  return (
    <Sheet open onClose={close} title="Beat" actions={<>
      <Button size="iconSm" variant="ghost" aria-label="Move up" onClick={() => move(-1)}><ArrowUp weight="bold" /></Button>
      <Button size="iconSm" variant="ghost" aria-label="Move down" onClick={() => move(1)}><ArrowDown weight="bold" /></Button>
      <Button size="iconSm" variant="danger" aria-label="Delete beat" onClick={() => (change((_, s) => void (s.beats = s.beats.filter((b) => b.id !== beat.id))), close())}><Trash weight="fill" /></Button>
    </>}>
      <div className="space-y-3 pb-2">
        <div><Label>Action</Label><Textarea autoFocus rows={3} maxLength={2000} value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} placeholder="What do we see?" /></div>
        <div><Label>Who is in it</Label>{who(draft.who, (id) => setDraft({ ...draft, who: draft.who.includes(id) ? draft.who.filter((x) => x !== id) : [...draft.who, id] }))}</div>
        <div><Label>Sound</Label><Input value={draft.sound} maxLength={200} onChange={(e) => setDraft({ ...draft, sound: e.target.value })} placeholder={soundWords(draft.action, place) || "What do we hear?"} /></div>
        <div><Label>Shot, if you want one in particular</Label><Input value={draft.shot} maxLength={200} onChange={(e) => setDraft({ ...draft, shot: e.target.value })} placeholder="Close up, low angle" /></div>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => {
            change((b) => void Object.assign(b, { ...draft, lines: b.lines }));
            onOpen({ beat: beat.id, what: "line" });
          }}><ChatTeardropText weight="fill" /> Add a line</Button>
          <Button variant="primary" className="flex-1" onClick={() => {
            // A new action is heard too, unless somebody wrote the sound.
            const sound = draft.sound || (beat.action ? "" : soundWords(draft.action, place));
            change((b) => void Object.assign(b, { ...draft, sound, lines: b.lines }));
            close();
          }}>Save</Button>
        </div>
      </div>
    </Sheet>
  );
}
