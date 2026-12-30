"use client";
// One film from idea to export: five steps, each a round coloured icon, and the scenes of the film beside them. One scene
// is open at a time, so a film can be as long as it likes.
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Books, Copy, DotsThree, Plus, Trash, ArrowUp, ArrowDown } from "@phosphor-icons/react";
import { Popover } from "@/components/beats/fields";
import { usePlayer, useView } from "@/components/beats/state";
import { HistoryControls } from "@/components/studio/history-controls";
import { toast } from "@/components/ui/toast";
import { emptyFilm, filmLength, isBehind, isLaid, newScene, sceneLength } from "@/lib/film/film";
import { STEPS, type Film, type FilmScene, type Step } from "@/lib/film/types";
import { saveVersion, useProjects } from "@/lib/store";
import type { Project } from "@/lib/types";
import { cn, formatTime, uid } from "@/lib/utils";
import { ScenePicture } from "./pictures";
import { Round, STEP_LOOK, wash } from "./look";
import { SavedPicker } from "@/components/saved/picker";
import { addScene } from "@/lib/saved/items";
import { saveCard } from "@/lib/saved/store";
import { useLibrarySync } from "@/lib/saved/sync";
import { ScriptPage } from "./script-page";
import { WorldPage } from "./world-page";
import { ModelSettings } from "./models";
import { FilmingBar, TakeWatcher } from "./export-panel";
import { SceneEditor } from "./scene-editor";

export const goTo = (id: string, step: Step) => {
  usePlayer.getState().play(false);
  useView.getState().set({ sel: null, ball: null, panel: null, mode: "action" });
  useProjects.getState().update(id, (p) => void (p.film && (p.film.step = step)), { track: false });
};
export const openScene = (id: string) => {
  usePlayer.setState({ t: 0, playing: false });
  useView.getState().set({ scene: id, sel: null, ball: null, panel: null });
};

export function FilmStudio({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  useLibrarySync();
  const open = useView((s) => s.scene);
  const film: Film = project.film ?? emptyFilm();
  const scene = film.scenes.find((s) => s.id === open) ?? film.scenes[0];
  const step = film.step;

  // Another project starts at its first scene, with nothing selected.
  useEffect(() => {
    usePlayer.setState({ t: 0, playing: false });
    useView.getState().set({ scene: null, sel: null, ball: null, mode: "action", camera: "shot", orbit: false, reference: false, panel: null, filter: "all" });
    return () => usePlayer.getState().play(false);
  }, [project.id]);

  const next = STEPS[STEPS.indexOf(step) + 1];
  const forward = () => {
    if (step === "script" && !film.scenes.some((s) => s.beats.length)) return toast("Write the script first, or press Animatic to build a scene by hand.", "error");
    goTo(project.id, next);
  };
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <TakeWatcher project={project} />
      <FilmingBar />
      <header className="shrink-0 bg-white shadow-sm">
        <div className="flex h-[60px] items-center gap-2 px-3">
          <Link href="/studio" aria-label="Back to projects" className="grid size-9 shrink-0 place-items-center rounded-full bg-muted hover:bg-brand-100">
            <ArrowLeft weight="bold" className="size-4" />
          </Link>
          <input key={project.title} aria-label="Film name" defaultValue={project.title} maxLength={120} onBlur={(e) => e.target.value.trim() && e.target.value !== project.title && update(project.id, (d) => void (d.title = e.target.value.trim()))} className="h-9 w-24 min-w-0 flex-1 truncate rounded-full bg-transparent px-2 text-[15px] font-extrabold outline-none hover:bg-black/5 focus:bg-white focus:ring-2 focus:ring-brand-300 lg:max-w-60" />
          <nav aria-label="Steps" className="hidden flex-1 justify-center gap-1 lg:flex">
            <Steps step={step} onGo={(s) => goTo(project.id, s)} />
          </nav>
          <ModelSettings />
          <HistoryControls project={project} className="bg-transparent shadow-none" />
          {next ? (
            <button onClick={forward} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-extrabold text-white shadow-sm transition hover:brightness-105 active:scale-95" style={{ background: `color-mix(in srgb, ${STEP_LOOK[next].color} 78%, #16210c)` }}>
              <span className="max-sm:hidden">{STEP_LOOK[step].next}</span>
              <span className="sm:hidden">Next</span> <ArrowRight weight="bold" className="size-4" />
            </button>
          ) : null}
        </div>
        <nav aria-label="Steps" className="flex justify-between px-2 pb-2 lg:hidden">
          <Steps step={step} onGo={(s) => goTo(project.id, s)} />
        </nav>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {step === "world" ? null : <Scenes project={project} film={film} open={scene} />}
        {step === "script" ? <ScriptPage key={scene.id} project={project} scene={scene} /> : step === "world" ? <WorldPage project={project} /> : <SceneEditor key={scene.id} project={project} scene={scene} step={step} />}
      </div>
    </div>
  );
}

