"use client";
// One scene on its stage and timeline. As an animatic it is drawings held still, cut and heard like the film; with motion
// the same beats move; in export its shots are handed to video models.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowsClockwise, CircleNotch, Eye, PersonSimpleRun, Scissors, SpeakerHigh, X } from "@phosphor-icons/react";
import { Popover, Toggle } from "@/components/beats/fields";
import { rewriteBeat } from "@/components/beats/generate";
import { duplicateBeat, Inspector, removeBeat, removeElement, removeShot, removeSound } from "@/components/beats/inspector";
import { ElementsPanel } from "@/components/beats/panels";
import { PlanView } from "@/components/beats/plan-view";
import { PromptBar } from "@/components/beats/prompt-bar";
import { Stage3D } from "@/components/beats/stage-3d";
import { EditorContext, useEditorApi, usePlayer, useView, type EditorApi, type Look } from "@/components/beats/state";
import { Timeline, Transport } from "@/components/beats/timeline";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { retime } from "@/lib/beats/actions";
import { compile } from "@/lib/beats/engine";
import { hasReference } from "@/lib/beats/references";
import type { AnimDoc } from "@/lib/beats/types";
import { isBehind, isLaid } from "@/lib/film/film";
import { layOut, recut } from "@/lib/film/layout";
import { keepSound } from "@/lib/film/sounds";
import type { FilmScene, Step } from "@/lib/film/types";
import { saveVersion, useProjects } from "@/lib/store";
import { ASPECTS, type Project } from "@/lib/types";
import { useCredits } from "@/lib/use-credits";
import { useMe } from "@/lib/use-me";
import { cn } from "@/lib/utils";
import { missingAudio, recordAudio, tooMany } from "./audio";
import { ExportPanel, Takes } from "./export-panel";
import { SoundTrack } from "./sound-track";

/** Keys that belong to the focused control: anything in a field, and Space on a button reached by keyboard. */
const taken = (e: KeyboardEvent) => {
  const t = e.target;
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!t.closest("[role=dialog]") || (e.key === " " && t.tagName === "BUTTON" && t.matches(":focus-visible")));
};

