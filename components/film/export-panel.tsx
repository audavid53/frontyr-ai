"use client";
// Export: the shots of a scene go to a video model a stretch at a time, with the animatic as their guide. Any stretch can be
// tried on several models; the take that is picked plays in the film, and the animatic plays where there is none.
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { Check, CircleNotch, Copy, DownloadSimple, FilmSlate, FilmStrip, MagicWand, X } from "@phosphor-icons/react";
import { useEditorApi, usePlayer, useView } from "@/components/beats/state";
import { isH264 } from "@/components/studio/render/recorder";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useAiChoice } from "@/lib/ai-choice";
import { api, uploadFile } from "@/lib/api";
import { docEnd } from "@/lib/beats/types";
import { boardsOf } from "@/lib/film/board";
import { isLaid } from "@/lib/film/film";
import { isRunning, picturesFor, stretches, stretchKey, stretchPrompt, takeFor, takesOf, type Stretch } from "@/lib/film/render";
import type { FilmScene, Take } from "@/lib/film/types";
import { layOut } from "@/lib/film/layout";
import { useProjects } from "@/lib/store";
import { ASPECTS, type Project, type VideoJob } from "@/lib/types";
import { useCredits } from "@/lib/use-credits";
import { useMe } from "@/lib/use-me";
import { cn, formatTime, uid } from "@/lib/utils";
import { clipSeconds, perSecond, promptLimit, VIDEO_OPTIONS, videoOption, type VideoOptionId, type VideoOptionInfo } from "@/lib/video-options";
import { film } from "./record";

/** Filming outlives the panel: it opens one scene after another. */
const useFilming = create<{ busy: string; p: number; stop: boolean }>(() => ({ busy: "", p: 0, stop: false }));
const job = async (busy: string, work: (o: { stopped: () => boolean; progress: (p: number) => void }) => Promise<void>) => {
  if (useFilming.getState().busy) return;
  useFilming.setState({ busy, p: 0, stop: false });
  try {
    await work({ stopped: () => useFilming.getState().stop, progress: (p) => useFilming.setState({ p }) });
  } catch (e) {
    toast(e instanceof Error ? e.message : "That did not work.", "error");
  } finally {
    useFilming.setState({ busy: "", p: 0 });
  }
};
const ratio = (p: Project) => {
  const a = ASPECTS.find((x) => x.id === p.aspect) ?? ASPECTS[1];
  return a.w / a.h;
};
/** Video models take three shapes, so a 4:3 or 4:5 film goes out in the nearest one. */
const clipShape = (r: number) => (r > 1.15 ? "16:9" : r < 0.87 ? "9:16" : "1:1");
const ext = (mime: string) => (mime.includes("mp4") ? "mp4" : "webm");
const save = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};
const fileOf = async (url: string, name: string) => {
  const [head, body] = url.split(",");
  return new File([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], name, { type: head.match(/data:([^;]+)/)?.[1] ?? "image/jpeg" });
};
const uploaded = (u?: string) => !!u && u.startsWith("/media/");
const latest = (id: string) => useProjects.getState().projects[id];
const costOf = (id: VideoOptionId, x: Stretch) => Math.ceil(perSecond(id) * clipSeconds(x.to - x.from));

async function render(p: Project, sceneId: string, x: Stretch, model: VideoOptionId, on: { stopped: () => boolean; progress: (p: number) => void }): Promise<boolean> {
  const scene = latest(p.id).film!.scenes.find((s) => s.id === sceneId)!;
  const info: VideoOptionInfo = VIDEO_OPTIONS[model];
  const shot = await film([scene], { aspect: ratio(p), width: 720, sound: false, from: x.from, to: x.to, takes: false, ...on });
  if (!shot) return false;
  if (info.video && info.provider === "minimax" && !(await isH264(shot.blob))) throw new Error("This browser cannot film the animatic in the format MiniMax takes (H.264). Nothing was sent and no credits were used. Use Chrome or Safari, or another model.");
  const [video, frame] = await Promise.all([info.video ? uploadFile(new File([shot.blob], `animatic.${ext(shot.mime)}`, { type: shot.mime }), "video") : null, uploadFile(await fileOf(shot.firstFrame, "frame.jpg"), "image")]);
  if (info.video ? !uploaded(video?.url) : !uploaded(frame.url)) throw new Error("The animatic could not be uploaded, so nothing was sent and no credits were used. Check that storage is set up.");
  const now = latest(p.id);
  const pictures = picturesFor(now, scene.anim, x, boardsOf(scene, scene.anim)).filter((r) => uploaded(r.url)).slice(0, info.video ? info.images : Math.max(0, info.images - 1));
  const take: Take = { id: uid("tk"), shot: x.id, from: x.from, to: x.to, model, key: stretchKey(scene.anim, x), at: Date.now() };
  const r = await api<{ job: VideoJob }>("/api/video/generate", {
    projectId: p.id,
    segmentId: `${sceneId}-${x.id}`.replace(/[^\w-]/g, "_").slice(0, 80),
    option: model,
    seconds: clipSeconds(x.to - x.from),
    aspect: clipShape(ratio(p)),
    prompt: stretchPrompt(now, scene.anim, x, { pictures: [...(info.video ? [] : ["the opening frame of the animatic"]), ...pictures.map((q) => q.label)], video: !!info.video, frame: !info.video, limit: promptLimit(info.family) - 24 * info.images - 100 }),
    mode: "reference",
    previzUrl: video?.url,
    referenceImageUrls: [...(info.video ? [] : [frame.url]), ...pictures.map((q) => q.url)],
    requestKey: take.id.replace(/[^\w-]/g, "_"),
  });
  useProjects.getState().updateScene(p.id, sceneId, (s) => void (s.takes = [...(s.takes ?? []), { ...take, job: r.job }]), { track: false });
  if (r.job.status === "failed") throw new Error(`${info.label} refused the shot. Credits refunded. ${r.job.error ?? ""}`);
  return true;
}

