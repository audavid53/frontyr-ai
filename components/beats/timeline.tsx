"use client";
// The endless timeline. A row per element; beats that overlap on one element stack inside its row. The three
// parts of a beat (wind-up, action, settle) are visible on it and can be dragged. In Layout the rows show, shot by
// shot, who has been placed where.
import { useEffect, useMemo, useRef, useState } from "react";
import { LinkSimple, MagnifyingGlassMinus, MagnifyingGlassPlus, Pause, Play, Plus, Repeat, SkipBack, SpeakerHigh, SpeakerSlash, type Icon } from "@phosphor-icons/react";
import { deep, Face, FILTER_LOOK, Round, SOUND_LOOK, wash } from "@/components/film/look";
import { load as loadSound } from "@/components/film/sound-track";
import { toast } from "@/components/ui/toast";
import { uploadFile } from "@/lib/api";
import { placeSound } from "@/lib/film/sounds";
import { mainPicture } from "@/lib/world";
import { phases, poseTimes } from "@/lib/beats/engine";
import { rephase } from "@/lib/beats/pose-tools";
import { makeShot } from "@/lib/beats/make";
import { compose } from "@/lib/beats/compose";
import { clipStart, docEnd, type AnimElement, type AudioClip, type Beat } from "@/lib/beats/types";
import { cn, clamp, formatTime, uid } from "@/lib/utils";
import { Popover } from "./fields";
import { addByHand } from "./rig-stage";
import { FILTERS, letGo, mayEdit, useEditorApi, usePlayer, useView } from "./state";

const HEAD = 136;
const LANE = 36;
const FPS = 24;
const snapFrame = (t: number) => Math.round(t * FPS) / FPS;

export function Transport() {
  const { doc } = useEditorApi();
  const playing = usePlayer((s) => s.playing);
  const loop = usePlayer((s) => s.loop);
  const muted = usePlayer((s) => s.muted);
  const zoom = useView((s) => s.zoom);
  const filter = useView((s) => s.filter);
  const mode = useView((s) => s.mode);
  const set = useView((s) => s.set);
  const clock = useRef<HTMLSpanElement>(null);
  const end = docEnd(doc);
  useEffect(() => {
    const show = (t: number) => clock.current && (clock.current.textContent = formatTime(t));
    show(usePlayer.getState().t);
    return usePlayer.subscribe((s) => show(s.t));
  }, []);
  const icon = "grid size-9 shrink-0 place-items-center rounded-full bg-muted text-foreground/80 hover:bg-brand-100 active:scale-95";
  return (
    <div className="shrink-0">
      <div className="flex h-[52px] items-center gap-1.5 px-3">
        <button className={icon} aria-label="Back to the start" onClick={() => usePlayer.getState().seek(0)}>
          <SkipBack weight="fill" className="size-4" />
        </button>
        <button className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-gradient text-white shadow-md active:scale-95" aria-label={playing ? "Pause" : "Play"} onClick={() => usePlayer.getState().play(!playing)}>
          {playing ? <Pause weight="fill" className="size-5" /> : <Play weight="fill" className="size-5" />}
        </button>
        <span className="ml-1 whitespace-nowrap text-[13px] font-extrabold tabular-nums">
          <span ref={clock} className="inline-block min-w-[52px]" />
          <span className="font-semibold text-muted-foreground max-sm:hidden">/ {formatTime(end)}</span>
        </span>
        <div className="no-scrollbar mx-1 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto max-lg:hidden lg:justify-center" role="group" aria-label="Show on the timeline">
          <Filters />
        </div>
        <span className="flex-1 lg:hidden" />
        {filter === "camera" || mode === "layout" ? (
          <button aria-pressed={mode === "layout"} onClick={() => set({ mode: mode === "layout" ? "action" : "layout" })} className={cn("h-9 shrink-0 rounded-full px-3 text-xs font-bold", mode === "layout" ? "bg-amber text-[#3d2600]" : "bg-muted hover:bg-brand-100")}>
            Plan from above
          </button>
        ) : null}
        <AddMenu />
        <button className={cn(icon, "max-sm:hidden", loop && "bg-brand-100 text-brand-800")} aria-label="Loop" aria-pressed={loop} onClick={() => usePlayer.setState({ loop: !loop })}>
          <Repeat weight="bold" className="size-4" />
        </button>
        <button className={cn(icon, muted && "bg-pink-100 text-pink-700")} aria-label={muted ? "Sound is off" : "Sound is on"} aria-pressed={muted} onClick={() => usePlayer.setState({ muted: !muted })}>
          {muted ? <SpeakerSlash weight="fill" className="size-4" /> : <SpeakerHigh weight="fill" className="size-4" />}
        </button>
        <button className={cn(icon, "max-sm:hidden")} aria-label="Zoom out" onClick={() => set({ zoom: clamp(zoom / 1.4, 2, 800) })}>
          <MagnifyingGlassMinus weight="bold" className="size-4" />
        </button>
        <button className={cn(icon, "max-sm:hidden")} aria-label="Zoom in" onClick={() => set({ zoom: clamp(zoom * 1.4, 2, 800) })}>
          <MagnifyingGlassPlus weight="bold" className="size-4" />
        </button>
      </div>
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 pb-2 lg:hidden" role="group" aria-label="Show on the timeline">
        <Filters />
      </div>
    </div>
  );
}

