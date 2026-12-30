"use client";
// The right-hand side: every decision about what is selected. A beat is shown in layers, and each layer can be
// locked or suggested again on its own, so changing the timing never costs you the pose.
import { useMemo, useRef, useState } from "react";
import { ArrowsClockwise, Copy, LockSimple, LockSimpleOpen, MagicWand, Scissors, Trash, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { arrange, compose, COMPOSITION_INFO, review, SIZE_INFO } from "@/lib/beats/compose";
import { easeByRole, suggest } from "@/lib/beats/direct";
import { critique } from "@/lib/beats/critique";
import { carried, freeFrom, phases, setFree, spacingAt } from "@/lib/beats/engine";
import { EYES, MOUTHS, type EyesId, type MouthId } from "@/lib/beats/faces";
import { MOVES, moveOf } from "@/lib/beats/moves";
import { END_POSES } from "@/lib/beats/poses";
import { BeatSounds, BodySliders, PlaceFields, SoundFields } from "@/components/film/sound-fields";
import { AIMS, AUDIO_LABEL, BALL_COLOR, BALL_LABEL, BALLS, COMPOSITIONS, FLIPS, INTENTS, PATH_LABEL, PATHS, SIZES, TOUCHES, type Aim, type AnimElement, type Ball, type Beat, type Composition, type Flip, type Layer, type RigTouch, type Shot } from "@/lib/beats/types";
import { cn, uid } from "@/lib/utils";
import { FineTune, Num, Pick, Section, Slide, Words } from "./fields";
import { Sprite } from "./face-sprite";
import { CameraMovePanel } from "./camera-panel";
import { EasePicker, PosePanel, SimplifyButton } from "./pose-panel";
import { AIM_POSTURE } from "@/lib/beats/aims";
import { MANNERS } from "@/lib/beats/acting";
import { measure } from "@/lib/beats/library";
import { rephase, splitPoses } from "@/lib/beats/pose-tools";
import { canReact, reactions } from "@/lib/beats/react";
import { isAction, retime, rigBeat } from "@/lib/beats/actions";
import { written } from "@/lib/beats/by-hand";
import { physical } from "@/lib/beats/physical";
import { RIG_STAGE_LABEL } from "@/lib/beats/rig";
import { depthOf, setDepth } from "@/lib/beats/rig-edit";
import { useEditorApi, usePlayer, useView } from "./state";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function Inspector({ onClose }: { onClose?: () => void }) {
  const { doc } = useEditorApi();
  const sel = useView((s) => s.sel);
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const el = sel?.kind === "element" ? doc.elements.find((e) => e.id === sel.id) : undefined;
  const shot = sel?.kind === "shot" ? doc.shots.find((s) => s.id === sel.id) : undefined;
  const clip = sel?.kind === "audio" ? doc.audio?.find((a) => a.id === sel.id) : undefined;
  const place = sel?.kind === "place";
  if (!beat && !el && !shot && !clip && !place) return null;
  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4">
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{beat?.label ?? el?.name ?? shot?.name ?? (clip ? AUDIO_LABEL[clip.kind] : "Place")}</span>
        <button aria-label="Close" onClick={onClose ?? (() => useView.getState().set({ sel: null, ball: null }))} className="grid size-8 place-items-center rounded-lg hover:bg-black/5">
          <X weight="bold" className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {beat ? <BeatFields key={beat.id} beat={beat} /> : el ? <ElementFields key={el.id} el={el} /> : shot ? <ShotFields key={shot.id} shot={shot} /> : clip ? <SoundFields key={clip.id} clip={clip} /> : <PlaceFields />}
      </div>
    </div>
  );
}

/* ───────────── beat ───────────── */

