"use client";
// The storyboard of the open scene: a card for every key spot, drawn over the animatic by an image model. While it is open
// the drawn frames also play on the stage, so the cut can be judged with finished pictures.
import { useEffect, useMemo, useRef, useState } from "react";
import { CircleNotch, DownloadSimple, ImageSquare, Plus, Sparkle, Trash } from "@phosphor-icons/react";
import { viewAt } from "@/components/beats/generate";
import { useEditorApi, usePlayer } from "@/components/beats/state";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { boardAsk, boardAt, boardKey, boardsOf } from "@/lib/film/board";
import type { Board } from "@/lib/film/types";
import { boardPictures, canDraw, drawBoard, drawCost } from "@/lib/pictures";
import { saveVersion, useProjects } from "@/lib/store";
import { useAiChoice } from "@/lib/ai-choice";
import { useCredits } from "@/lib/use-credits";
import { cn, formatTime, uid } from "@/lib/utils";

/** The drawn frame of this moment, over the stage. */
export function BoardOverlay() {
  const { scene, doc } = useEditorApi();
  const list = useMemo(() => boardsOf(scene, doc), [scene, doc]);
  const [at, setAt] = useState<Board | undefined>(() => boardAt(list, doc, usePlayer.getState().t));
  useEffect(() => {
    const sync = () => setAt(boardAt(list, doc, usePlayer.getState().t));
    sync();
    return usePlayer.subscribe(sync);
  }, [list, doc]);
  // eslint-disable-next-line @next/next/no-img-element
  return at?.url ? <img src={at.url} alt={at.note} data-board className="pointer-events-none absolute inset-0 size-full object-cover" /> : null;
}

