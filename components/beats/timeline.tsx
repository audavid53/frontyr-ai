"use client";
// The endless timeline. A row per element; beats that overlap on one element stack inside its row. The three
// parts of a beat (wind-up, action, settle) are visible on it and can be dragged. In Layout the rows show, shot by
// shot, who has been placed where.
import { useEffect, useMemo, useRef, useState } from "react";
import { FilmSlate, MagnifyingGlassMinus, MagnifyingGlassPlus, Pause, Play, Plus, Repeat, SkipBack } from "@phosphor-icons/react";
import { phases, poseTimes } from "@/lib/beats/engine";
import { rephase } from "@/lib/beats/pose-tools";
import { makeShot } from "@/lib/beats/make";
import { compose } from "@/lib/beats/compose";
import { docEnd, type Beat } from "@/lib/beats/types";
import { cn, clamp, formatTime } from "@/lib/utils";
import { useEditorApi, usePlayer, useView } from "./state";

const HEAD = 132;
const LANE = 34;
const FPS = 24;
const snapFrame = (t: number) => Math.round(t * FPS) / FPS;

export function Transport() {
  const playing = usePlayer((s) => s.playing);
  const loop = usePlayer((s) => s.loop);
  const zoom = useView((s) => s.zoom);
  const set = useView((s) => s.set);
  const clock = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = (t: number) => clock.current && (clock.current.textContent = `${formatTime(t)} · f${Math.round(t * FPS)}`);
    show(usePlayer.getState().t);
    return usePlayer.subscribe((s) => show(s.t));
  }, []);
  const icon = "grid size-8 place-items-center rounded-lg text-foreground/80 hover:bg-black/5 active:scale-95";
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
      <button className={icon} aria-label="Back to the start" onClick={() => usePlayer.getState().seek(0)}>
        <SkipBack weight="fill" className="size-4" />
      </button>
      <button className="grid size-9 place-items-center rounded-full bg-brand-600 text-white active:scale-95" aria-label={playing ? "Pause" : "Play"} onClick={() => usePlayer.getState().play(!playing)}>
        {playing ? <Pause weight="fill" className="size-4" /> : <Play weight="fill" className="size-4" />}
      </button>
      <button className={cn(icon, loop && "text-brand-700")} aria-label="Loop" aria-pressed={loop} onClick={() => usePlayer.setState({ loop: !loop })}>
        <Repeat weight="bold" className="size-4" />
      </button>
      <span ref={clock} className="ml-1 font-mono text-xs tabular-nums text-muted-foreground" />
      <span className="flex-1" />
      <button className={icon} aria-label="Zoom out" onClick={() => set({ zoom: clamp(zoom / 1.4, 2, 800) })}>
        <MagnifyingGlassMinus className="size-4" />
      </button>
      <input type="range" aria-label="Timeline zoom" min={0} max={1} step={0.01} value={Math.log(zoom / 2) / Math.log(400)} onChange={(e) => set({ zoom: 2 * 400 ** Number(e.target.value) })} className="hidden w-24 accent-[var(--brand-600)] sm:block" />
      <button className={icon} aria-label="Zoom in" onClick={() => set({ zoom: clamp(zoom * 1.4, 2, 800) })}>
        <MagnifyingGlassPlus className="size-4" />
      </button>
    </div>
  );
}

