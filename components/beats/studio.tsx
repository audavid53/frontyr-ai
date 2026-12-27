"use client";
// The animation editor: add things from the side, put beats on an endless timeline, adjust every decision on
// the right, watch it in the middle. One document, two ways to look at it: Action and Layout.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Export, FilmReel, FilmScript, FilmSlate, GlobeHemisphereWest, GraduationCap, GridNine, Shapes, SneakerMove, X, type Icon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { HistoryControls } from "@/components/studio/history-controls";
import { pickMime } from "@/components/studio/render/recorder";
import { compile } from "@/lib/beats/engine";
import { shotPrompt } from "@/lib/beats/words";
import { docEnd, emptyDoc, type AnimDoc } from "@/lib/beats/types";
import { hasReference } from "@/lib/beats/references";
import { useProjects } from "@/lib/store";
import { ASPECTS, type Project } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Toggle } from "./fields";
import { duplicateBeat, Inspector, removeBeat, removeElement, removeShot } from "./inspector";
import { Panel } from "./panels";
import { PlanView } from "./plan-view";
import { Stage3D } from "./stage-3d";
import { EditorContext, usePlayer, useView, type EditorApi, type Look, type PanelId } from "./state";
import { Timeline, Transport } from "./timeline";

const NAV: { id: PanelId; label: string; icon: Icon }[] = [
  { id: "script", label: "Script", icon: FilmScript },
  { id: "world", label: "World", icon: GlobeHemisphereWest },
  { id: "elements", label: "Elements", icon: Shapes },
  { id: "beats", label: "Beats", icon: SneakerMove },
  { id: "shots", label: "Shots", icon: FilmSlate },
  { id: "skill", label: "Style", icon: GraduationCap },
];
/** Keys that belong to the focused control: anything in a field, and Space on a button reached by keyboard. */
const taken = (e: KeyboardEvent) => {
  const t = e.target;
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (e.key === " " && t.tagName === "BUTTON" && t.matches(":focus-visible")));
};