/** Renders finish on their own time: every running one in the film is looked after, whatever is open. */
export function TakeWatcher({ project }: { project: Project }) {
  const running = (project.film?.scenes ?? []).flatMap((s) => (s.takes ?? []).filter(isRunning).map((t) => ({ scene: s.id, take: t.id, job: t.job!.id })));
  const key = running.map((r) => r.job).join();
  const list = useRef(running);
  useEffect(() => void (list.current = running));
  useEffect(() => {
    if (!key) return;
    const id = setInterval(async () => {
      for (const r of list.current) {
        try {
          const { job: j } = await api<{ job: { status: VideoJob["status"]; videoUrl: string | null; error?: string; refunded?: boolean } }>(`/api/video/jobs/${r.job}`);
          if (j.status === "queued" || (j.status === "running" && !j.videoUrl)) continue;
          useProjects.getState().updateScene(project.id, r.scene, (s) => {
            const t = s.takes?.find((x) => x.id === r.take);
            if (!t?.job) return;
            t.job = { ...t.job, status: j.status, error: j.error, refunded: j.refunded };
            if (j.videoUrl) t.videoUrl = j.videoUrl;
          }, { track: false });
          if (j.videoUrl) toast("A rendered shot is ready. It plays in the film now.", "success");
          else if (j.status === "failed" || j.status === "cancelled") toast(`A render ${j.status}. Credits refunded. ${j.error ?? ""}`, "error");
        } catch {
          /* asked again in a moment */
        }
      }
    }, 6000);
    return () => clearInterval(id);
  }, [key, project.id]);
  return null;
}

/** While filming nothing else can be touched: it plays on the stage, in real time. */
export function FilmingBar() {
  const { busy, p } = useFilming();
  if (!busy) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-transparent p-4">
      <div role="status" className="flex w-full max-w-md items-center gap-3 rounded-[24px] bg-white p-3 pl-4 shadow-dock ring-1 ring-black/5">
        <CircleNotch weight="bold" className="size-5 shrink-0 animate-spin text-[#8b6cf6]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold">{busy}</span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-[#8b6cf6]" style={{ width: `${Math.round(p * 100)}%` }} /></span>
        </span>
        <Button size="sm" onClick={() => useFilming.setState({ stop: true })}>Stop</Button>
      </div>
    </div>
  );
}

/** Finished takes, laid over the stage and kept in time with it. */
export function Takes() {
  const { scene, doc } = useEditorApi();
  const filming = useView((s) => s.filming);
  const box = useRef<HTMLDivElement>(null);
  const list = filming === "stage" ? [] : stretches(doc).flatMap((x) => { const t = takeFor(scene, x.id); return t ? [{ x, t }] : []; });
  const key = list.map(({ x, t }) => `${t.id}${x.from}${x.to}`).join();
  useEffect(() => {
    const sync = () => {
      const { t, playing } = usePlayer.getState();
      for (const v of box.current?.querySelectorAll("video") ?? []) {
        const [from, to] = [Number(v.dataset.from), Number(v.dataset.to)];
        const on = t >= from && t < to && v.readyState >= 2;
        v.dataset.on = String(on);
        v.style.visibility = on ? "visible" : "hidden";
        if (t < from || t >= to) {
          if (!v.paused) v.pause();
          if (v.currentTime > 0.05 && t < from) v.currentTime = 0;
          continue;
        }
        // A clip that is a little longer or shorter than its shots is played to fit them.
        const rate = to - from < 4 || !v.duration ? 1 : Math.min(1.35, Math.max(0.75, v.duration / (to - from)));
        const want = Math.min((t - from) * rate, Math.max(0, (v.duration || 1e3) - 0.04));
        v.playbackRate = rate;
        if (Math.abs(v.currentTime - want) > (playing ? 0.25 : 0.03)) v.currentTime = want;
        if (playing && v.paused) void v.play().catch(() => {});
        if (!playing && !v.paused) v.pause();
      }
    };
    sync();
    const id = setInterval(sync, 400);
    const stop = usePlayer.subscribe(sync);
    return () => (clearInterval(id), stop());
  }, [key]);
  return (
    <div ref={box} className="pointer-events-none absolute inset-0">
      {list.map(({ x, t }) => (
        <video key={t.id} data-take data-from={x.from} data-to={x.to} src={t.videoUrl} muted playsInline preload="auto" crossOrigin="anonymous" className="absolute inset-0 size-full bg-black object-cover" style={{ visibility: "hidden" }} />
      ))}
    </div>
  );
}