function Filters() {
  const filter = useView((s) => s.filter);
  return FILTERS.map((f) => {
    const l = FILTER_LOOK[f];
    const on = filter === f;
    return (
      <button key={f} aria-pressed={on} onClick={() => useView.getState().set({ filter: f })} className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-1 pr-3 text-xs font-bold transition active:scale-95", on ? "text-white shadow-sm" : "bg-muted text-foreground/75 hover:bg-black/[0.07]")} style={on ? { background: `color-mix(in srgb, ${l.color} 82%, #16210c)` } : undefined}>
        <Round icon={l.icon} color={on ? "rgba(255,255,255,.28)" : l.color} />
        {l.label}
      </button>
    );
  });
}

/** Bring something in, at the playhead. */
function AddMenu() {
  const { doc, project, compiled, aspect, edit } = useEditorApi();
  const set = useView((s) => s.set);
  const music = useRef<HTMLInputElement>(null);
  const at = () => Math.round(usePlayer.getState().t * FPS) / FPS;
  const sound = (over: Partial<AudioClip>) => {
    const clip: AudioClip = { id: uid("au"), kind: "effect", text: "Whoosh", at: at(), dur: 1, volume: 0.8, ...over };
    edit((d) => void (d.audio = [...(d.audio ?? []), clip]));
    set({ sel: { kind: "audio", id: clip.id }, filter: "sound", panel: null });
  };
  const shot = () => {
    const last = Math.max(0, ...doc.shots.map((s) => s.start + s.dur));
    const on = doc.elements.filter((e) => e.kind === "character").map((e) => e.id).slice(0, 2);
    const s = makeShot(doc, last, Math.max(2.5, docEnd(doc) - last), on, { rule: on.length > 1 ? "two-shot" : "thirds" });
    s.camera = compose(compiled, s, aspect);
    edit((d) => void d.shots.push(s));
    set({ sel: { kind: "shot", id: s.id }, panel: null });
    usePlayer.getState().seek(last);
  };
  const upload = async (file: File) => {
    try {
      const { url } = await uploadFile(file, "audio");
      const secs = (await loadSound(url))?.duration ?? docEnd(doc);
      sound({ kind: "music", text: file.name.replace(/\.[^.]+$/, ""), url, dur: Math.max(1, Math.min(secs, Math.max(4, docEnd(doc)) - at())), volume: 0.5 });
    } catch (e) {
      toast(e instanceof Error ? e.message : "The file could not be added.", "error");
    }
  };
  const items: { label: string; look: { icon: Icon; color: string }; run: () => void }[] = [
    { label: "Character or thing", look: FILTER_LOOK.character, run: () => set({ panel: "add", sel: null }) },
    { label: "Shot", look: FILTER_LOOK.camera, run: shot },
    { label: "Sound effect", look: SOUND_LOOK.effect, run: () => sound({}) },
    { label: "Background sound", look: SOUND_LOOK.ambience, run: () => sound({ kind: "ambience", at: 0, dur: Math.max(4, docEnd(doc)), auto: true, volume: 0.35, ...placeSound(project.environments.find((e) => e.id === doc.envId)?.name ?? "") }) },
    { label: "Music file", look: SOUND_LOOK.music, run: () => music.current?.click() },
    { label: "Place", look: FILTER_LOOK.place, run: () => set({ sel: { kind: "place", id: "place" }, panel: null, tune: true }) },
  ];
  return (
    <>
      <Popover up label="Add to this scene" button={<><Plus weight="bold" className="size-4" /> Add</>} className="w-60">
        {(close) => items.map((i) => (
          <button key={i.label} onClick={() => (close(), i.run())} className="flex h-11 w-full items-center gap-2.5 rounded-xl px-2 text-left text-[13px] font-bold hover:bg-black/5">
            <Round icon={i.look.icon} color={i.look.color} />
            {i.label}
          </button>
        ))}
      </Popover>
      <input ref={music} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
    </>
  );
}