function BeatFields({ beat: b }: { beat: Beat }) {
  const { doc, edit, live, commit, compiled, aspect } = useEditorApi();
  const ball = useView((s) => s.ball);
  const look = useView((s) => s.look);
  const layer = useView((s) => s.layer);
  const [takes, setTakes] = useState<Partial<Record<Layer, number>>>({});
  const el = doc.elements.find((e) => e.id === b.el);
  const m = moveOf(b.move);
  const prop = el?.kind === "prop";
  const p = phases(b);
  const change = (fn: (x: Beat) => void) =>
    edit((d) => {
      const x = d.beats.find((y) => y.id === b.id);
      if (x) fn(x);
    });
  const moved = useRef(false);
  const slide = (fn: (x: Beat, v: number) => void) => (v: number) => {
    moved.current = true;
    live((d) => {
      const x = d.beats.find((y) => y.id === b.id);
      if (x) fn(x, v);
    });
  };
  const replay = () => {
    usePlayer.getState().seek(Math.max(0, b.start - 0.15));
    usePlayer.getState().play(true);
  };
  const again = (layer: Layer) => {
    const n = (takes[layer] ?? 0) + 1;
    setTakes({ ...takes, [layer]: n });
    edit((d) => {
      const i = d.beats.findIndex((y) => y.id === b.id);
      if (i >= 0) d.beats[i] = suggest(d.beats[i], layer, el, n);
    });
    replay();
  };
  const locked = (l: Layer) => !!b.locks?.includes(l);
  const tools = (l: Layer, again_ = true) => (
    <>
      {again_ ? (
        <button disabled={locked(l)} onClick={() => again(l)} aria-label={`Suggest another ${l}`} title={`Suggest another ${l}`} className="grid size-7 place-items-center rounded-lg text-foreground/70 hover:bg-black/5 disabled:opacity-30">
          <ArrowsClockwise weight="bold" className="size-3.5" />
        </button>
      ) : null}
      <button onClick={() => change((x) => void (x.locks = locked(l) ? x.locks?.filter((y) => y !== l) : [...(x.locks ?? []), l]))} aria-pressed={locked(l)} aria-label={locked(l) ? `Unlock ${l}` : `Lock ${l}`} title={locked(l) ? "Locked: generating leaves it alone" : "Lock"} className={cn("grid size-7 place-items-center rounded-lg hover:bg-black/5", locked(l) ? "text-brand-700" : "text-foreground/40")}>
        {locked(l) ? <LockSimple weight="fill" className="size-3.5" /> : <LockSimpleOpen weight="bold" className="size-3.5" />}
      </button>
    </>
  );
  /** The physics sets the timing again, and what followed on keeps following. */
  const settle = () => {
    if (!moved.current) return;
    moved.current = false;
    live((d) => void Object.assign(d, retime(d, [b.id])));
    commit();
  };
  const stretch = (x: Beat, v: number) => {
    const k = v / x.dur;
    x.dur = v;
    x.antic.secs *= k;
    x.settle.secs *= k;
    x.poses?.forEach((q) => (q.hold *= k));
  };
  /** Another move for the same beat. One physical action goes to the rig, with a walk before it when it has to get there first. */
  const pickMove = (v: string) => {
    const next = moveOf(v);
    const plain: Beat = {
      ...structuredClone(b), move: v, rig: undefined, keys: undefined, edits: undefined, free: undefined, action: `${next.words.action}.`, settle: { ...b.settle, pose: undefined },
      ...(b.free || b.rig || isAction(v) ? { label: next.label, spacing: next.spacing, path: { shape: next.path, to: [...next.to], height: next.height, bend: 0 }, secondary: { ...b.secondary, amount: 0.6 }, arc: 0.6 } : {}),
    };
    const rest = { ...doc, beats: doc.beats.filter((x) => x.id !== b.id) };
    const made = isAction(v) ? rigBeat(rest, { ...plain, text: `${next.label}. ${b.text}` }).map((x) => (x.id === b.id ? { ...x, text: b.text } : x)) : physical(rest, plain);
    edit((d) => void (d.beats = [...d.beats.filter((x) => x.id !== b.id), ...made]));
    replay();
  };
  const notes = useMemo(() => critique(compiled, b, aspect), [compiled, b, aspect]);
  const makeFree = () => {
    const f = freeFrom(compiled, b);
    if (f) change((x) => setFree(x, f));
  };
  /** One ball leaves the key poses and gets its own line, starting as it is now. */
  const drawArc = () => {
    const f = ball && freeFrom(compiled, { ...b, poses: undefined, move: "idle" });
    if (!ball || !f?.balls[ball]) return;
    change((x) => setFree(x, { balls: { ...x.free?.balls, [ball]: f.balls[ball] } }));
    useView.getState().set({ look: "balls", layer: null });
  };
  const split = () => {
    const t = usePlayer.getState().t;
    if (b.free && !b.poses) return toast("Drawn motion cannot be split yet. Shorten it, or generate two beats.");
    if (t <= b.start + 0.1 || t >= b.start + b.dur - 0.1) return toast("Put the playhead inside the beat to split it.");
    const id = uid("b");
    if (b.poses) {
      const halves = splitPoses(compiled, b, t - b.start);
      if (!halves || !halves[1].length) return toast("There is no key pose after the playhead to split off.");
      return edit((d) => {
        const x = d.beats.find((y) => y.id === b.id);
        if (!x) return;
        d.beats.push({ ...structuredClone(x), id, start: t, dur: b.start + b.dur - t, poses: halves[1], free: undefined, antic: { ...x.antic, secs: 0 }, settle: { ...x.settle, secs: Math.min(p.settle, (b.start + b.dur - t) * 0.6) } });
        Object.assign(x, { dur: t - b.start, poses: halves[0], free: undefined, settle: { ...x.settle, secs: 0 } });
      });
    }
    edit((d) => {
      const x = d.beats.find((y) => y.id === b.id);
      if (!x) return;
      const u = Math.max(0, Math.min(1, (t - b.start - p.antic) / p.action));
      const second: Beat = { ...structuredClone(x), id, start: t, dur: b.start + b.dur - t, antic: { ...x.antic, secs: 0 }, edits: undefined };
      const s = spacingAt(b.spacing, u);
      second.path.to = x.path.to.map((v) => v * (1 - s)) as Beat["path"]["to"];
      second.settle.secs = Math.min(p.settle, second.dur * 0.6);
      x.dur = t - b.start;
      x.path.to = x.path.to.map((v) => v * s) as Beat["path"]["to"];
      x.settle.secs = Math.min(p.settle, x.dur * 0.3);
      x.edits = undefined;
      d.beats.push(second);
    });
  };

  return (
    <>
      <div className="space-y-0.5 border-b border-border px-4 py-3">
        {b.reading ? <p className="mb-2 text-xs leading-snug text-foreground/80">{b.reading}</p> : null}
        {b.rig ? (
          <>
            {b.rig.air ? <Slide label="Wind-up" value={depthOf(written(compiled, b))} min={0} max={1} format={(v) => (v < 0.3 ? "Shallow" : v > 0.7 ? "Deep" : "Medium")} onLive={slide((x, v) => void (x.rig = { ...setDepth(written(compiled, b), v, b.weight), auto: undefined }))} onDone={settle} /> : null}
            {carried(b) || b.speech?.line ? <Slide label="Length" value={b.dur} min={0.1} max={Math.max(6, b.dur * 1.5)} format={(v) => `${v.toFixed(2)}s`} onLive={slide(stretch)} onDone={commit} /> : null}
            {b.rig.again !== undefined ? <Slide label="Swings" value={b.rig.again} min={0} max={8} step={1} format={(v) => (v ? `${v + 1} times` : "Once")} onLive={slide((x, v) => void (x.rig!.again = v))} onDone={settle} /> : null}
            <Slide label="Power" value={b.rig.power} min={0.3} max={2.5} format={(v) => `${Math.round(v * 100)}%`} onLive={slide((x, v) => void (x.rig!.power = v))} onDone={settle} />
            <Slide label="Snap" value={b.rig.snap} min={-1} max={1} step={0.05} format={(v) => (v < -0.2 ? "Lingers" : v > 0.2 ? "Snappy" : "Even")} onLive={slide((x, v) => void (x.rig!.snap = v))} onDone={settle} />
          </>
        ) : (
          <Slide label="Length" value={b.dur} min={0.1} max={Math.max(6, b.dur * 1.5)} format={(v) => `${v.toFixed(2)}s`} onLive={slide(stretch)} onDone={commit} />
        )}
        <Slide label="Weight" value={b.weight} min={0} max={1} format={(v) => (v < 0.34 ? "Light" : v > 0.66 ? "Heavy" : "Medium")} onLive={slide((x, v) => void (x.weight = v))} onDone={b.rig ? settle : commit} />
        {!prop ? (
          <>
            <Pick label="Mood" value={b.intent} options={INTENTS.map((i) => ({ value: i, label: cap(i) }))} onChange={(v) => (change((x) => void (x.intent = v)), replay())} />
            {b.intent === "neutral" ? null : <Slide label="How much" value={b.feeling} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onLive={slide((x, v) => void (x.feeling = v))} onDone={b.rig ? settle : commit} />}
            <Pick label="Drawings" value={String(b.on ?? "")} options={[{ value: "", label: "As the style has it" }, { value: "2", label: "New one every 2 frames" }, { value: "3", label: "Every 3, like a comic" }, { value: "4", label: "Every 4, very stepped" }]} onChange={(v) => (change((x) => void (x.on = v ? (Number(v) as 2 | 3 | 4) : undefined)), replay())} />
          </>
        ) : null}
        {b.locks?.length ? <p className="pt-1 text-[11px] text-muted-foreground">Redo keeps: {b.locks.join(", ")}.</p> : null}
        <div className="flex gap-1 pt-2">
          {b.rig ? null : (
            <Button size="sm" variant="ghost" onClick={split}>
              <Scissors weight="bold" /> Split
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => duplicateBeat(edit, b)}>
            <Copy weight="bold" /> Duplicate
          </Button>
          <Button size="sm" variant="ghost" onClick={() => removeBeat(edit, b.id)}>
            <Trash weight="bold" /> Delete
          </Button>
        </div>
      </div>

      {b.poses && layer ? <PosePanel beat={b} actions={tools("pose")} /> : null}
      <BeatSounds beatId={b.id} />
      <FineTune>
      {b.rig ? <RigFields beat={b} change={change} settle={settle} slide={slide} pickMove={pickMove} tools={tools} /> : null}
      {b.rig ? null : b.poses ? layer ? null : <PosePanel beat={b} actions={tools("pose")} /> : (
      <Section title="Pose" actions={tools("pose", !prop)}>
        <Pick label="Move" value={b.free || b.keys?.length ? "custom" : b.move} options={[...(b.free || b.keys?.length ? [{ value: "custom", label: "Drawn for this beat" }] : []), ...MOVES.filter((x) => (x.region === "prop") === prop).map((x) => ({ value: x.id, label: x.label }))]} onChange={(v) => v !== "custom" && pickMove(v)} />
        {prop ? (
          <CatchBy beat={b} onChange={(c) => change((x) => void (x.catchBy = c))} />
        ) : (
          <>
            {b.free ? null : <Pick label="Ends" value={b.settle.pose ?? ""} options={[{ value: "", label: "As the move ends" }, ...END_POSES.map((x) => ({ value: x.id as string, label: x.label }))]} onChange={(v) => change((x) => void (x.settle.pose = v || undefined))} />}
            <div className="mt-2 flex flex-wrap items-center gap-1" aria-label="Key poses">
              {(b.free ? [] : (compiled.keys.get(b.id) ?? [])).map((k, i) => (
                <button key={k.name} onClick={() => (usePlayer.getState().play(false), usePlayer.getState().seek(b.start + k.t))} className={cn("h-7 min-w-7 rounded-lg px-1.5 text-[11px] font-semibold", b.edits?.[k.name] ? "bg-[#ffe66b] text-[#4d3f00]" : "bg-muted hover:bg-brand-100")} title={`Key pose ${i + 1}, ${k.phase === "antic" ? "wind-up" : k.phase}`}>
                  {i + 1}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
              {b.free ? (look === "body" ? "Every ball has its own arc. Switch the stage to Balls to pull one anywhere, at any moment." : "Pull any ball at any moment. A new key is made where there is none.") : look === "body" ? "Switch the stage to Balls to pull any ball." : m.gait || m.region !== "body" ? "Pull any ball: this beat then becomes free arcs." : "Pull a ball on the stage. The nearest key pose takes the change."}
              {b.edits ? (
                <button className="ml-1 font-bold text-brand-700" onClick={() => change((x) => void (x.edits = undefined))}>
                  Undo hand edits
                </button>
              ) : null}
            </p>
            <SimplifyButton beat={b} />
          </>
        )}
      </Section>
      )}

      {b.poses ? <Physics beat={b} onLive={slide((x, v) => void (x.physics = v))} onDone={commit} /> : null}

      {!prop ? (
        <>
          <Section title={b.rig ? "Motion check" : "Arcs"} actions={b.rig ? null : tools("arcs", !m.gait || !!b.free)}>
            {b.rig ? null : b.free && !b.poses ? (
              <p className="text-xs leading-snug text-muted-foreground">Drawn free, {Object.values(b.free.balls).reduce((n, l) => n + l.length, 0)} keys. The big dots on the stage are the keys, the small ones are frames.</p>
            ) : (
              <>
                {m.gait ? null : <Slide label="Curve" value={b.arc ?? 0} min={0} max={1} format={(v) => (v < 0.05 ? "Straight" : `${Math.round(v * 100)}%`)} onLive={slide((x, v) => void (x.arc = v))} onDone={commit} />}
                {b.poses ? (
                  ball && !b.free?.balls[ball] ? (
                    <Button size="sm" className="mt-1 w-full" onClick={drawArc}>
                      Draw the {BALL_LABEL[ball].toLowerCase()}&apos;s arc by hand
                    </Button>
                  ) : (
                    <p className="text-[11px] leading-snug text-muted-foreground">{b.free ? `By hand: ${Object.keys(b.free.balls).map((x) => BALL_LABEL[x as Ball].toLowerCase()).join(", ")}. Pull it on the stage in Balls.` : "Pick a ball on the stage in Balls to draw its arc by hand."}</p>
                  )
                ) : (
                  <Button size="sm" className="mt-1 w-full" onClick={makeFree}>
                    Turn into free arcs
                  </Button>
                )}
              </>
            )}
            {notes.length ? (
              <ul className="mt-2.5 space-y-1.5" aria-label="Motion check">
                {notes.slice(0, 6).map((n, i) => (
                  <li key={i}>
                    <button onClick={() => (usePlayer.getState().play(false), usePlayer.getState().seek(n.t))} className="flex w-full gap-2 rounded-lg text-left text-xs leading-snug hover:bg-black/5">
                      <span className="mt-1 size-2 shrink-0 rounded-full bg-amber-500" />
                      {n.text}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2.5 flex gap-2 text-xs leading-snug">
                <span className="mt-1 size-2 shrink-0 rounded-full bg-brand-600" />
                The motion check found nothing wrong.
              </p>
            )}
          </Section>
          <Section title="Speech">
            <Words label="What is said" rows={2} value={b.speech?.line ?? ""} placeholder="A line of dialogue. CAPITALS make the strong word." onDone={(v) => change((x) => void (x.speech = v.trim() ? { ...x.speech, line: v, energy: x.speech?.energy ?? 0.5 } : x.move === "talk" ? { line: "", energy: 0.5 } : undefined))} />
            {b.speech?.line ? (
              <>
                <Pick label="They want to" value={b.speech.aim ?? ""} options={[{ value: "", label: "Just say it" }, ...AIMS.map((x) => ({ value: x as string, label: AIM_POSTURE[x].label }))]} onChange={(v) => (change((x) => void (x.speech!.aim = (v || undefined) as Aim | undefined)), replay())} />
                {b.speech.aim ? <p className="mb-1 text-[11px] leading-snug text-muted-foreground">{AIM_POSTURE[b.speech.aim].blurb}{b.poses ? " The key poses decide here: draw the posture in them." : ""}</p> : null}
              </>
            ) : null}
            {b.speech?.line ? <Slide label="Energy" value={b.speech.energy} min={0} max={1} format={(v) => (v < 0.3 ? "Quiet" : v > 0.75 ? "Loud" : "Talking")} onLive={slide((x, v) => void (x.speech!.energy = v))} onDone={commit} /> : null}
          </Section>
          <Section title="Face">
            <Faces label="Eyes" list={EYES} value={b.face?.eyes} onChange={(v) => change((x) => void (x.face = { ...x.face, eyes: v as EyesId | undefined }))} />
            <Faces label="Mouth" list={MOUTHS} value={b.face?.mouth} onChange={(v) => change((x) => void (x.face = { ...x.face, mouth: v as MouthId | undefined }))} />
          </Section>
        </>
      ) : null}

      <Section title="Timing" actions={tools("timing")}>
        <div className="mb-1 flex h-7 overflow-hidden rounded-lg text-[10px] font-bold text-white" aria-hidden>
          {([["Wind-up", p.antic, "#4b5f35"], ["Action", p.action, "#6db02a"], ["Settle", p.settle, "#5a7f36"]] as const).map(([n, s, c]) => (
            <span key={n} className="grid place-items-center overflow-hidden whitespace-nowrap" style={{ width: `${(s / p.dur) * 100}%`, background: c }}>
              {s / p.dur > 0.2 ? n : ""}
            </span>
          ))}
        </div>
        <Slide label="Whole beat" value={b.dur} min={0.1} max={Math.max(6, b.dur * 1.5)} format={(v) => `${v.toFixed(2)}s ${Math.round(v * 24)}f`} onLive={slide(stretch)} onDone={commit} />
        <Slide label="Wind-up" value={p.antic} min={0} max={Math.max(0.01, b.dur - p.settle - 0.05)} unit="s" onLive={slide((x, v) => rephase(x, v, x.settle.secs))} onDone={commit} />
        <Slide label="Settle" value={p.settle} min={0} max={Math.max(0.01, b.dur - p.antic - 0.05)} unit="s" onLive={slide((x, v) => rephase(x, x.antic.secs, v))} onDone={commit} />
        <div className="mt-2 space-y-1.5">
          <Words label="Anticipation" rows={2} value={b.antic.text} placeholder="How it winds up" onDone={(v) => change((x) => void (x.antic.text = v))} />
          <Words label="Action" rows={2} value={b.action} placeholder="The action and its end" onDone={(v) => change((x) => void (x.action = v))} />
          <Words label="Settle" rows={2} value={b.settle.text} placeholder="How it comes to rest" onDone={(v) => change((x) => void (x.settle.text = v))} />
        </div>
      </Section>

      {b.free || b.poses || (b.rig && !carried(b)) ? null : (
      <Section title="Path" actions={tools("path", m.path !== "none")}>
        <Pick label="Shape" value={b.path.shape} options={PATHS.map((x) => ({ value: x, label: PATH_LABEL[x] }))} onChange={(v) => change((x) => void (x.path.shape = v))} />
        {b.catchBy ? null : (
          <div className="mt-1 flex gap-2">
            {(["Right", "Up", "Forward"] as const).map((n, i) => (
              <Num key={n} label={`${n}, m`} value={b.path.to[i]} onDone={(v) => change((x) => void ((x.path.to[i] = Math.max(-60, Math.min(60, v))), x.path.shape === "none" && (x.path.shape = "straight")))} />
            ))}
          </div>
        )}
        {b.path.shape === "arc" || b.path.shape === "bounce" ? <Slide label="Height" value={b.path.height} min={0} max={4} unit=" m" onLive={slide((x, v) => void (x.path.height = v))} onDone={commit} /> : null}
        {b.path.shape === "curve" ? <Slide label="Bend" value={b.path.bend} min={-4} max={4} unit=" m" onLive={slide((x, v) => void (x.path.bend = v))} onDone={commit} /> : null}
        {!prop ? (
          <div className="mt-1 flex items-center gap-2">
            <Slide label="Ends facing" value={b.turn ?? 0} min={-180} max={180} step={5} format={(v) => (b.turn === undefined ? "as it was" : `${v}°`)} onLive={slide((x, v) => void (x.turn = v))} onDone={commit} />
            {b.turn !== undefined ? (
              <button className="text-[11px] font-bold text-brand-700" onClick={() => change((x) => void (x.turn = undefined))}>
                Clear
              </button>
            ) : null}
          </div>
        ) : null}
      </Section>
      )}

      {b.rig ? null : <>
      <Section title="Spacing" actions={tools("spacing")}>
        {b.poses ? (
          <>
            <p className="mb-2 text-[11px] leading-snug text-muted-foreground">Each pose has its own. Fit them all to what the {BALL_LABEL[b.driver].toLowerCase()} does, or set one for the whole beat.</p>
            <Button size="sm" className="mb-2 w-full" onClick={() => (change((x) => void (x.poses = easeByRole(x))), replay())}>
              Fit to the leading part
            </Button>
            <EasePicker value={b.poses.every((k) => k.ease === b.poses![0].ease) ? b.poses[0].ease : (null as never)} onChange={(v) => (change((x) => x.poses!.forEach((k) => (k.ease = v))), replay())} />
          </>
        ) : (
          <EasePicker value={b.spacing} onChange={(v) => (change((x) => void (x.spacing = v)), replay())} />
        )}
      </Section>

      <Section title="Weight and force" actions={tools("weight")}>
        <Slide label="Weight" value={b.weight} min={0} max={1} format={(v) => (v < 0.34 ? "Light" : v > 0.66 ? "Heavy" : "Medium")} onLive={slide((x, v) => void (x.weight = v))} onDone={commit} />
        {!prop ? (
          <div className="flex items-center gap-2 py-1 text-xs font-medium">
            <span className="w-[74px] shrink-0 text-foreground/75">Led by</span>
            <div className="flex flex-1 justify-between">
              {BALLS.map((x) => (
                <button key={x} onClick={() => change((y) => void (y.driver = x))} aria-label={BALL_LABEL[x]} title={BALL_LABEL[x]} aria-pressed={b.driver === x} className={cn("grid size-7 place-items-center rounded-full", b.driver === x && "ring-2 ring-foreground")}>
                  <span className="size-4 rounded-full" style={{ background: BALL_COLOR[x] }} />
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <Words label="Push-off or impact" rows={2} value={b.force} placeholder="What pushes off, or what it hits" onDone={(v) => change((x) => void (x.force = v))} />
      </Section>
      </>}

      {!prop && !b.rig ? (
        <>
          <Section title="Secondary motion" actions={tools("secondary")}>
            <Slide label="Lag" value={b.secondary.amount} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onLive={slide((x, v) => void (x.secondary.amount = v))} onDone={commit} />
            <Words label="What follows" rows={2} value={b.secondary.text} placeholder="Hair, cape, hands, a chain" onDone={(v) => change((x) => void (x.secondary.text = v))} />
          </Section>
        </>
      ) : null}
      {canReact(b) ? <Reactions beat={b} /> : null}
      {!prop ? (
        <Section title="Learn from this beat">
          <p className="mb-2 text-[11px] leading-snug text-muted-foreground">Measures how it is built (seconds, who leads, how late the rest is, its arc) and keeps the numbers. New beats with similar words are shown them.</p>
          <Button size="sm" className="w-full" onClick={() => {
            const m = measure(compiled, b);
            edit((d) => void (d.references = [...(d.references ?? []).filter((x) => x.name !== m.name), m].slice(-60)));
            toast(`“${m.name}” is in the reference list under Style.`, "success");
          }}>
            Save as reference
          </Button>
        </Section>
      ) : null}
      </FineTune>
    </>
  );
}

type Changer = (fn: (x: Beat) => void) => void;
/** What a physical action has that nothing else does. */
function RigFields({ beat: b, change, settle, slide, pickMove, tools }: { beat: Beat; change: Changer; settle: () => void; slide: (fn: (x: Beat, v: number) => void) => (v: number) => void; pickMove: (v: string) => void; tools: (l: Layer, again?: boolean) => React.ReactNode }) {
  const { doc, edit } = useEditorApi();
  const r = b.rig!;
  const again = (fn: (x: Beat) => void) =>
    edit((d) => {
      const x = d.beats.find((y) => y.id === b.id);
      if (!x) return;
      fn(x);
      Object.assign(d, retime(d, [b.id]));
    });
  const props = doc.elements.filter((e) => e.kind === "prop" && e.shape !== "tree");
  return (
    <>
      <Section title="The action" actions={tools("pose")}>
        <Pick label="Move" value={isAction(b.move) ? b.move : "custom"} options={[...(isAction(b.move) ? [] : [{ value: "custom", label: "Drawn for this beat" }]), ...MOVES.filter((x) => x.region !== "prop").map((x) => ({ value: x.id, label: x.label }))]} onChange={(v) => v !== "custom" && pickMove(v)} />
        {r.air ? <Pick label="Turns over" value={r.flip ?? ""} options={[{ value: "", label: "No" }, ...FLIPS.map((x) => ({ value: x as string, label: cap(x) }))]} onChange={(v) => again((x) => void (x.rig!.flip = (v || undefined) as Flip | undefined))} /> : null}
        <Pick label="Then" value={r.fall ? "fall" : ""} options={[{ value: "", label: "Lands and settles" }, { value: "fall", label: "Goes limp and falls" }]} onChange={(v) => again((x) => void (x.rig!.fall = v ? true : undefined))} />
        {r.air ? null : (
          <>
            <Pick label="Touches" value={r.touch?.with ?? ""} options={[{ value: "", label: "Nothing" }, ...props.map((e) => ({ value: e.id, label: e.name }))]} onChange={(v) => again((x) => void (x.rig!.touch = v ? { kind: r.touch?.kind ?? "hit", limb: r.touch?.limb ?? "handR", with: v } : undefined))} />
            {r.touch ? (
              <>
                <Pick label="To" value={r.touch.kind} options={TOUCHES.map((x) => ({ value: x, label: cap(x) }))} onChange={(v) => again((x) => void (x.rig!.touch!.kind = v))} />
                <Pick label="With" value={r.touch.limb} options={[...(["handR", "handL", "footR", "footL"] as const).map((x) => ({ value: x as RigTouch["limb"], label: BALL_LABEL[x] })), { value: "both", label: "Both hands" }]} onChange={(v) => again((x) => void (x.rig!.touch!.limb = v))} />
              </>
            ) : null}
          </>
        )}
        {r.top ? (
          <button className="text-[11px] font-bold text-brand-700" onClick={() => again((x) => void (x.rig!.top = undefined))}>
            Undo hand edits in the air
          </button>
        ) : null}
      </Section>
      <Section title="Holds">
        {(["start", "windup", "action"] as const).map((k) => (
          <Slide key={k} label={RIG_STAGE_LABEL[k]} value={r.holds?.[k] ?? 0} min={0} max={24} step={1} format={(v) => `${v} frames`} onLive={slide((x, v) => void (x.rig!.holds = { ...x.rig!.holds, [k]: v }))} onDone={settle} />
        ))}
        <Button size="sm" className="mt-1 w-full" onClick={() => again(() => {})}>
          Time it by the physics again
        </Button>
        <button className="mt-2 text-[11px] font-bold text-brand-700" onClick={() => change((x) => void (x.rig!.pace = undefined))} hidden={!r.pace || r.pace === 1}>
          Play the action at its natural pace
        </button>
      </Section>
    </>
  );
}

/** The world's say in the drawing. */
function Physics({ beat: b, onLive, onDone }: { beat: Beat; onLive: (v: number) => void; onDone: () => void }) {
  return (
    <Section title="Physics clean-up">
      <Slide label="Strength" value={b.physics ?? 0} min={0} max={1} step={0.05} format={(v) => (v ? `${Math.round(v * 100)}%` : "Off")} onLive={onLive} onDone={onDone} />
      <p className="text-[11px] leading-snug text-muted-foreground">Contacts lock, nothing passes through anything, held poses balance, falls follow gravity and loose parts carry through. Your drawing is kept: with the pose tool open it shows as a purple line.</p>
    </Section>
  );
}

/** What the others might do about it. Nothing is added until somebody wants it. */
function Reactions({ beat }: { beat: Beat }) {
  const { compiled, edit } = useEditorApi();
  const dismissed = useView((s) => s.dismissed);
  const list = useMemo(() => reactions(compiled, beat), [compiled, beat]).filter((r) => !dismissed.includes(r.id));
  if (!list.length) return null;
  const drop = (id: string) => useView.getState().set({ dismissed: [...dismissed, id] });
  return (
    <Section title="The others could react">
      <ul className="space-y-2">
        {list.map((r) => (
          <li key={r.id} className="text-xs leading-snug">
            <p className="mb-1 font-medium">{r.text}</p>
            <div className="flex gap-1">
              <Button size="sm" onClick={() => (edit((d) => void d.beats.push(r.beat, ...(r.more ?? []))), drop(r.id), usePlayer.getState().seek(Math.max(0, r.beat.start - 0.5)))}>
                Add
              </Button>
              <Button size="sm" variant="ghost" onClick={() => drop(r.id)}>
                Dismiss
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Pick a sprite. Pressing the chosen one again lets the feeling decide. */
function Faces({ label, list, value, onChange }: { label: string; list: typeof EYES | typeof MOUTHS; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <fieldset className="mb-2">
      <legend className="mb-1 text-xs font-medium text-foreground/75">{label}</legend>
      <div className="grid grid-cols-6 gap-1">
        {Object.entries(list).map(([id, f]) => (
          <button key={id} type="button" title={f.label} aria-label={`${label}: ${f.label}`} aria-pressed={value === id} onClick={() => onChange(value === id ? undefined : id)} className={cn("grid h-9 place-items-center rounded-lg border-2", value === id ? "border-brand-500 bg-brand-50" : "border-transparent bg-muted hover:bg-brand-50")}>
            <Sprite box={f.box} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function CatchBy({ beat, onChange }: { beat: Beat; onChange: (c: Beat["catchBy"]) => void }) {
  const { doc } = useEditorApi();
  const value = beat.catchBy ? `${beat.catchBy.to}|${beat.catchBy.ball}` : "";
  const hands: Ball[] = ["handR", "handL", "head"];
  return (
    <Pick
      label="Ends in"
      value={value}
      options={[{ value: "", label: "Nobody's hands" }, ...doc.elements.filter((e) => e.kind === "character").flatMap((e) => hands.map((h) => ({ value: `${e.id}|${h}`, label: `${e.name}: ${BALL_LABEL[h].toLowerCase()}` })))]}
      onChange={(v) => {
        const [to, ball] = v.split("|");
        onChange(v ? { to, ball: ball as Ball } : undefined);
      }}
    />
  );
}

type Edit = ReturnType<typeof useEditorApi>["edit"];
export function removeBeat(edit: Edit, id: string) {
  edit((d) => void (d.beats = d.beats.filter((b) => b.id !== id)));
  useView.getState().set({ sel: null, ball: null });
}
export function duplicateBeat(edit: Edit, b: Beat) {
  const id = uid("b");
  edit((d) => void d.beats.push({ ...structuredClone(b), id, start: b.start + b.dur }));
  useView.getState().set({ sel: { kind: "beat", id } });
}
export function removeElement(edit: Edit, id: string) {
  edit((d) => {
    d.elements = d.elements.filter((e) => e.id !== id);
    d.beats = d.beats.filter((b) => b.el !== id);
    for (const b of d.beats) if (b.catchBy?.to === id) delete b.catchBy;
    for (const e of d.elements) if (e.attach?.to === id) delete e.attach;
    for (const s of d.shots) {
      delete s.marks[id];
      s.on = s.on.filter((x) => x !== id);
    }
  });
  useView.getState().set({ sel: null, ball: null });
}
export function removeShot(edit: Edit, id: string) {
  edit((d) => void (d.shots = d.shots.filter((s) => s.id !== id)));
  useView.getState().set({ sel: null });
}

export function removeSound(edit: Edit, id: string) {
  edit((d) => void (d.audio = d.audio?.filter((a) => a.id !== id)));
  useView.getState().set({ sel: null });
}

/* ───────────── element ───────────── */

function ElementFields({ el }: { el: AnimElement }) {
  const { doc, edit, live, commit } = useEditorApi();
  const change = (fn: (x: AnimElement) => void) =>
    edit((d) => {
      const x = d.elements.find((y) => y.id === el.id);
      if (x) fn(x);
    });
  const slide = (fn: (x: AnimElement, v: number) => void) => (v: number) =>
    live((d) => {
      const x = d.elements.find((y) => y.id === el.id);
      if (x) fn(x, v);
    });
  const person = el.kind === "character";
  return (
    <>
      <Section title={person ? "Character" : "Object"}>
        <input aria-label="Name" defaultValue={el.name} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value !== el.name && change((x) => void (x.name = e.target.value.trim()))} className="h-9 w-full rounded-xl border border-border px-3 text-sm font-semibold outline-none focus:border-brand-400" />
        <div className="mt-2 flex gap-4">
          {(["color", "accent"] as const).map((k) =>
            k === "accent" && !person ? null : (
              <label key={k} className="flex items-center gap-2 text-xs font-medium text-foreground/75">
                <input type="color" value={el[k]} onChange={(e) => slide((x) => void (x[k] = e.target.value))(0)} onBlur={commit} className="size-7 cursor-pointer rounded-md border-0 bg-transparent p-0" />
                {k === "color" ? (person ? "Skin" : "Colour") : "Clothes"}
              </label>
            ),
          )}
        </div>
        {person ? (
          <>
            <Slide label="Height" value={el.height} min={0.4} max={4} unit=" m" onLive={slide((x, v) => void (x.height = v))} onDone={commit} />
            <Pick label="Acts like" value={el.manner ?? ""} options={[{ value: "", label: "Decided by the build" }, ...MANNERS.map((x) => ({ value: x.id, label: x.label }))]} onChange={(v) => change((x) => void (x.manner = v || undefined))} />
            {el.manner ? <p className="mb-1 text-[11px] leading-snug text-muted-foreground">{MANNERS.find((x) => x.id === el.manner)?.blurb}</p> : null}
            <Pick label="Build" value={el.build} options={(["slim", "average", "stocky"] as const).map((v) => ({ value: v, label: cap(v) }))} onChange={(v) => change((x) => void (x.build = v))} />
            <Pick label="Hair" value={el.hair} options={(["none", "tuft", "long"] as const).map((v) => ({ value: v, label: cap(v) }))} onChange={(v) => change((x) => void (x.hair = v))} />
            <Pick label="Wears" value={el.cloth} options={(["none", "outfit", "skirt", "cape"] as const).map((v) => ({ value: v, label: v === "outfit" ? "Shirt and shorts" : v === "none" ? "Nothing extra" : cap(v) }))} onChange={(v) => change((x) => void (x.cloth = v))} />
            <Pick label="Face" value={el.face ?? "sprites"} options={[{ value: "sprites", label: "Expressions" }, { value: "dots", label: "Plain eyes" }]} onChange={(v) => change((x) => void (x.face = v))} />
          </>
        ) : (
          <div className="mt-2 flex gap-2">
            {(["Width", "Height", "Depth"] as const).map((n, i) => (
              <Num key={n} label={`${n}, m`} value={el.size[i]} onDone={(v) => change((x) => void (x.size[i] = Math.max(0.02, Math.min(60, v))))} />
            ))}
          </div>
        )}
      </Section>
      {person ? (
        <Section title="Body">
          <BodySliders el={el} />
          <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{el.refId ? "Used in every scene this character is in. " : ""}Heavy bodies wind up longer and land deeper. Squash sets how far the body gives and stretches.</p>
        </Section>
      ) : null}
      <FineTune title="Where it starts">
      <Section title="Pose and place">
        {person ? <Pick label="Pose" value={el.pose ?? "stand"} options={END_POSES.map((x) => ({ value: x.id as string, label: x.label }))} onChange={(v) => change((x) => void (x.pose = v))} /> : null}
        {!person ? (
          <Pick
            label="Held by"
            value={el.attach ? `${el.attach.to}|${el.attach.ball}` : ""}
            options={[{ value: "", label: "Nobody" }, ...doc.elements.filter((e) => e.kind === "character").flatMap((e) => (["handR", "handL", "head"] as Ball[]).map((h) => ({ value: `${e.id}|${h}`, label: `${e.name}: ${BALL_LABEL[h].toLowerCase()}` })))]}
            onChange={(v) => {
              const [to, ball] = v.split("|");
              change((x) => void (x.attach = v ? { to, ball: ball as Ball } : undefined));
            }}
          />
        ) : null}
        {el.attach ? null : (
          <>
            <div className="mt-1 flex gap-2">
              {(["Right", "Up", "Forward"] as const).map((n, i) => (
                <Num key={n} label={`${n}, m`} value={el.pos[i]} onDone={(v) => change((x) => void (x.pos[i] = Math.max(-200, Math.min(200, v))))} />
              ))}
            </div>
            <Slide label="Facing" value={el.facing} min={-180} max={180} step={5} format={(v) => `${v}°`} onLive={slide((x, v) => void (x.facing = v))} onDone={commit} />
          </>
        )}
        <Button size="sm" variant="ghost" className="mt-2 text-red-600" onClick={() => removeElement(edit, el.id)}>
          <Trash weight="bold" /> Remove from the stage
        </Button>
      </Section>
      </FineTune>
    </>
  );
}

/* ───────────── shot ───────────── */

/** Rules other than "by hand" keep the camera worked out from what is chosen. */
function useShot(s: Shot) {
  const { compiled, aspect, edit } = useEditorApi();
  return (fn: (x: Shot) => void, frame = true) => {
    const next = structuredClone(s);
    fn(next);
    if (frame && next.rule !== "free") {
      next.camera = compose(compiled, next, aspect);
      next.cameraEnd = undefined;
    }
    edit((d) => {
      const i = d.shots.findIndex((x) => x.id === s.id);
      if (i >= 0) d.shots[i] = next;
    });
  };
}
/** Where the people are in the picture, and how large. */
export function Framing({ shot: s, row }: { shot: Shot; row?: boolean }) {
  const change = useShot(s);
  return (
    <>
        <div className={row ? "flex gap-1.5 overflow-x-auto pb-1 [&>button]:w-[92px] [&>button]:shrink-0" : "grid grid-cols-3 gap-1.5"}>
          {COMPOSITIONS.map((r) => (
            <button key={r} aria-pressed={s.rule === r} title={COMPOSITION_INFO[r].blurb} disabled={(r === "two-shot" || r === "over-shoulder") && !s.on[1]} onClick={() => change((x) => void (x.rule = r))} className={cn("rounded-lg border-2 p-1.5 text-center text-[11px] font-semibold leading-tight disabled:opacity-35", s.rule === r ? "border-brand-500 bg-brand-50" : "border-transparent bg-muted hover:bg-brand-50")}>
              <RuleIcon rule={r} />
              {COMPOSITION_INFO[r].label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{COMPOSITION_INFO[s.rule].blurb}</p>
        <div className="mt-2 grid grid-cols-4 gap-1">
          {SIZES.map((z) => (
            <button key={z} aria-pressed={s.size === z} onClick={() => change((x) => void (x.size = z))} className={cn("h-8 rounded-lg text-[11px] font-semibold", s.size === z ? "bg-brand-700 text-white" : "bg-muted hover:bg-brand-100")}>
              {SIZE_INFO[z].label}
            </button>
          ))}
        </div>
    </>
  );
}

function ShotFields({ shot: s }: { shot: Shot }) {
  const { doc, compiled, aspect, edit, live, commit } = useEditorApi();
  const change = useShot(s);
  const order = [...doc.shots].sort((a, b) => a.start - b.start);
  const before = order[order.findIndex((x) => x.id === s.id) - 1];
  const notes = review(compiled, s, aspect, before);
  const names = doc.elements.filter((e) => e.shape !== "tree" || e.kind === "character").map((e) => ({ value: e.id, label: e.name }));
  return (
    <>
      <Section title="Shot">
        {s.why ? <p className="mb-2 rounded-2xl bg-[#fff3dc] px-3 py-2 text-xs leading-snug text-[#5c3a00]">{s.why}</p> : null}
        <input aria-label="Shot name" defaultValue={s.name} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && change((x) => void (x.name = e.target.value.trim()), false)} className="h-9 w-full rounded-xl border border-border px-3 text-sm font-semibold outline-none focus:border-brand-400" />
        <div className="mt-2">
          <Pick label="About" value={s.on[0] ?? ""} options={[{ value: "", label: "Nobody yet" }, ...names]} onChange={(v) => change((x) => void (x.on = v ? [v, ...x.on.slice(1).filter((y) => y !== v)] : []))} />
          <Pick label="With" value={s.on[1] ?? ""} options={[{ value: "", label: "Nobody" }, ...names.filter((n) => n.value !== s.on[0])]} onChange={(v) => change((x) => void (x.on = v ? [x.on[0], v] : x.on.slice(0, 1)))} />
        </div>
      </Section>
      <Section title="Composition"><Framing shot={s} /></Section>
      <FineTune title="Camera, cast and checks">
      <Section title="Camera">
        <Slide label="Follows" value={s.follow} min={0} max={1} format={(v) => (v < 0.05 ? "Still" : `${Math.round(v * 100)}%`)} onLive={(v) => live((d) => { const x = d.shots.find((y) => y.id === s.id); if (x) x.follow = v; })} onDone={commit} />
        <Slide label="Lens" value={s.camera.fov} min={10} max={80} step={1} format={(v) => `${Math.round(12 / Math.tan((v * Math.PI) / 360))} mm`} onLive={(v) => live((d) => { const x = d.shots.find((y) => y.id === s.id); if (x) x.camera.fov = v; })} onDone={commit} />
      </Section>
      <CameraMovePanel shot={s} />
      <Section title="Cast in this shot">
        <p className="mb-2 text-[11px] leading-snug text-muted-foreground">Anyone placed here starts the shot on their mark. Anyone else carries on from the shot before.</p>
        <Button size="sm" variant="soft" onClick={() => edit((d) => { const x = d.shots.find((y) => y.id === s.id); if (x) x.marks = arrange(doc, s); })}>
          <MagicWand weight="fill" /> Arrange the cast
        </Button>
        {Object.keys(s.marks).length ? (
          <Button size="sm" variant="ghost" onClick={() => change((x) => void (x.marks = {}), false)}>
            Clear marks
          </Button>
        ) : null}
      </Section>
      <Section title="Layout check">
        <ul className="space-y-1.5 text-xs leading-snug">
          {notes.map((n) => (
            <li key={n.text} className="flex gap-2">
              <span className={cn("mt-1 size-2 shrink-0 rounded-full", n.ok ? "bg-brand-600" : "bg-amber")} />
              {n.text}
            </li>
          ))}
        </ul>
        <Button size="sm" variant="ghost" className="mt-3 text-red-600" onClick={() => removeShot(edit, s.id)}>
          <Trash weight="bold" /> Delete shot
        </Button>
      </Section>
      </FineTune>
    </>
  );
}

function RuleIcon({ rule }: { rule: Composition }) {
  const person = (x: number, y: number, h: number, o = 1) => (
    <g key={`${x}${y}`} fill="var(--brand-700)" fillOpacity={o}>
      <circle cx={x} cy={y - h * 0.8} r={h * 0.2} />
      <rect x={x - h * 0.19} y={y - h * 0.58} width={h * 0.38} height={h * 0.58} rx={h * 0.15} />
    </g>
  );
  const what: Record<Composition, React.ReactNode> = {
    thirds: person(16, 27, 20),
    centre: person(24, 27, 20),
    lead: person(9, 27, 20),
    hero: person(24, 30, 27),
    small: person(16, 25, 8),
    diagonal: [person(13, 28, 20), person(33, 17, 9, 0.5)],
    "two-shot": [person(15, 27, 19), person(33, 27, 19)],
    "over-shoulder": [person(8, 38, 36, 0.5), person(32, 26, 17)],
    free: <path d="M14 15h20M24 6v18" stroke="var(--brand-700)" strokeWidth={2.5} strokeLinecap="round" />,
  };
  return (
    <svg viewBox="0 0 48 30" className="mb-1 w-full rounded bg-white" aria-hidden>
      <path d="M16 0v30M32 0v30M0 10h48M0 20h48" stroke="#c9d5bb" strokeWidth={0.6} />
      {what[rule]}
    </svg>
  );
}