export function ExportPanel() {
  const { project, scene, doc } = useEditorApi();
  const update = useProjects((s) => s.update);
  const credits = useCredits();
  const me = useMe();
  const offered = Object.keys(VIDEO_OPTIONS).filter((id) => credits.videoOptions.includes(id)) as VideoOptionId[];
  const preferred = useAiChoice((s) => s.video);
  const stored = videoOption(project.render.genModel ?? preferred);
  const model = offered.length && !offered.includes(stored) ? offered[0] : stored;
  const list = stretches(doc);
  const film_ = project.film!;
  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "film";
  const can = offered.length > 0 && !me?.user?.guest;
  const left = list.filter((x) => !takeFor(scene, x.id) && !takesOf(scene, x.id).some(isRunning));

  const send = (xs: Stretch[]) => job(xs.length > 1 ? "Filming the shots for the model" : "Filming this shot for the model", async (on) => {
    for (const [i, x] of xs.entries()) {
      useFilming.setState({ busy: xs.length > 1 ? `Sending part ${i + 1} of ${xs.length}` : "Sending the shot" });
      if (!(await render(project, scene.id, x, model, on))) return;
    }
    toast(`${xs.length === 1 ? "It is" : `${xs.length} parts are`} rendering with ${VIDEO_OPTIONS[model].label}. You can go on working.`, "success");
  });
  const saveFilm = (scenes: FilmScene[], name: string) => job(scenes.length > 1 ? "Filming the whole film" : `Filming ${scene.name}`, async (on) => {
    // Scenes nobody opened yet are laid out first.
    for (const s of scenes) if (!isLaid(s) && s.beats.length) useProjects.getState().updateScene(project.id, s.id, (x) => void layOut(latest(project.id), x), { track: false });
    const now = latest(project.id).film!.scenes.filter((s) => scenes.some((x) => x.id === s.id));
    const r = await film(now, { aspect: ratio(project), width: ratio(project) >= 1 ? 1280 : 720, sound: true, takes: true, ...on });
    if (!r) return;
    save(r.blob, `${name}.${ext(r.mime)}`);
    toast("The video is saved.", "success");
  });
  const words = () => list.map((x) => stretchPrompt(project, doc, x, { pictures: picturesFor(project, doc, x, boardsOf(scene, doc)).map((q) => q.label), video: true, frame: false, limit: 12_000 })).join("\n\n\n");

  return (
    <div className="space-y-6 p-4 pb-10">
      <section>
        <h2 className="text-lg font-extrabold">Save a video</h2>
        <p className="mb-3 mt-0.5 text-[13px] leading-snug text-muted-foreground">Plays with its sound and films it, so it takes as long as it lasts. Rendered shots are used where you have them, the animatic everywhere else.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className="flex-1" onClick={() => void saveFilm([scene], `${slug}-${scene.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`)} disabled={!docEnd(doc)}>
            <DownloadSimple weight="bold" /> This scene · {formatTime(docEnd(doc), false)}
          </Button>
          {film_.scenes.length > 1 ? (
            <Button className="flex-1" onClick={() => void saveFilm(film_.scenes, slug)}>
              <FilmStrip weight="fill" /> The whole film
            </Button>
          ) : null}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-extrabold">Render with AI</h2>
        <p className="mb-3 mt-0.5 text-[13px] leading-snug text-muted-foreground">The model follows the cuts, camera and moves of the animatic and draws your characters and place from their pictures. Try a shot on more than one model and keep the take you like.</p>
        {offered.length ? (
          <div role="radiogroup" aria-label="Video model" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {offered.map((id) => {
              const o: VideoOptionInfo = VIDEO_OPTIONS[id];
              const on = id === model;
              return (
                <button key={id} role="radio" aria-checked={on} title={o.note} onClick={() => update(project.id, (d) => void (d.render.genModel = id), { track: false })} className={cn("w-40 shrink-0 rounded-[20px] border-[2.5px] bg-muted p-3 text-left", on ? "" : "border-transparent")} style={on ? { borderColor: o.color, background: `color-mix(in srgb, ${o.color} 12%, white)` } : undefined}>
                  <span className="mb-2 block size-4 rounded-full" style={{ background: o.color }} />
                  <span className="block text-[13px] font-extrabold leading-tight">{o.label}</span>
                  <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{o.resolution}, {perSecond(id)} credits a second</span>
                </button>
              );
            })}
          </div>
        ) : <p className="rounded-[18px] bg-muted p-3 text-[13px] leading-snug">No video model is set up on this server. Add a MiniMax, WaveSpeed or Replicate key to render here, or copy the prompts below and use them elsewhere.</p>}
        {offered.length && me?.user?.guest ? <p className="mt-2 rounded-[18px] bg-muted p-3 text-[13px]">Sign in with Google to render video.</p> : null}
        {can && left.length > 1 ? (
          <Button variant="primary" className="mt-3 w-full" onClick={() => void send(left)}>
            <MagicWand weight="fill" /> Render {left.length === list.length ? "the whole scene" : `the other ${left.length} parts`} · {left.reduce((n, x) => n + costOf(model, x), 0)} credits
          </Button>
        ) : null}
        <ol className="mt-3 space-y-2.5">
          {list.map((x, i) => <StretchCard key={x.id} n={i + 1} x={x} cost={costOf(model, x)} can={can} onRender={() => void send([x])} />)}
        </ol>
        {list.length ? null : <p className="text-sm text-muted-foreground">This scene has no shots yet.</p>}
        {list.length ? (
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => navigator.clipboard.writeText(words()).then(() => toast("Prompts copied.", "success"), () => toast("The browser did not allow copying.", "error"))}>
            <Copy weight="bold" /> Copy the prompts of this scene
          </Button>
        ) : null}
      </section>
    </div>
  );
}