export function BeatStudio({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const [draft, setDraft] = useState<AnimDoc | null>(null);
  const pending = useRef<AnimDoc | null>(null);
  const stored = useMemo(() => project.anim ?? emptyDoc(), [project.anim]);
  const doc = draft ?? stored;
  const compiled = useMemo(() => compile(doc), [doc]);
  const shape = ASPECTS.find((a) => a.id === project.aspect) ?? ASPECTS[1];
  const aspect = shape.w / shape.h;
  const { mode, look, camera, arcs, thirds, reference, panel, sel, set } = useView();
  const [exporting, setExporting] = useState(false);

  const edit = useCallback((fn: (d: AnimDoc) => void) => {
    // A drag that was not finished is part of what is being changed.
    const base = pending.current;
    pending.current = null;
    setDraft(null);
    update(project.id, (p) => {
      p.anim = structuredClone(base ?? p.anim ?? emptyDoc());
      fn(p.anim);
    });
  }, [project.id, update]);
  const live = useCallback((fn: (d: AnimDoc) => void) => {
    const next = structuredClone(pending.current ?? stored);
    fn(next);
    pending.current = next;
    setDraft(next);
  }, [stored]);
  const commit = useCallback(() => {
    if (pending.current) edit(() => {});
  }, [edit]);
  const api: EditorApi = useMemo(() => ({ project, doc, compiled, aspect, edit, live, commit, show: setDraft }), [project, doc, compiled, aspect, edit, live, commit]);

  // A different project starts at its beginning, with nothing selected.
  useEffect(() => {
    usePlayer.setState({ t: 0, playing: false });
    const empty = !useProjects.getState().projects[project.id]?.anim?.elements.length;
    useView.getState().set({ sel: null, ball: null, mode: "action", camera: "shot", orbit: false, reference: false, panel: window.innerWidth < 1024 ? null : empty ? "elements" : "beats" });
    return () => usePlayer.getState().play(false);
  }, [project.id]);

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
      } else if ((e.key === "Delete" || e.key === "Backspace") && s) {
        e.preventDefault();
        const remove = { beat: removeBeat, shot: removeShot, element: removeElement }[s.kind];
        remove(edit, s.id);
      } else if (e.key.toLowerCase() === "d" && (e.metaKey || e.ctrlKey) && s?.kind === "beat") {
        e.preventDefault();
        const b = doc.beats.find((x) => x.id === s.id);
        if (b) duplicateBeat(edit, b);
      } else if (e.key === "Escape") useView.getState().set({ sel: null, ball: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [edit, doc]);

  const wide = panel === "script" || panel === "world";
  const looks: { id: Look; label: string }[] = [
    { id: "body", label: "Body" },
    { id: "balls", label: "Balls" },
    { id: "dots", label: "Dots" },
  ];
  return (
    <EditorContext.Provider value={api}>
      <div className="flex h-dvh flex-col overflow-hidden bg-[#e9eee3]">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-white px-3">
          <Link href="/studio" aria-label="Back to projects" className="grid size-9 shrink-0 place-items-center rounded-xl hover:bg-black/5">
            <ArrowLeft weight="bold" className="size-5" />
          </Link>
          <input key={project.title} aria-label="Project name" defaultValue={project.title} maxLength={120} onBlur={(e) => e.target.value.trim() && e.target.value !== project.title && update(project.id, (d) => void (d.title = e.target.value.trim()))} className="h-9 w-24 min-w-0 flex-1 truncate rounded-lg bg-transparent px-2 text-sm font-bold outline-none hover:bg-black/5 focus:bg-white focus:ring-2 focus:ring-brand-300 lg:max-w-64" />
          <div className="flex rounded-xl bg-muted p-1" role="radiogroup" aria-label="View">
            {(["action", "layout"] as const).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} onClick={() => set({ mode: m, orbit: false, ...(m === "layout" ? { camera: "shot", panel: window.innerWidth < 1024 ? null : "shots" } : {}) })} className={cn("h-7 rounded-lg px-3 text-xs font-bold", mode === m ? "bg-white text-brand-800 shadow-sm" : "text-muted-foreground")}>
                {m === "action" ? "Action" : "Layout"}
              </button>
            ))}
          </div>
          <span className="hidden flex-1 lg:block" />
          <HistoryControls project={project} className="hidden bg-transparent shadow-none sm:flex" />
          <Button size="sm" variant="primary" className="h-9 px-3 sm:px-4" onClick={() => setExporting(true)}>
            <Export weight="bold" /> <span className="hidden sm:inline">Export</span>
          </Button>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav aria-label="Add and edit" className="hidden w-[72px] shrink-0 flex-col gap-1 border-r border-border bg-white px-1.5 py-2 lg:flex">
            {NAV.map(({ id, label, icon: I }) => (
              <button key={id} onClick={() => set({ panel: panel === id ? null : id })} aria-pressed={panel === id} className={cn("flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold", panel === id ? "bg-brand-100 text-brand-900" : "text-foreground/75 hover:bg-black/5")}>
                <I weight={panel === id ? "fill" : "regular"} className="size-5" />
                {label}
              </button>
            ))}
          </nav>
          {panel ? (
            <aside aria-label={NAV.find((n) => n.id === panel)?.label} className={cn("fixed inset-x-0 bottom-0 z-40 flex h-[62dvh] flex-col overflow-hidden rounded-t-3xl border-border bg-white shadow-dock lg:static lg:z-auto lg:h-auto lg:rounded-none lg:border-r lg:shadow-none", wide ? "lg:w-[390px]" : "lg:w-[300px]", "lg:shrink-0")}>
              <div className="flex h-11 shrink-0 items-center border-b border-border px-4 lg:hidden">
                <span className="flex-1 text-sm font-bold">{NAV.find((n) => n.id === panel)?.label}</span>
                <button aria-label="Close" onClick={() => set({ panel: null })} className="grid size-8 place-items-center">
                  <X weight="bold" className="size-4" />
                </button>
              </div>
              <div className={cn("flex min-h-0 flex-1 flex-col", !wide && "overflow-y-auto")}>
                <Panel id={panel} />
              </div>
            </aside>
          ) : null}

          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-white px-2 no-scrollbar">
              {looks.map((l) => (
                <Toggle key={l.id} on={look === l.id} onClick={() => set({ look: l.id })}>
                  {l.label}
                </Toggle>
              ))}
              <span className="mx-1 h-5 w-px shrink-0 bg-border" />
              {mode === "action" ? (
                <>
                  <Toggle on={camera === "free"} onClick={() => set({ camera: camera === "free" ? "shot" : "free" })}>
                    Walk around
                  </Toggle>
                  <Toggle on={arcs} onClick={() => set({ arcs: !arcs })}>
                    Arcs
                  </Toggle>
                  <Toggle on={thirds} onClick={() => set({ thirds: !thirds })} label="Rule of thirds grid">
                    <GridNine weight="bold" className="size-4" />
                  </Toggle>
                </>
              ) : null}
              {hasReference(project.id) ? (
                <Toggle on={reference} onClick={() => set({ reference: !reference })} label="Show the balls measured from the lesson">
                  <span className="whitespace-nowrap">Compare with the video</span>
                </Toggle>
              ) : null}
            </div>
            <div className={cn("flex min-h-0 flex-1 gap-3 p-3", mode === "layout" && "flex-col xl:flex-row")}>
              {mode === "layout" ? (
                <div className="min-h-0 min-w-0 flex-1">
                  <PlanView />
                </div>
              ) : null}
              <Stage3D className="flex min-h-0 min-w-0 flex-1" />
            </div>
          </main>

          {sel ? (
            <aside aria-label="Properties" className="fixed inset-x-0 bottom-0 z-40 h-[62dvh] overflow-hidden rounded-t-3xl shadow-dock lg:static lg:z-auto lg:h-auto lg:w-[312px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-border lg:shadow-none">
              <Inspector />
            </aside>
          ) : null}
        </div>

        <div className="flex h-[34dvh] min-h-[190px] shrink-0 flex-col border-t border-border bg-white lg:h-[272px]">
          <Transport />
          <Timeline />
        </div>
        <nav aria-label="Add and edit" className="flex shrink-0 border-t border-border bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {NAV.map(({ id, label, icon: I }) => (
            <button key={id} onClick={() => set({ panel: id, sel: null })} className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-foreground/75">
              <I weight="fill" className="size-5" />
              {label}
            </button>
          ))}
        </nav>
        {exporting ? <ExportSheet api={api} onClose={() => setExporting(false)} /> : null}
      </div>
    </EditorContext.Provider>
  );
}