export function SceneEditor({ project, scene, step }: { project: Project; scene: FilmScene; step: Step }) {
  const updateScene = useProjects((s) => s.updateScene);
  const [draft, setDraft] = useState<AnimDoc | null>(null);
  const pending = useRef<AnimDoc | null>(null);
  const stored = scene.anim;
  const still = step === "animatic";
  const doc = useMemo<AnimDoc>(() => (still ? { ...(draft ?? stored), hold: true } : (draft ?? stored)), [draft, stored, still]);
  const compiled = useMemo(() => compile(doc), [doc]);
  const shape = ASPECTS.find((a) => a.id === project.aspect) ?? ASPECTS[1];
  const aspect = shape.w / shape.h;
  const { mode, panel, sel, tune, set } = useView();
  const place = project.environments.find((e) => e.id === (stored.envId ?? scene.place))?.name ?? "";

  const edit = useCallback((fn: (d: AnimDoc) => void) => {
    // A drag that was not finished is part of what is being changed.
    const base = pending.current;
    pending.current = null;
    setDraft(null);
    updateScene(project.id, scene.id, (s) => {
      const before = s.anim;
      const next = structuredClone(base ?? before);
      fn(next);
      delete next.hold;
      // Whatever is made on the animatic is a drawing until its motion is generated.
      if (still) for (const b of next.beats) if (!before.beats.some((x) => x.id === b.id && !x.held)) b.held = true;
      s.anim = keepSound(before, next, place);
    });
  }, [project.id, scene.id, updateScene, still, place]);
  const live = useCallback((fn: (d: AnimDoc) => void) => {
    const next = structuredClone(pending.current ?? stored);
    fn(next);
    pending.current = next;
    setDraft(next);
  }, [stored]);
  const commit = useCallback(() => {
    if (pending.current) edit(() => {});
  }, [edit]);
  const api: EditorApi = useMemo(() => ({ project, scene, step, doc, compiled, aspect, edit, live, commit, show: setDraft }), [project, scene, step, doc, compiled, aspect, edit, live, commit]);

  // A scene that only has a script is laid out when it is first opened.
  const empty = !isLaid(scene) && scene.beats.length > 0;
  useEffect(() => {
    if (!empty) return;
    const id = setTimeout(() => updateScene(project.id, scene.id, (s) => void layOut(useProjects.getState().projects[project.id], s), { track: false }), 60);
    return () => clearTimeout(id);
  }, [empty, project.id, scene.id, updateScene]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (taken(e)) return;
      const p = usePlayer.getState();
      const s = useView.getState().sel;
      if (e.key === " ") {
        e.preventDefault();
        p.play(!p.playing);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        p.play(false);
        p.seek((Math.round(p.t * 24) + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1)) / 24);
      } else if ((e.key === "Delete" || e.key === "Backspace") && s && s.kind !== "place") {
        e.preventDefault();
        ({ beat: removeBeat, shot: removeShot, element: removeElement, audio: removeSound })[s.kind](edit, s.id);
      } else if (e.key.toLowerCase() === "d" && (e.metaKey || e.ctrlKey) && s?.kind === "beat") {
        e.preventDefault();
        const b = doc.beats.find((x) => x.id === s.id);
        if (b) duplicateBeat(edit, b);
      } else if (e.key === "Escape") useView.getState().set({ sel: null, ball: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [edit, doc]);

  const exporting = step === "export";
  return (
    <EditorContext.Provider value={api}>
      <SoundTrack doc={doc} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className={cn("flex min-h-0 flex-1", exporting && "max-lg:flex-col")}>
          {panel === "add" && !exporting ? (
            <aside aria-label="Add" className="fixed inset-x-0 bottom-0 z-40 flex h-[62dvh] flex-col overflow-hidden rounded-t-[28px] bg-white shadow-dock lg:static lg:z-auto lg:h-auto lg:w-[290px] lg:shrink-0 lg:rounded-none lg:border-r lg:border-border/70 lg:shadow-none">
              <div className="flex h-12 shrink-0 items-center px-4">
                <span className="flex-1 text-[15px] font-extrabold">Add to the scene</span>
                <button aria-label="Close" onClick={() => set({ panel: null })} className="grid size-8 place-items-center rounded-full bg-muted">
                  <X weight="bold" className="size-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto"><ElementsPanel /></div>
            </aside>
          ) : null}
          <main className={cn("relative flex min-w-0 flex-1 flex-col", exporting && "max-lg:h-[34dvh] max-lg:flex-none")}>
            <div className={cn("flex min-h-0 flex-1 gap-3 p-3 pb-2", mode === "layout" && "flex-col xl:flex-row")}>
              {mode === "layout" ? <div className="min-h-0 min-w-0 flex-1"><PlanView /></div> : null}
              <Stage3D className="flex min-h-0 min-w-0 flex-1">{exporting ? <Takes /> : null}</Stage3D>
            </div>
            <div className="absolute right-4 top-4 z-10 rounded-full bg-white shadow-sm"><ViewMenu id={project.id} /></div>
            {empty ? (
              <div className="absolute inset-0 grid place-items-center bg-background/80 text-sm font-bold">
                <span className="flex items-center gap-2"><CircleNotch weight="bold" className="size-5 animate-spin text-brand-600" /> Laying out {scene.name}…</span>
              </div>
            ) : null}
          </main>
          {exporting ? (
            <aside aria-label="Export" className="min-h-0 overflow-y-auto bg-white max-lg:flex-1 lg:w-[380px] lg:shrink-0 lg:border-l lg:border-border/70"><ExportPanel /></aside>
          ) : sel ? (
            <aside aria-label="Properties" className={cn(sel.kind === "beat" && !tune && "max-lg:hidden", "fixed inset-x-0 bottom-0 z-40 h-[46dvh] overflow-hidden rounded-t-[28px] shadow-dock lg:static lg:z-auto lg:h-auto lg:w-[300px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-border/70 lg:shadow-none")}>
              <Inspector onClose={sel.kind === "beat" && window.innerWidth < 1024 ? () => set({ tune: false }) : undefined} />
            </aside>
          ) : null}
        </div>
        {exporting ? null : (
          <>
            <Actions />
            <PromptBar />
          </>
        )}
        <div className={cn("flex shrink-0 flex-col bg-white", exporting ? "h-[190px] max-lg:hidden" : "h-[31dvh] min-h-[190px] lg:h-[34dvh] lg:min-h-[256px]")}>
          <Transport />
          <Timeline />
        </div>
      </div>
    </EditorContext.Provider>
  );
}

function ViewMenu({ id }: { id: string }) {
  const { look, camera, arcs, ghosts, thirds, reference, set } = useView();
  const looks: { id: Look; label: string }[] = [{ id: "body", label: "Body" }, { id: "balls", label: "Balls" }, { id: "dots", label: "Dots" }];
  return (
    <Popover label="What the stage shows" button={<><Eye weight="fill" className="size-4" /> View</>} className="w-56">
      {() => (
        <>
          <div className="mb-2 flex rounded-full bg-muted p-1" role="radiogroup" aria-label="Characters as">
            {looks.map((l) => (
              <button key={l.id} role="radio" aria-checked={look === l.id} onClick={() => set({ look: l.id })} className={cn("h-7 flex-1 rounded-full text-xs font-bold", look === l.id ? "bg-white shadow-sm" : "text-muted-foreground")}>{l.label}</button>
            ))}
          </div>
          <div className="flex flex-col items-stretch gap-0.5">
            <Toggle on={camera === "free"} onClick={() => set({ camera: camera === "free" ? "shot" : "free" })}>Walk around the set</Toggle>
            <Toggle on={arcs} onClick={() => set({ arcs: !arcs })}>Arcs of the selected beat</Toggle>
            <Toggle on={ghosts} onClick={() => set({ ghosts: !ghosts })}>Onion skin while posing</Toggle>
            <Toggle on={thirds} onClick={() => set({ thirds: !thirds })}>Rule of thirds grid</Toggle>
            {hasReference(id) ? <Toggle on={reference} onClick={() => set({ reference: !reference })}>Compare with the video</Toggle> : null}
          </div>
        </>
      )}
    </Popover>
  );
}

/** What this step is for, as one or two buttons above the box. */
function Actions() {
  const { project, scene, doc, step, aspect, show } = useEditorApi();
  const updateScene = useProjects((s) => s.updateScene);
  const { audio, prices } = useCredits();
  const me = useMe();
  const sel = useView((s) => s.sel);
  const [busy, setBusy] = useState("");
  const stop = useRef(false);
  const silent = missingAudio(doc.audio);
  const cost = silent.reduce((n, a) => n + (a.kind === "voice" ? (prices?.audioVoice ?? 1) : (prices?.audioSfx ?? 2)), 0);
  const held = doc.beats.filter((b) => b.held).sort((a, b) => a.start - b.start);
  const chosen = sel?.kind === "beat" ? held.find((b) => b.id === sel.id) : undefined;
  const todo = chosen ? [chosen] : held;

  const record = async () => {
    stop.current = false;
    try {
      await saveVersion(project.id, "Before recording the sound");
      const n = await recordAudio(project.id, scene.id, silent.map((a) => a.id), { step: (i) => setBusy(`Recording ${i + 1} of ${silent.length}`), stopped: () => stop.current });
      toast(`${n} ${n === 1 ? "sound" : "sounds"} recorded.`, "success");
    } catch (e) {
      toast(tooMany(e) ? "That is all the sound that can be made this hour. What was recorded is kept. Press again later for the rest." : e instanceof Error ? e.message : "The sound could not be made.", "error");
    } finally {
      setBusy("");
    }
  };
  const again = async () => {
    await saveVersion(project.id, "Before laying the scene out again");
    updateScene(project.id, scene.id, (s) => void layOut(useProjects.getState().projects[project.id], s));
    useView.getState().set({ sel: null });
    usePlayer.getState().seek(0);
  };
  const cut = () => {
    updateScene(project.id, scene.id, (s) => recut(project, s));
    useView.getState().set({ sel: null, filter: "camera" });
    toast("The scene is cut again. What happens in it stayed the same.", "success");
  };
  const animate = async () => {
    stop.current = false;
    await saveVersion(project.id, "Before generating motion");
    const free = (id: string) => updateScene(project.id, scene.id, (s) => { const b = s.anim.beats.find((x) => x.id === id); if (b) delete b.held; });
    if (!me?.features.ai) {
      updateScene(project.id, scene.id, (s) => { for (const b of s.anim.beats) if (todo.some((x) => x.id === b.id)) delete b.held; });
      usePlayer.getState().seek(chosen?.start ?? 0);
      usePlayer.getState().play(true);
      return;
    }
    try {
      for (const [i, b] of todo.entries()) {
        if (stop.current) break;
        setBusy(`Beat ${i + 1} of ${todo.length}: ${b.label}`);
        const now = () => useProjects.getState().projects[project.id]?.film?.scenes.find((s) => s.id === scene.id);
        const d = now()?.anim;
        const beat = d?.beats.find((x) => x.id === b.id);
        if (!d || !beat) continue;
        const r = await rewriteBeat(d, beat, beat.text || beat.label, { aspect, env: project.environments.find((e) => e.id === d.envId), show });
        if (r.problem && /429|too many|limit|credit/i.test(r.problem)) {
          toast(`${r.problem} The rest are still drawings. Press again to carry on.`, "error");
          break;
        }
        if (r.offline || !r.beat) {
          free(b.id);
          continue;
        }
        const made = { ...r.beat, from: beat.from };
        updateScene(project.id, scene.id, (s) => {
          const before = s.anim;
          const by = made.dur - beat.dur;
          // What waited for this beat keeps waiting for it, together with its cuts.
          const after = (t: number) => t >= beat.start + beat.dur - 0.06;
          const next: AnimDoc = { ...before, beats: [...before.beats.map((x) => (x.id === made.id ? made : Math.abs(by) > 0.02 && after(x.start) ? { ...x, start: x.start + by } : x)), ...r.extra], shots: before.shots.map((x) => (Math.abs(by) <= 0.02 ? x : after(x.start) ? { ...x, start: x.start + by } : after(x.start + x.dur) ? { ...x, dur: Math.max(0.3, x.dur + by) } : x)) };
          s.anim = keepSound(before, made.rig ? retime(next, [made.id]) : next);
        });
      }
    } finally {
      show(null);
      setBusy("");
      usePlayer.getState().seek(chosen?.start ?? 0);
    }
  };
  const pill = "h-10 rounded-full px-4 text-[13px]";
  const row = "mx-3 mb-2 flex flex-wrap items-center justify-center gap-2";
  if (busy)
    return (
      <div className={row}>
        <span className="flex h-10 min-w-0 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-bold shadow-sm"><CircleNotch weight="bold" className="size-4 shrink-0 animate-spin text-brand-600" /> <span className="truncate">{busy}</span></span>
        <Button size="sm" className={pill} onClick={() => (stop.current = true)}>Stop after this one</Button>
      </div>
    );
  if (step === "animatic")
    return doc.elements.length ? (
      <div className={row}>
        {isBehind(scene) ? <Button size="sm" variant="primary" className={pill} onClick={() => void again()}><ArrowsClockwise weight="bold" /> The script changed. Lay it out again</Button> : null}
        {silent.length ? <Button size="sm" className={pill} disabled={!audio} title={audio ? "" : "Needs an ElevenLabs key on the server. Stand-in sounds play until then."} onClick={() => void record()}><SpeakerHigh weight="fill" className="text-[#f25ca2]" /> Record {silent.length === 1 ? "the sound" : `all ${silent.length} sounds`}{audio ? ` · ${cost} credits` : ""}</Button> : null}
        {doc.beats.length ? <Button size="sm" className={pill} onClick={cut}><Scissors weight="fill" className="text-[#ff9f1c]" /> Cut it again</Button> : null}
      </div>
    ) : null;
  return held.length ? (
    <div className={row}>
      <Button size="sm" variant="primary" className={pill} onClick={() => void animate()}>
        <PersonSimpleRun weight="fill" /> {chosen ? "Generate motion for this beat" : `Generate motion for this scene, ${held.length} ${held.length === 1 ? "beat" : "beats"}`}
      </Button>
    </div>
  ) : null;
}