/** Beats of one row packed into lanes, so two at once are both visible. */
function pack(beats: Beat[]): { lanes: Map<string, number>; count: number } {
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
  const { doc, edit, live, commit, compiled, aspect } = useEditorApi();
  const { zoom, sel, set, mode, pose } = useView();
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
      if (head.current) head.current.style.transform = `translateX(${s.t * zoom}px)`;
      const n = scroller.current;
      if (!s.playing || !n) return;
      const x = s.t * zoom - n.scrollLeft;
      if (x > n.clientWidth - HEAD - 40 || x < 0) n.scrollLeft = Math.max(0, s.t * zoom - 60);
    };
    place(usePlayer.getState());
    return usePlayer.subscribe(place);
  }, [zoom]);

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
    track(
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
      (moved) => moved && commit(),
    );
  };
  /** A key pose slides between its neighbours; the drawing stays the same. */
  const dragPose = (b: Beat, i: number) => (e: React.PointerEvent) => {
    const k = b.poses![i];
    usePlayer.getState().play(false);
    usePlayer.getState().seek(b.start + poseTimes(b)[i].t);
    set({ pose: k.id });
    const [low, high] = [(b.poses![i - 1]?.t ?? 0) + 0.04 / b.dur, (b.poses![i + 1]?.t ?? 1 + 0.04 / b.dur) - 0.04 / b.dur];
    track(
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
    set({ sel: { kind: "shot", id }, ball: null, panel: "shots" });
    track(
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
  const addShot = () => {
    const start = doc.shots.length ? Math.max(...doc.shots.map((s) => s.start + s.dur)) : 0;
    const on = (sel?.kind === "element" ? [sel.id] : doc.elements.filter((e) => e.kind === "character").map((e) => e.id)).slice(0, 1);
    const shot = makeShot(doc, start, Math.max(2, end - start), on);
    shot.camera = compose(compiled, shot, aspect);
    edit((d) => void d.shots.push(shot));
    set({ sel: { kind: "shot", id: shot.id }, mode: "layout", panel: "shots" });
    usePlayer.getState().seek(start);
  };

  const step = TICKS.find((s) => s * zoom >= 56) ?? 1200;
  const ticks = [];
  for (let i = Math.max(0, Math.floor(from / step)); i * step <= to; i++) ticks.push(i * step);
  const rows = doc.elements.filter((e) => e.kind === "character" || e.shape !== "tree" || doc.beats.some((b) => b.el === e.id));

  return (
    <div ref={scroller} className="relative min-h-0 flex-1 select-none overflow-auto bg-[#fbfdf8]" data-timeline>
      <div style={{ width: width + HEAD }} className="relative min-h-full">
        {/* Ruler */}
        <div className="sticky top-0 z-30 flex h-7 border-b border-border bg-white">
          <div className="sticky left-0 z-10 shrink-0 border-r border-border bg-white" style={{ width: HEAD }} />
          <div className="relative flex-1 cursor-ew-resize touch-none" onPointerDown={scrub}>
            {ticks.map((t) => (
              <span key={t} className="absolute bottom-0 top-0 border-l border-border pl-1 font-mono text-[10px] leading-7 text-muted-foreground" style={{ left: t * zoom }}>
                {step < 0.2 ? `f${Math.round(t * FPS)}` : step < 1 ? `${t.toFixed(2)}` : t >= 60 ? formatTime(t, false) : `${t}s`}
              </span>
            ))}
          </div>
        </div>

        {/* Shots */}
        <div className="flex border-b border-border bg-[#f4f6f1]" style={{ height: mode === "layout" ? 48 : 34 }}>
          <div className="sticky left-0 z-20 flex shrink-0 items-center gap-1.5 border-r border-border bg-[#f4f6f1] px-2 text-xs font-bold" style={{ width: HEAD }}>
            <FilmSlate weight="fill" className="size-4 text-foreground/60" />
            <span className="flex-1">Shots</span>
            <button onClick={addShot} aria-label="Add a shot" className="grid size-6 place-items-center rounded-md bg-white text-foreground shadow-sm hover:bg-brand-50">
              <Plus weight="bold" className="size-3.5" />
            </button>
          </div>
          <div className="relative flex-1">
            {doc.shots.map((s) =>
              s.start < to && s.start + s.dur > from ? (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  aria-label={s.name}
                  onPointerDown={dragShot(s.id, "move")}
                  className={cn("absolute inset-y-1 flex cursor-grab touch-none items-center overflow-hidden rounded-[8px] border-2 bg-[#2c3527] px-2 text-xs font-bold text-white", sel?.id === s.id ? "border-brand-400" : "border-transparent")}
                  style={{ left: s.start * zoom, width: Math.max(6, s.dur * zoom - 2) }}
                >
                  <span className="truncate">{s.name}</span>
                  <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/25" onPointerDown={dragShot(s.id, "end")} />
                </div>
              ) : null,
            )}
          </div>
        </div>

        {/* Elements */}
        {rows.map((el) => {
          const mine = doc.beats.filter((b) => b.el === el.id);
          const { lanes, count } = pack(mine);
          const on = sel?.id === el.id || mine.some((b) => b.id === sel?.id);
          return (
            <div key={el.id} className={cn("flex border-b border-border/70", on && "bg-brand-50/60")} style={{ height: (mode === "layout" ? 1 : count) * LANE + 8 }}>
              <button
                onClick={() => set({ sel: { kind: "element", id: el.id }, ball: null })}
                className={cn("sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-border px-2 text-left text-xs font-semibold", on ? "bg-brand-50" : "bg-white")}
                style={{ width: HEAD }}
              >
                <span className={cn("size-3 shrink-0", el.kind === "character" ? "rounded-full" : "rounded-[4px]")} style={{ background: el.color }} />
                <span className="truncate">{el.name}</span>
              </button>
              <div
                className="relative flex-1"
                onDoubleClick={(e) => {
                  usePlayer.getState().seek(snapFrame(timeAt(e.clientX)));
                  set({ sel: { kind: "element", id: el.id }, mode: "action" });
                  document.querySelector<HTMLTextAreaElement>("textarea[aria-label='What happens?']")?.focus();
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
                            set({ sel: { kind: "shot", id: s.id }, panel: "shots" });
                            usePlayer.getState().seek(s.start);
                          }}
                          className={cn("absolute inset-y-1 truncate rounded-md px-2 text-left text-[11px] font-semibold", mark ? "text-white" : "border border-dashed border-foreground/25 text-muted-foreground")}
                          style={{ left: s.start * zoom, width: Math.max(4, s.dur * zoom - 2), background: mark ? el.color : undefined }}
                        >
                          {mark ? `Placed at ${mark.pos[0].toFixed(1)}, ${mark.pos[2].toFixed(1)}` : "Carries on"}
                        </button>
                      );
                    })
                  : mine.map((b) => {
                      if (b.start >= to || b.start + b.dur <= from) return null;
                      const p = phases(b);
                      const chosen = sel?.id === b.id;
                      const w = Math.max(5, b.dur * zoom - 1);
                      return (
                        <div
                          key={b.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${el.name}: ${b.label}`}
                          onPointerDown={dragBeat(b, "move")}
                          onKeyDown={(e) => e.key === "Enter" && set({ sel: { kind: "beat", id: b.id }, ball: null })}
                          title={b.label}
                          className={cn("absolute cursor-grab touch-none overflow-hidden rounded-[8px] text-white outline-none", chosen ? "z-10 ring-2 ring-[#16210c]" : "ring-1 ring-black/10")}
                          style={{ left: b.start * zoom, width: w, top: 4 + lanes.get(b.id)! * LANE, height: LANE - 4, background: el.color }}
                        >
                          {/* Wind-up and settle are darker; the action between them carries the colour. */}
                          <span className="absolute inset-y-0 left-0 bg-black/30" style={{ width: p.antic * zoom }} />
                          <span className="absolute inset-y-0 right-0 bg-black/20" style={{ width: p.settle * zoom }} />
                          <span className="absolute inset-0 truncate px-2 text-xs font-bold leading-[30px] [text-shadow:0_1px_2px_rgba(0,0,0,.45)]">{b.label}</span>
                          {chosen ? (
                            <>
                              <Grip at={0} label="Start" onDown={dragBeat(b, "start")} />
                              <Grip at={w - 8} label="End" onDown={dragBeat(b, "end")} />
                              {w > 60 ? (
                                <>
                                  <Divider at={p.antic * zoom} label="End of the wind-up" onDown={dragBeat(b, "antic")} />
                                  <Divider at={(p.antic + p.action) * zoom} label="Start of the settle" onDown={dragBeat(b, "settle")} />
                                </>
                              ) : null}
                              {b.poses?.map((k, i) => (
                                <button key={k.id} aria-label={`Key pose ${i + 1}: ${k.name}`} title={k.name} onPointerDown={dragPose(b, i)} className="absolute bottom-0 grid h-4 w-4 -translate-x-1/2 cursor-ew-resize touch-none place-items-center" style={{ left: clamp(poseTimes(b)[i].t * zoom, 6, w - 6) }}>
                                  <span className={cn("size-2.5 rotate-45 border border-black/40", pose === k.id ? "bg-[#ffe66b]" : "bg-white")} />
                                </button>
                              ))}
                              {(b.poses ? [] : (compiled.keys.get(b.id) ?? [])).map((k) => (
                                <span key={k.name} className={cn("pointer-events-none absolute bottom-0.5 size-1.5 -translate-x-1/2 rotate-45", b.edits?.[k.name] ? "bg-[#ffe66b]" : "bg-white")} style={{ left: k.t * zoom }} />
                              ))}
                            </>
                          ) : null}
                        </div>
                      );
                    })}
              </div>
            </div>
          );
        })}
        {rows.length ? null : <p className="sticky left-0 w-[min(100vw,720px)] p-6 text-sm text-muted-foreground">Nothing on stage yet. Say what happens above, and whoever it needs walks on.</p>}

        <div className="pointer-events-none absolute inset-y-0 z-20 overflow-hidden" style={{ left: HEAD, right: 0 }}>
          <div ref={head} className="absolute inset-y-0 left-0 w-px bg-[#e4343a]">
            <span className="absolute -left-[5px] top-3 size-[11px] rounded-full bg-[#e4343a]" />
          </div>
        </div>
      </div>
    </div>
  );
}

const Grip = ({ at, label, onDown }: { at: number; label: string; onDown: (e: React.PointerEvent) => void }) => <span aria-label={label} onPointerDown={onDown} className="absolute inset-y-0 w-2 cursor-ew-resize touch-none bg-white/70" style={{ left: at }} />;
const Divider = ({ at, label, onDown }: { at: number; label: string; onDown: (e: React.PointerEvent) => void }) => (
  <span aria-label={label} title={label} onPointerDown={onDown} className="absolute inset-y-0 w-3 -translate-x-1/2 cursor-col-resize touch-none" style={{ left: at }}>
    <span className="mx-auto block h-full w-0.5 bg-white" />
  </span>
);