const save = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

function ExportSheet({ api: { project, doc }, onClose }: { api: EditorApi; onClose: () => void }) {
  const [at, setAt] = useState<number | null>(null);
  const stop = useRef(false);
  const end = docEnd(doc);
  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "animation";
  const shots = [...doc.shots].sort((a, b) => a.start - b.start);

  const record = async () => {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-stage] canvas");
    if (!canvas || !end || typeof MediaRecorder === "undefined") return toast("There is nothing to record yet.", "error");
    const view = useView.getState();
    const before = { sel: view.sel, arcs: view.arcs, camera: view.camera, orbit: view.orbit, reference: view.reference };
    const { loop } = usePlayer.getState();
    stop.current = false;
    view.set({ sel: null, arcs: false, camera: "shot", orbit: false, reference: false });
    usePlayer.setState({ playing: false, loop: false, t: 0 });
    await new Promise((r) => setTimeout(r, 400));
    const mime = pickMime();
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 12_000_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const done = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.start(500);
    usePlayer.setState({ playing: true });
    await new Promise<void>((r) => {
      const watch = () => {
        const p = usePlayer.getState();
        setAt(Math.min(1, p.t / end));
        if (stop.current || !p.playing) return r();
        requestAnimationFrame(watch);
      };
      watch();
    });
    usePlayer.setState({ playing: false, loop });
    rec.stop();
    await done;
    useView.getState().set(before);
    setAt(null);
    if (stop.current) return;
    save(new Blob(parts, { type: mime }), `${slug}-blockout.${mime.includes("mp4") ? "mp4" : "webm"}`);
    toast("Block-out video saved.", "success");
  };
  const prompts = shots.map((s) => `### ${s.name}\n\n${shotPrompt(project, doc, s)}`).join("\n\n\n");

  return (
    <Sheet open onClose={() => ((stop.current = true), onClose())} title="Export">
      <div className="space-y-5 pb-3">
        <div>
          <h3 className="text-sm font-bold">Block-out video</h3>
          <p className="mb-2 text-sm text-muted-foreground">Plays the animation once through the shot cameras and saves it. Use it as the motion reference for a video model. It takes as long as it plays, {end.toFixed(1)} seconds.</p>
          <Button variant="primary" onClick={at === null ? record : () => (stop.current = true)} disabled={!end}>
            <FilmReel weight="fill" /> {at === null ? "Record the block-out" : `Recording ${Math.round(at * 100)}%. Stop`}
          </Button>
        </div>
        <div>
          <h3 className="text-sm font-bold">Prompts, one per shot</h3>
          <p className="mb-2 text-sm text-muted-foreground">Every decision on the timeline written out for a video model.</p>
          {shots.length ? (
            <>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-muted p-3 font-sans text-xs leading-relaxed">{prompts}</pre>
              <Button className="mt-2" onClick={() => navigator.clipboard.writeText(prompts).then(() => toast("Prompts copied.", "success"), () => toast("The browser did not allow copying.", "error"))}>
                Copy prompts
              </Button>
            </>
          ) : (
            <p className="text-sm">Add a shot first.</p>
          )}
        </div>
      </div>
    </Sheet>
  );
}