function Steps({ step, onGo }: { step: Step; onGo: (s: Step) => void }) {
  return STEPS.map((s) => {
    const l = STEP_LOOK[s];
    const on = s === step;
    return (
      <button key={s} aria-current={on ? "step" : undefined} onClick={() => onGo(s)} className={cn("flex items-center gap-2 rounded-full p-1 text-[13px] font-extrabold transition active:scale-95 max-lg:min-w-0 max-lg:flex-1 max-lg:flex-col max-lg:gap-0.5 max-lg:rounded-2xl max-lg:text-[11px] lg:pr-3.5", on ? "text-foreground" : "text-foreground/65 hover:bg-black/5")} style={on ? { background: wash(l.color, 22) } : undefined}>
        <Round icon={l.icon} color={l.color} className="size-8" />
        {l.label}
      </button>
    );
  });
}

/** The scenes of the film: a column on a wide screen, a row on a phone. */
function Scenes({ project, film, open }: { project: Project; film: Film; open: FilmScene }) {
  const change = (fn: (f: Film) => void) => useProjects.getState().update(project.id, (p) => void (p.film && fn(p.film)));
  const [picking, setPicking] = useState(false);
  const keep = (s: FilmScene) => {
    const r = saveCard(project.id, "scene", s.id);
    if (r) toast(r.fresh ? `${s.name} is in your library, with everybody in it.` : `${s.name} is up to date in your library.`, "success");
  };
  const add = () => {
    const s = newScene({ name: `Scene ${film.scenes.length + 1}`, place: open.place });
    const place = project.environments.find((e) => e.id === open.place);
    if (place) Object.assign(s.anim, { envId: place.id, sky: place.skyColor, floor: place.floorColor });
    change((f) => void f.scenes.splice(f.scenes.findIndex((x) => x.id === open.id) + 1, 0, s));
    openScene(s.id);
  };
  const copy = (s: FilmScene) => {
    const c: FilmScene = { ...structuredClone(s), id: uid("sc"), name: `${s.name} copy`, takes: undefined, picked: undefined };
    change((f) => void f.scenes.splice(f.scenes.findIndex((x) => x.id === s.id) + 1, 0, c));
    openScene(c.id);
  };
  const move = (s: FilmScene, by: number) =>
    change((f) => {
      const i = f.scenes.findIndex((x) => x.id === s.id);
      const [x] = f.scenes.splice(i, 1);
      f.scenes.splice(Math.max(0, i + by), 0, x);
    });
  const remove = async (s: FilmScene) => {
    await saveVersion(project.id, `Before deleting “${s.name}”`);
    change((f) => void (f.scenes = f.scenes.length > 1 ? f.scenes.filter((x) => x.id !== s.id) : [newScene({ name: "Scene 1" })]));
    useView.getState().set({ scene: null, sel: null });
    toast(`${s.name} deleted. Undo brings it back.`);
  };
  return (
    <aside aria-label="Scenes" className="flex shrink-0 flex-col lg:w-[212px] lg:border-r lg:border-border/70 lg:bg-white/60">
      <div className="hidden h-11 shrink-0 items-center px-4 text-[13px] font-extrabold lg:flex">
        <span className="flex-1">Scenes</span>
        <span className="text-xs font-semibold tabular-nums text-muted-foreground" title="Length of the film">{formatTime(filmLength(film), false)}</span>
      </div>
      <ol className="no-scrollbar flex min-h-0 gap-2 overflow-auto px-3 pt-1 max-lg:py-2 lg:flex-1 lg:flex-col lg:pb-3">
        {film.scenes.map((s, i) => {
          const on = s.id === open.id;
          return (
            <li key={s.id} className={cn("group relative shrink-0 rounded-[20px] bg-white p-1.5 shadow-sm max-lg:rounded-full max-lg:p-1", on ? "ring-[2.5px] ring-brand-500" : "ring-1 ring-border/70")}>
              <button aria-current={on} onClick={() => openScene(s.id)} className="block w-full text-left max-lg:flex max-lg:items-center max-lg:gap-2 max-lg:pr-3">
                <ScenePicture project={project} scene={s} className="h-[74px] rounded-[15px] max-lg:size-8 max-lg:rounded-full" />
                <span className="flex items-baseline gap-1.5 px-1.5 pb-0.5 pt-1.5 max-lg:p-0">
                  <span className="text-xs font-extrabold text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-extrabold max-lg:max-w-28">{s.name}</span>
                  <span className="text-[11px] font-semibold tabular-nums text-muted-foreground max-lg:hidden">{formatTime(sceneLength(s), false)}</span>
                </span>
              </button>
              <span className="absolute left-3 top-3 max-lg:hidden">{isLaid(s) ? isBehind(s) ? <Tag color="#ff9f1c">Script changed</Tag> : null : <Tag color="#64748b">{s.beats.length ? "Not laid out" : "Empty"}</Tag>}</span>
              <span className="absolute right-2.5 top-2.5 max-lg:hidden">
                <Popover fixed label={`Change ${s.name}`} button={<DotsThree weight="bold" className="size-4" />} className="w-48">
                  {(close) => (
                    <>
                      {([["Duplicate", Copy, () => copy(s)], [s.savedAs ? "Update in library" : "Save to library", Books, () => keep(s)], ["Move up", ArrowUp, () => move(s, -1)], ["Move down", ArrowDown, () => move(s, 1)], ["Delete", Trash, () => void remove(s)]] as const).map(([label, I, run]) => (
                        <button key={label} onClick={() => (close(), run())} className={cn("flex h-9 w-full items-center gap-2 rounded-xl px-2 text-[13px] font-bold hover:bg-black/5", label === "Delete" && "text-red-600")}>
                          <I weight="bold" className="size-4" /> {label}
                        </button>
                      ))}
                    </>
                  )}
                </Popover>
              </span>
            </li>
          );
        })}
        <li className="shrink-0">
          <button onClick={add} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-[20px] bg-brand-100 px-4 text-[13px] font-extrabold text-brand-900 hover:bg-brand-200 max-lg:h-10 max-lg:rounded-full">
            <Plus weight="bold" className="size-4" /> Add scene
          </button>
        </li>
        <li className="shrink-0">
          <button onClick={() => setPicking(true)} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-[20px] px-4 text-[13px] font-extrabold text-foreground/75 hover:bg-black/5 max-lg:rounded-full max-lg:bg-white">
            <Books weight="fill" className="size-4" /> From library
          </button>
        </li>
      </ol>
      <SavedPicker
        open={picking}
        kinds={["scene"]}
        action="Add to the film"
        onClose={() => setPicking(false)}
        onDone={(items) => {
          let last: string | null = null;
          useProjects.getState().update(project.id, (p) => {
            for (const i of items) if (i.kind === "scene") last = addScene(p, i, last ?? open.id) ?? last;
          });
          if (last) openScene(last);
        }}
      />
    </aside>
  );
}
const Tag = ({ color, children }: { color: string; children: React.ReactNode }) => (
  <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold text-white" style={{ background: `color-mix(in srgb, ${color} 72%, #16210c)` }}>
    {children}
  </span>
);