/** Beats of one row packed into lanes, so two at once are both visible. */
function pack(beats: Pick<Beat, "id" | "start" | "dur">[]): { lanes: Map<string, number>; count: number } {
  const ends: number[] = [];
  const lanes = new Map<string, number>();
  for (const b of [...beats].sort((x, y) => x.start - y.start || y.dur - x.dur)) {
    let i = ends.findIndex((e) => e <= b.start + 0.005);
    if (i < 0) i = ends.length;
    ends[i] = b.start + b.dur;
    lanes.set(b.id, i);
  }
  return { lanes, count: Math.max(1, ends.length) };
}

const TICKS = [1 / 24, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 300, 600];

export function Timeline() {
  const api = useEditorApi();
  const { doc, project, live, commit, compiled } = api;
  const { zoom, sel, set, mode, pose, filter, editing } = useView();
  // Where a press began: a press on nothing lets go of what is selected, and the end of a drag never does.
  const empty = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState({ left: 0, width: 1000 });
  const end = docEnd(doc);
  // There is always more room than what can be seen.
  const width = Math.max((end + 20) * zoom, win.left + win.width * 2);
  const from = win.left / zoom - 1;
  const to = (win.left + win.width) / zoom + 1;

  useEffect(() => {
    const n = scroller.current;
    if (!n) return;
    const read = () => setWin({ left: n.scrollLeft, width: n.clientWidth });
    read();
    n.addEventListener("scroll", read, { passive: true });
    const o = new ResizeObserver(read);
    o.observe(n);
    // ⌘/Ctrl + wheel zooms around the pointer.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z = useView.getState().zoom;
      const next = clamp(z * Math.exp(-e.deltaY * 0.004), 2, 800);
      const x = e.clientX - n.getBoundingClientRect().left - HEAD;
      const t = (n.scrollLeft + x) / z;
      useView.getState().set({ zoom: next });
      requestAnimationFrame(() => (n.scrollLeft = t * next - x));
    };
    n.addEventListener("wheel", wheel, { passive: false });
    return () => {
      n.removeEventListener("scroll", read);
      n.removeEventListener("wheel", wheel);
      o.disconnect();
    };
  }, []);

  // The playhead moves without rendering React, and the view follows it while playing.
  useEffect(() => {
    const place = (s: { t: number; playing: boolean }) => {
      const n = scroller.current;
      if (head.current) {
        head.current.style.transform = `translateX(${s.t * zoom}px)`;
        // Scrolled past the left edge it would lie over the names of the rows.
        head.current.style.visibility = n && s.t * zoom < n.scrollLeft - 1 ? "hidden" : "visible";
      }
      if (!s.playing || !n) return;
      const x = s.t * zoom - n.scrollLeft;
      if (x > n.clientWidth - HEAD - 40 || x < 0) n.scrollLeft = Math.max(0, s.t * zoom - 60);
    };
    place(usePlayer.getState());
    return usePlayer.subscribe(place);
  }, [zoom, win.left]);

  const timeAt = (clientX: number) => {
    const n = scroller.current!;
    return Math.max(0, (clientX - n.getBoundingClientRect().left - HEAD + n.scrollLeft) / zoom);
  };
  const track = (e: React.PointerEvent, move: (t: number) => void, done?: (moved: boolean) => void) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      move(timeAt(ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      done?.(moved);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  /** A drag that changes something. While looking, a press still selects, and nothing moves. */
  const alter: typeof track = (e, move, done) => (editing ? track(e, move, done) : track(e, () => void mayEdit(), () => done?.(false)));
  const scrub = (e: React.PointerEvent) => {
    usePlayer.getState().play(false);
    set({ tab: null });
    usePlayer.getState().seek(snapFrame(timeAt(e.clientX)));
    track(e, (t) => usePlayer.getState().seek(snapFrame(t)));
  };

  /** Edges of other beats, shots and the playhead pull a dragged edge to them. */
  const edges = useMemo(() => {
    const list: { t: number; id: string }[] = [{ t: 0, id: "" }];
    for (const b of doc.beats) list.push({ t: b.start, id: b.id }, { t: b.start + b.dur, id: b.id }, { t: b.start + phases(b).antic + phases(b).action, id: b.id });
    for (const s of doc.shots) list.push({ t: s.start, id: s.id }, { t: s.start + s.dur, id: s.id });
    return list;
  }, [doc]);
  const snap = (t: number, id: string) => {
    const near = [...edges.filter((e) => e.id !== id).map((e) => e.t), usePlayer.getState().t].reduce((a, e) => (Math.abs(e - t) < Math.abs(a - t) ? e : a), Infinity);
    return Math.abs(near - t) * zoom < 7 ? near : snapFrame(t);
  };

  const dragBeat = (b: Beat, part: "move" | "start" | "end" | "antic" | "settle") => (e: React.PointerEvent) => {
    const grab = timeAt(e.clientX) - b.start;
    const p = phases(b);
    set({ sel: { kind: "beat", id: b.id }, ball: null });
    alter(
      e,
      (t) =>
        live((d) => {
          const x = d.beats.find((y) => y.id === b.id);
          if (!x) return;
          if (part === "move") x.start = Math.max(0, snap(t - grab, b.id));
          else if (part === "antic") Object.assign(x, structuredClone(b)), rephase(x, clamp(snapFrame(t - b.start), 0, b.dur - p.settle - 0.05), p.settle);
          else if (part === "settle") Object.assign(x, structuredClone(b)), rephase(x, p.antic, clamp(snapFrame(b.start + b.dur - t), 0, b.dur - p.antic - 0.05));
          else {
            // Stretching keeps the shape of the beat: its phases stretch with it.
            const s = part === "start" ? Math.min(snap(t, b.id), b.start + b.dur - 0.1) : b.start;
            const dur = part === "start" ? b.start + b.dur - s : Math.max(0.1, snap(t, b.id) - b.start);
            const k = dur / b.dur;
            Object.assign(x, { start: Math.max(0, s), dur });
            x.antic.secs = p.antic * k;
            x.settle.secs = p.settle * k;
            x.poses?.forEach((q, i) => (q.hold = b.poses![i].hold * k));
          }
        }),
      (moved) => {
        if (moved) return commit();
        const now = usePlayer.getState().t;
        if (now < b.start || now > b.start + b.dur) usePlayer.getState().seek(b.start);
      },
    );
  };
  /** A key pose slides between its neighbours; the drawing stays the same. */
  const dragPose = (b: Beat, i: number) => (e: React.PointerEvent) => {
    const k = b.poses![i];
    usePlayer.getState().play(false);
    usePlayer.getState().seek(b.start + poseTimes(b)[i].t);
    set({ pose: k.id });
    const [low, high] = [(b.poses![i - 1]?.t ?? 0) + 0.04 / b.dur, (b.poses![i + 1]?.t ?? 1 + 0.04 / b.dur) - 0.04 / b.dur];
    alter(
      e,
      (t) => {
        const u = clamp((snapFrame(t) - b.start) / b.dur, low, Math.max(low, high));
        live((d) => {
          const x = d.beats.find((y) => y.id === b.id)?.poses?.[i];
          if (x) x.t = u;
        });
        usePlayer.getState().seek(b.start + u * b.dur);
      },
      (moved) => moved && commit(),
    );
  };
  const dragShot = (id: string, part: "move" | "end") => (e: React.PointerEvent) => {
    const s = doc.shots.find((x) => x.id === id)!;
    const grab = timeAt(e.clientX) - s.start;
    set({ sel: { kind: "shot", id }, ball: null });
    alter(
      e,
      (t) =>
        live((d) => {
          const x = d.shots.find((y) => y.id === id);
          if (!x) return;
          if (part === "move") x.start = Math.max(0, snap(t - grab, id));
          else x.dur = Math.max(0.2, snap(t, id) - s.start);
        }),
      (moved) => {
        if (moved) return commit();
        if (usePlayer.getState().t < s.start || usePlayer.getState().t >= s.start + s.dur) usePlayer.getState().seek(s.start);
      },
    );
  };
  /** A sound by itself. One that belongs to an action is moved against that action, and still goes where it goes. */
  const dragSound = (a: AudioClip, part: "move" | "end") => (e: React.PointerEvent) => {
    const t0 = clipStart(doc, a);
    const grab = timeAt(e.clientX) - t0;
    set({ sel: { kind: "audio", id: a.id }, ball: null });
    alter(
      e,
      (t) =>
        live((d) => {
          const x = d.audio?.find((y) => y.id === a.id);
          if (!x) return;
          if (part === "end") x.dur = Math.max(0.1, snap(t, a.tie ?? "") - t0);
          else x.at = Math.max(0, snap(t - grab, "")) - (t0 - a.at);
          if (a.kind === "ambience") x.auto = undefined;
        }),
      (moved) => moved && commit(),
    );
  };

  const step = TICKS.find((s) => s * zoom >= 56) ?? 1200;
  const ticks = [];
  for (let i = Math.max(0, Math.floor(from / step)); i * step <= to; i++) ticks.push(i * step);
  const shows = (f: string) => filter === "all" || filter === f;
  const rows = doc.elements.filter((e) => (e.kind === "character" ? shows("character") : shows("thing") && !e.scenery && (e.shape !== "tree" || doc.beats.some((b) => b.el === e.id))));
  const env = project.environments.find((e) => e.id === doc.envId);
  const person = (el: AnimElement) => project.characters.find((c) => c.id === el.refId);
  const hue = (el: AnimElement) => person(el)?.color ?? (el.kind === "character" ? el.accent || el.color : el.color);
  const sounds = shows("sound")
    ? (["voice", "effect", "ambience", "music"] as const).map((kind) => ({ kind, clips: (doc.audio ?? []).filter((a) => a.kind === kind).map((a) => ({ ...a, start: clipStart(doc, a), clip: a })) })).filter((r) => r.clips.length)
    : [];

  const headCell = "sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-border/70 px-2.5 text-left text-[12.5px] font-bold";
  const clip = "absolute touch-none overflow-hidden rounded-[13px] border-l-[5px] outline-none";
  return (
    <div ref={scroller} className="relative min-h-0 flex-1 select-none overflow-auto rounded-t-[22px] bg-[#fbfdf8] ring-1 ring-border" data-timeline
      onPointerDownCapture={(e) => (empty.current = !(e.target as Element).closest("button, [role=button], [data-ruler]"))}
      onClick={(e) => empty.current && !(e.target as Element).closest("button, [role=button], [data-ruler]") && letGo()}
    >
      <div style={{ width: width + HEAD }} className="relative min-h-full pb-20">
        {/* Ruler */}
        <div data-ruler className="sticky top-0 z-30 flex h-7 bg-white/95">
          <div className="sticky left-0 z-10 shrink-0 border-r border-border/70 bg-white" style={{ width: HEAD }} />
          <div className="relative flex-1 cursor-ew-resize touch-none" onPointerDown={scrub}>
            {ticks.map((t) => (
              <span key={t} className="absolute bottom-0 top-0 pl-1.5 text-[11px] font-semibold leading-7 tabular-nums text-muted-foreground before:absolute before:left-0 before:top-1/2 before:size-1 before:-translate-y-1/2 before:rounded-full before:bg-brand-300" style={{ left: t * zoom }}>
                {step < 0.2 ? `f${Math.round(t * FPS)}` : step < 1 ? `${t.toFixed(2)}` : t >= 60 ? formatTime(t, false) : `${t}s`}
              </span>
            ))}
          </div>
        </div>

        {/* Camera */}
        {shows("camera") ? (
          <div className="flex border-b border-border/60" style={{ height: LANE + 10 }}>
            <button className={cn(headCell, "bg-white")} style={{ width: HEAD }} onClick={() => set({ filter: "camera" })}>
              <Round icon={FILTER_LOOK.camera.icon} color={FILTER_LOOK.camera.color} />
              Camera
            </button>
            <div className="relative flex-1">
              {doc.shots.map((s) => {
                if (s.start >= to || s.start + s.dur <= from) return null;
                const c = FILTER_LOOK.camera.color;
                const on = sel?.id === s.id;
                return (
                  <div key={s.id} role="button" tabIndex={0} aria-label={s.name} title={s.why || s.name} onPointerDown={dragShot(s.id, "move")} onKeyDown={(e) => e.key === "Enter" && set({ sel: { kind: "shot", id: s.id } })} className={cn(clip, "inset-y-[5px] px-2.5", editing ? "cursor-grab" : "cursor-pointer", on && "z-10 ring-2")} style={{ left: s.start * zoom, width: Math.max(8, s.dur * zoom - 3), background: wash(c, 24), borderColor: c, color: deep(c, 38), ["--tw-ring-color" as string]: c }}>
                    <span className="block truncate text-xs font-bold leading-[34px]">{s.name}</span>
                    {editing ? <span className="absolute inset-y-0 right-0 w-2.5 cursor-ew-resize" onPointerDown={dragShot(s.id, "end")} /> : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Characters and things */}
        {rows.map((el) => {
          const mine = doc.beats.filter((b) => b.el === el.id);
          const { lanes, count } = pack(mine);
          const on = sel?.id === el.id || mine.some((b) => b.id === sel?.id);
          const color = hue(el);
          const who = person(el);
          return (
            <div key={el.id} className="flex border-b border-border/60" style={{ height: (mode === "layout" ? 1 : count) * LANE + 10, background: on ? wash(color, 7) : undefined }}>
              <button onClick={() => set({ sel: { kind: "element", id: el.id }, ball: null })} className={headCell} style={{ width: HEAD, background: on ? wash(color, 16) : "#fff" }}>
                {el.kind === "character" ? <Face name={el.name} color={color} url={who && mainPicture(who)} /> : <Round icon={FILTER_LOOK.thing.icon} color={el.color} />}
                <span className="truncate">{el.name}</span>
              </button>
              <div
                className="relative flex-1"
                onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget || el.kind !== "character" || mode === "layout") return;
                  const t = snapFrame(timeAt(e.clientX));
                  usePlayer.getState().seek(t);
                  addByHand(api, el.id, t);
                }}
              >
                {mode === "layout"
                  ? doc.shots.map((s) => {
                      const mark = s.marks[el.id];
                      if (s.start >= to || s.start + s.dur <= from) return null;
                      return (
                        <button
                          key={s.id}
                          onClick={() => {
                            set({ sel: { kind: "shot", id: s.id } });
                            usePlayer.getState().seek(s.start);
                          }}
                          className={cn("absolute inset-y-[5px] truncate rounded-[13px] px-2.5 text-left text-xs font-bold", !mark && "border-2 border-dashed border-foreground/15 text-muted-foreground")}
                          style={{ left: s.start * zoom, width: Math.max(4, s.dur * zoom - 3), ...(mark ? { background: wash(color, 26), color: deep(color) } : {}) }}
                        >
                          {mark ? "Placed here" : "Carries on"}
                        </button>
                      );
                    })
                  : mine.map((b) => {
                      if (b.start >= to || b.start + b.dur <= from) return null;
                      const p = phases(b);
                      const chosen = sel?.id === b.id;
                      const w = Math.max(9, b.dur * zoom - 2);
                      const still = doc.hold || b.held;
                      return (
                        <div
                          key={b.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${el.name}: ${b.label}`}
                          onPointerDown={dragBeat(b, "move")}
                          onKeyDown={(e) => e.key === "Enter" && set({ sel: { kind: "beat", id: b.id }, ball: null })}
                          title={still ? `${b.label}. A held drawing, no motion yet.` : b.label}
                          className={cn(clip, editing ? "cursor-grab" : "cursor-pointer", chosen && "z-10 ring-2")}
                          style={{ left: b.start * zoom, width: w, top: 5 + lanes.get(b.id)! * LANE, height: LANE - 4, background: wash(color, still ? 20 : 32), borderColor: color, color: deep(color), ["--tw-ring-color" as string]: color }}
                        >
                          {/* Wind-up and settle are a shade deeper; the action between them is clear. */}
                          {still ? null : (
                            <>
                              <span className="absolute inset-y-0 left-0" style={{ width: p.antic * zoom, background: wash(color, 48) }} />
                              <span className="absolute inset-y-0 right-0" style={{ width: p.settle * zoom, background: wash(color, 42) }} />
                            </>
                          )}
                          <span className="absolute inset-0 truncate px-2 text-xs font-bold leading-8">{b.label}</span>
                          {chosen && editing ? (
                            <>
                              <Grip at={0} label="Start" color={color} onDown={dragBeat(b, "start")} />
                              <Grip at={w - 13} label="End" color={color} onDown={dragBeat(b, "end")} />
                              {w > 60 && !still ? (
                                <>
                                  <Divider at={p.antic * zoom} label="End of the wind-up" color={color} onDown={dragBeat(b, "antic")} />
                                  <Divider at={(p.antic + p.action) * zoom} label="Start of the settle" color={color} onDown={dragBeat(b, "settle")} />
                                </>
                              ) : null}
                              {b.poses?.map((k, i) => (
                                <button key={k.id} aria-label={`Key pose ${i + 1}: ${k.name}`} title={k.name} onPointerDown={dragPose(b, i)} className="absolute bottom-0 grid h-4 w-4 -translate-x-1/2 cursor-ew-resize touch-none place-items-center" style={{ left: clamp(poseTimes(b)[i].t * zoom, 6, w - 10) }}>
                                  <span className={cn("size-2.5 rounded-full border-2 border-white shadow", pose === k.id && "scale-125")} style={{ background: pose === k.id ? "#ffb020" : color }} />
                                </button>
                              ))}
                              {(b.poses ? [] : (compiled.keys.get(b.id) ?? [])).map((k) => (
                                <span key={k.name} className="pointer-events-none absolute bottom-1 size-1.5 -translate-x-1/2 rounded-full" style={{ left: k.t * zoom, background: b.edits?.[k.name] ? "#ffb020" : color }} />
                              ))}
                            </>
                          ) : null}
                        </div>
                      );
                    })}
                {on && el.kind === "character" && mode !== "layout" ? (
                  <button
                    onClick={() => {
                      const t = mine.length ? Math.max(...mine.map((b) => b.start + b.dur)) : snapFrame(usePlayer.getState().t);
                      usePlayer.getState().seek(t);
                      addByHand(api, el.id, t);
                    }}
                    className="absolute flex items-center gap-1 whitespace-nowrap rounded-[13px] border-2 border-dashed px-2.5 text-xs font-bold"
                    style={{ left: Math.max(0, ...mine.map((b) => b.start + b.dur)) * zoom + 3, top: 5, height: LANE - 4, borderColor: wash(color, 60), color: deep(color) }}
                  >
                    <Plus weight="bold" className="size-3" /> New beat
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}

        {/* Place */}
        {shows("place") ? (
          <div className="flex border-b border-border/60" style={{ height: LANE + 10 }}>
            <button className={cn(headCell, "bg-white")} style={{ width: HEAD }} onClick={() => set({ sel: { kind: "place", id: "place" } })}>
              <Round icon={FILTER_LOOK.place.icon} color={FILTER_LOOK.place.color} />
              Place
            </button>
            <div className="relative flex-1">
              <button onClick={() => set({ sel: { kind: "place", id: "place" } })} className={cn(clip, "inset-y-[5px] px-2.5 text-left text-xs font-bold", sel?.kind === "place" && "ring-2")} style={{ left: 0, width: Math.max(140, end * zoom - 3), background: wash(FILTER_LOOK.place.color, 20), borderColor: FILTER_LOOK.place.color, color: deep(FILTER_LOOK.place.color), ["--tw-ring-color" as string]: FILTER_LOOK.place.color }}>
                <span className="sticky left-[150px]">{env?.name ?? "Choose where this happens"}</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Sound */}
        {sounds.map(({ kind, clips }) => {
          const look = SOUND_LOOK[kind];
          const { lanes, count } = pack(clips);
          return (
            <div key={kind} className="flex border-b border-border/60" style={{ height: count * LANE + 10 }}>
              <button className={cn(headCell, "bg-white")} style={{ width: HEAD }} onClick={() => set({ filter: "sound" })}>
                <Round icon={look.icon} color={look.color} />
                {look.label}
              </button>
              <div className="relative flex-1">
                {clips.map(({ start, clip: a }) => {
                  if (start >= to || start + a.dur <= from) return null;
                  const on = sel?.id === a.id;
                  const speaker = a.who ? doc.elements.find((e) => e.id === a.who) : undefined;
                  const c = speaker ? hue(speaker) : look.color;
                  return (
                    <div key={a.id} role="button" tabIndex={0} aria-label={`${look.label}: ${a.text}`} title={a.text} onPointerDown={dragSound(a, "move")} onKeyDown={(e) => e.key === "Enter" && set({ sel: { kind: "audio", id: a.id } })} className={cn(clip, "flex items-center gap-1 px-2", editing ? "cursor-grab" : "cursor-pointer", kind === "ambience" && "overflow-clip", on && "z-10 ring-2")} style={{ left: start * zoom, width: Math.max(9, a.dur * zoom - 2), top: 5 + lanes.get(a.id)! * LANE, height: LANE - 4, background: wash(c, 20), borderColor: c, color: deep(c), ["--tw-ring-color" as string]: c }}>
                      {a.tie ? <LinkSimple weight="bold" className="size-3 shrink-0" aria-label="Moves with its action" /> : null}
                      <span className={cn("truncate text-xs font-bold", kind === "ambience" && "sticky left-[148px]")}>{a.text}</span>
                      {on && editing ? <span className="absolute inset-y-0 right-0 w-2.5 cursor-ew-resize" onPointerDown={dragSound(a, "end")} /> : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {filter === "sound" && !sounds.length ? <p className="sticky left-0 w-[min(100vw,720px)] p-6 text-sm text-muted-foreground">No sound in this scene yet. Press Add for an effect, background sound or music.</p> : null}
        {doc.elements.length || filter === "sound" || filter === "place" ? null : <p className="sticky left-0 w-[min(100vw,720px)] p-6 text-sm text-muted-foreground">Nothing on stage yet. Press the wand below and say what happens, and whoever it needs walks on.</p>}

        <div className="pointer-events-none absolute inset-y-0 z-[35] overflow-x-clip" style={{ left: HEAD, right: 0 }}>
          <div ref={head} className="absolute inset-y-0 left-0 z-10 w-0.5 -translate-x-px bg-brand-700">
            <span className="sticky top-1.5 -ml-[6px] block size-3.5 rounded-full border-[3.5px] border-brand-700 bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}

const Grip = ({ at, label, color, onDown }: { at: number; label: string; color: string; onDown: (e: React.PointerEvent) => void }) => (
  <span aria-label={label} onPointerDown={onDown} className="absolute inset-y-0 grid w-2.5 cursor-ew-resize touch-none place-items-center" style={{ left: at }}>
    <span className="h-3.5 w-1 rounded-full" style={{ background: color }} />
  </span>
);
const Divider = ({ at, label, color, onDown }: { at: number; label: string; color: string; onDown: (e: React.PointerEvent) => void }) => (
  <span aria-label={label} title={label} onPointerDown={onDown} className="absolute inset-y-0 w-3 -translate-x-1/2 cursor-col-resize touch-none" style={{ left: at }}>
    <span className="mx-auto block h-full w-0.5" style={{ background: color }} />
  </span>
);