function StretchCard({ n, x, cost, can, onRender }: { n: number; x: Stretch; cost: number; can: boolean; onRender: () => void }) {
  const { project, scene, doc } = useEditorApi();
  const takes = takesOf(scene, x.id);
  const current = takeFor(scene, x.id);
  const key = stretchKey(doc, x);
  const pick = (id: string) => useProjects.getState().updateScene(project.id, scene.id, (s) => void (s.picked = { ...s.picked, [x.id]: id }));
  const pill = "flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold";
  return (
    <li className="rounded-[22px] border border-border p-3">
      <div className="flex items-center gap-2">
        <button onClick={() => usePlayer.getState().seek(x.from)} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[13px] font-extrabold">Part {n}: {x.shots.length === 1 ? x.shots[0].name : `${x.shots.length} shots`}</span>
          <span className="text-xs font-semibold tabular-nums text-muted-foreground">{formatTime(x.from, false)} to {formatTime(x.to, false)}, {(x.to - x.from).toFixed(1)} s</span>
        </button>
        <Button size="sm" className="h-9 rounded-full" disabled={!can} onClick={onRender}><MagicWand weight="fill" /> {takes.length ? "Another take" : "Render"} · {cost}</Button>
      </div>
      {takes.length ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button aria-pressed={!current} onClick={() => pick("none")} className={cn(pill, current ? "bg-muted" : "bg-[#16210c] text-white")}><FilmSlate weight="fill" className="size-4" /> Animatic</button>
          {takes.map((t) => {
            const o = VIDEO_OPTIONS[t.model as VideoOptionId] as VideoOptionInfo | undefined;
            const on = t.id === current?.id;
            const failed = !t.videoUrl && !isRunning(t);
            return (
              <button key={t.id} aria-pressed={on} disabled={!t.videoUrl} title={failed ? t.job?.error : t.key !== key ? "Made before the last change to these shots" : undefined} onClick={() => (pick(t.id), usePlayer.getState().seek(x.from))} className={cn(pill, on ? "text-white" : "bg-muted", failed && "opacity-50")} style={on ? { background: `color-mix(in srgb, ${o?.color ?? "#8b6cf6"} 65%, #16210c)` } : undefined}>
                {isRunning(t) ? <CircleNotch weight="bold" className="size-3.5 animate-spin" /> : failed ? <X weight="bold" className="size-3.5" /> : on ? <Check weight="bold" className="size-3.5" /> : <span className="size-3 rounded-full" style={{ background: o?.color }} />}
                {o?.label ?? "Take"}{t.videoUrl && t.key !== key ? ", older cut" : ""}
              </button>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}