export function Storyboard() {
  const { project, scene, doc, aspect } = useEditorApi();
  const updateScene = useProjects((s) => s.updateScene);
  useCredits();
  useAiChoice((s) => s.image);
  const list = useMemo(() => boardsOf(scene, doc), [scene, doc]);
  const [stills, setStills] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string[]>([]);
  const stop = useRef(false);
  const keys = list.map((b) => boardKey(doc, b.t));
  const empty = list.filter((b) => !b.url);
  const cost = drawCost();
  const change = (fn: (b: Board[]) => Board[]) => updateScene(project.id, scene.id, (s) => void (s.boards = fn(s.boards ?? [])), { track: false });

  // A picture of the stage for every card that has no drawing yet, one after the other.
  const missing = list.flatMap((b, i) => (b.url || stills[keys[i]] ? [] : [{ t: b.t, key: keys[i] }]));
  const next = missing[0];
  const quiet = !busy.length;
  useEffect(() => {
    if (!next || !quiet) return;
    let gone = false;
    const id = setTimeout(async () => {
      if (usePlayer.getState().playing) return;
      const url = await viewAt(next.t);
      if (!gone && url) setStills((s) => ({ ...s, [next.key]: url }));
    }, 120);
    return () => ((gone = true), clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one still at a time, by its key
  }, [next?.key, quiet]);

  const draw = async (some: typeof list) => {
    stop.current = false;
    setBusy(some.map((b) => b.id));
    try {
      if (some.some((b) => b.url)) await saveVersion(project.id, "Before drawing the storyboard again");
      const jobs: { b: Board; still: string; key: string }[] = [];
      for (const b of some) {
        const still = await viewAt(b.t);
        if (still) jobs.push({ b, still, key: boardKey(doc, b.t) });
      }
      let i = 0;
      let done = 0;
      let failed = "";
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (i < jobs.length && !stop.current && !failed) {
          const { b, still, key } = jobs[i++];
          try {
            const url = await drawBoard(project, still, boardAsk(project, doc, b, boardPictures()));
            change((all) => [...all.filter((x) => x.id !== b.id), { id: b.id, t: b.t, note: b.note, url, key, ...(b.own ? { own: true } : {}) }]);
            done++;
          } catch (e) {
            failed ||= e instanceof Error ? e.message : "The frame could not be drawn.";
          }
          setBusy((x) => x.filter((id) => id !== b.id));
        }
      }));
      if (failed) toast(failed, "error");
      else if (done > 1) toast(`${done} frames drawn. Press play to see them cut together.`, "success");
    } finally {
      setBusy([]);
    }
  };
  const add = () => {
    const t = Math.round(usePlayer.getState().t * 24) / 24;
    change((all) => [...all, { id: uid("bd"), t, note: "", own: true }]);
  };
  const save = (b: Board) => {
    const a = document.createElement("a");
    a.href = b.url!;
    a.download = `${scene.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${b.t.toFixed(1)}s`;
    a.click();
  };
  const round = "grid size-8 shrink-0 place-items-center rounded-full bg-muted hover:bg-black/10 disabled:opacity-50";
  return (
    <section aria-label="Storyboard" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 pb-2 pt-3">
        <h2 className="flex-1 text-[15px] font-extrabold">Storyboard <span className="font-semibold text-muted-foreground">{list.length} {list.length === 1 ? "frame" : "frames"}</span></h2>
        <Button size="sm" className="h-9 rounded-full" onClick={add}><Plus weight="bold" /> Frame at the playhead</Button>
        {busy.length ? <Button size="sm" className="h-9 rounded-full" onClick={() => (stop.current = true)}>Stop</Button> : (
          <Button size="sm" variant="primary" className="h-9 rounded-full" disabled={!canDraw() || !list.length} onClick={() => void draw(empty.length ? empty : list)}>
            <Sparkle weight="fill" /> {empty.length ? `Draw ${empty.length === list.length ? "all" : `the other ${empty.length}`}` : "Draw all again"}{canDraw() ? ` · ${(empty.length || list.length) * cost} credits` : ""}
          </Button>
        )}
      </div>
      {canDraw() ? null : <p className="px-4 pb-2 text-xs text-muted-foreground">No image model is set up on this server, so the frames show the animatic.</p>}
      <ol className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-3 overflow-y-auto px-4 pb-5 sm:grid-cols-3 xl:grid-cols-5">
        {list.map((b, i) => {
          const pic = b.url ?? stills[keys[i]];
          const old = !!b.url && b.key !== keys[i];
          const on = busy.includes(b.id);
          return (
            <li key={b.id} className="overflow-hidden rounded-[20px] bg-white shadow-sm ring-1 ring-border/70">
              <button aria-label={`Go to ${b.t.toFixed(1)} seconds`} onClick={() => (usePlayer.getState().play(false), usePlayer.getState().seek(b.t))} className="relative grid w-full place-items-center bg-muted" style={{ aspectRatio: aspect }}>
                {pic ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pic} alt={b.note} className={cn("size-full object-cover", on && "opacity-50")} />
                ) : <ImageSquare weight="fill" className="size-6 text-black/20" />}
                {on ? <CircleNotch weight="bold" className="absolute size-6 animate-spin" /> : null}
                <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">{i + 1} · {formatTime(b.t)}</span>
                {b.url ? null : <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10.5px] font-bold">Animatic</span>}
                {old ? <span className="absolute right-2 top-2 rounded-full bg-[#7a4a00] px-2 py-0.5 text-[10.5px] font-bold text-white">Older staging</span> : null}
              </button>
              <div className="p-2.5">
                <textarea key={`${b.id}${b.note}`} aria-label="What this frame shows" defaultValue={b.note} rows={2} maxLength={300} placeholder="What this frame shows" onBlur={(e) => e.target.value !== b.note && change((all) => [...all.filter((x) => x.id !== b.id), { id: b.id, t: b.t, url: b.url, key: b.key, ...(b.own ? { own: true } : {}), note: e.target.value }])} className="w-full resize-none bg-transparent text-xs font-semibold leading-snug outline-none" />
                <div className="mt-1 flex items-center gap-1.5">
                  <Button size="sm" className="h-8 flex-1 rounded-full text-xs" disabled={!canDraw() || !!busy.length} onClick={() => void draw([b])}><Sparkle weight="fill" /> {b.url ? "Redraw" : "Draw"} · {cost}</Button>
                  {b.url ? <button aria-label="Save this frame" className={round} onClick={() => save(b)}><DownloadSimple weight="bold" className="size-4" /></button> : null}
                  {b.url || b.own ? <button aria-label="Remove this frame" className={round} disabled={!!busy.length} onClick={() => change((all) => all.filter((x) => x.id !== b.id))}><Trash weight="bold" className="size-4" /></button> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
