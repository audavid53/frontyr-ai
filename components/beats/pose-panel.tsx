"use client";
// The key poses of a beat: the strip, and everything about the one that is open. The stage handles the pulling.
import { useState } from "react";
import { ArrowsLeftRight, CircleNotch, Copy, MagicWand, Plus, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { originOf, phases, poseTimes } from "@/lib/beats/engine";
import { addPose, canPose, mirrorPose, posesFrom, setPoses } from "@/lib/beats/pose-tools";
import { BALL_LABEL, isEnd, JOINT_LABEL, SPACING_LABEL, SPACINGS, type Ball, type Beat, type BodyKey, type Joint, type Shoulder } from "@/lib/beats/types";
import { cn, uid } from "@/lib/utils";
import { saveVersion } from "@/lib/store";
import { Section, Slide, Words } from "./fields";
import { placeWithSet } from "@/lib/world/look";
import { redrawPose } from "./generate";
import { SpacingIcon } from "./spacing-icon";
import { useEditorApi, usePlayer, useView } from "./state";

const CONTACTS: Ball[] = ["hips", "handL", "handR", "footL", "footR"];

/** Tell the beat again in a few poses. */
export function SimplifyButton({ beat }: { beat: Beat }) {
  const { compiled, edit } = useEditorApi();
  if (beat.poses && !beat.free) return null;
  if (!canPose(beat)) return null;
  const go = () => {
    const made = posesFrom(compiled, beat);
    if (!made) return;
    edit((d) => {
      const b = d.beats.find((x) => x.id === beat.id);
      if (b) setPoses(b, made);
    });
    useView.getState().set({ pose: made[0].id });
    toast(`${made.length} key poses hold the whole beat now. Undo brings the old motion back.`, "success");
  };
  return (
    <Button size="sm" className="mt-1.5 w-full" onClick={go}>
      {beat.free ? "Simplify to key poses" : "Turn into key poses"}
    </Button>
  );
}

export function PosePanel({ beat, actions }: { beat: Beat; actions?: React.ReactNode }) {
  const { compiled, doc, project, aspect, edit, live, commit, show } = useEditorApi();
  const { pose, layer, handle, set } = useView();
  const [busy, setBusy] = useState("");
  const [words, setWords] = useState("");
  const poses = beat.poses ?? [];
  const times = poseTimes(beat);
  const i = Math.max(-1, poses.findIndex((k) => k.id === pose));
  const key = poses[i];
  const change = (fn: (k: BodyKey, b: Beat) => void) =>
    edit((d) => {
      const b = d.beats.find((x) => x.id === beat.id);
      const k = b?.poses?.find((x) => x.id === pose);
      if (b && k) fn(k, b);
    });
  const slide = (fn: (k: BodyKey, v: number) => void) => (v: number) =>
    live((d) => {
      const k = d.beats.find((x) => x.id === beat.id)?.poses?.find((x) => x.id === pose);
      if (k) fn(k, v);
    });
  const open = (n: number) => {
    usePlayer.getState().play(false);
    usePlayer.getState().seek(beat.start + times[n].t);
    set({ pose: poses[n].id });
  };
  const add = () => {
    const t = usePlayer.getState().t - beat.start;
    if (t <= 0 || t > phases(beat).dur) return toast("Put the playhead inside the beat, where the new pose should be.");
    const next = addPose(compiled, beat, t);
    if (!next) return toast("There is a pose at this moment already.");
    edit((d) => {
      const b = d.beats.find((x) => x.id === beat.id);
      if (b) b.poses = next;
    });
    set({ pose: next.find((k) => !poses.some((p) => p.id === k.id))!.id });
  };
  const redraw = async () => {
    if (!key) return;
    setBusy("Redrawing");
    try {
      const r = await redrawPose(doc, beat, key.id, words, { aspect, env: placeWithSet(project.environments.find((e) => e.id === doc.envId)), show, step: setBusy });
      if (!r.beat) return toast(`${r.problem ?? "That pose could not be drawn"}.`, "error");
      await saveVersion(project.id, "Before redrawing a pose");
      edit((d) => {
        const n = d.beats.findIndex((x) => x.id === beat.id);
        if (n >= 0) d.beats[n] = r.beat!;
      });
      setWords("");
    } finally {
      setBusy("");
    }
  };
  const shoulders = key?.shoulders ?? { L: [0, 0] as Shoulder, R: [0, 0] as Shoulder };
  const cm = (v: number) => `${Math.round(v * 100 * (originOf(compiled, beat)?.height ?? 1.7))} cm`;
  const end = isEnd(handle) ? handle : null;
  const joint = handle && handle in JOINT_LABEL ? (handle as Joint) : null;
  return (
    <Section title="Key poses" actions={actions}>
      <ol className="space-y-1">
        {poses.map((k, n) => (
          <li key={k.id}>
            <button onClick={() => open(n)} aria-current={k.id === pose} className={cn("flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold", k.id === pose ? "bg-brand-100 text-brand-900" : "bg-muted hover:bg-brand-50")}>
              <span className="w-4 text-[11px] text-foreground/60">{n + 1}</span>
              <span className="min-w-0 flex-1 truncate">{k.name}</span>
              <span className="text-[11px] text-foreground/60">{times[n].t.toFixed(2)}s</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex gap-1">
        <Button size="sm" variant="ghost" onClick={add}>
          <Plus weight="bold" /> Pose here
        </Button>
        {beat.free ? (
          <Button size="sm" variant="ghost" onClick={() => edit((d) => void delete d.beats.find((x) => x.id === beat.id)!.free)}>
            Drop hand-drawn arcs
          </Button>
        ) : null}
      </div>
      {!key ? (
        <p className="mt-1 text-[11px] leading-snug text-muted-foreground">Open a pose to change it. These few drawings are the whole beat: the frames between them are worked out.</p>
      ) : (
        <div className="mt-2 border-t border-border pt-2.5">
          <input key={key.id} aria-label="Pose name" defaultValue={key.name} maxLength={40} onBlur={(e) => e.target.value.trim() && e.target.value !== key.name && change((k) => void (k.name = e.target.value.trim()))} className="mb-2 h-8 w-full rounded-lg border border-border px-2.5 text-xs font-semibold outline-none focus:border-brand-400" />
          <p className="mb-1 text-xs font-medium text-foreground/75">Travel into this pose</p>
          <EasePicker value={key.ease} onChange={(e) => change((k) => void (k.ease = e))} />
          <Slide label="Hold" value={key.hold} min={0} max={3} unit="s" onLive={slide((k, v) => void (k.hold = v))} onDone={commit} />
          <Slide label="Squash, stretch" value={key.stretch ?? 0} min={-1} max={1} format={(v) => (Math.abs(v) < 0.04 ? "0" : `${v > 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}`)} onLive={slide((k, v) => void (k.stretch = v))} onDone={commit} />
          {!layer || layer === "body" ? (
            <>
              <Slide label="Turn body" value={key.turn ?? 0} min={-180} max={180} step={5} format={(v) => `${v}°`} onLive={slide((k, v) => void (k.turn = v))} onDone={commit} />
              <Slide label="Twist chest" value={key.twist ?? 0} min={-60} max={60} step={1} format={(v) => `${v}°`} onLive={slide((k, v) => void (k.twist = v))} onDone={commit} />
              <Slide label="Turn head" value={key.look?.[0] ?? 0} min={-90} max={90} step={1} format={(v) => `${v}°`} onLive={slide((k, v) => void (k.look = [v, k.look?.[1] ?? 0]))} onDone={commit} />
              <Slide label="Nod head" value={key.look?.[1] ?? 0} min={-45} max={45} step={1} format={(v) => (v > 0 ? `${v}° down` : `${-v}° up`)} onLive={slide((k, v) => void (k.look = [k.look?.[0] ?? 0, v]))} onDone={commit} />
              {(["L", "R"] as const).map((s) => (
                <Slide key={s} label={s === "L" ? "L shoulder" : "R shoulder"} value={shoulders[s][0]} min={-0.05} max={0.09} step={0.002} format={(v) => (Math.abs(v) < 0.003 ? "Rests" : cm(v))} onLive={slide((k, v) => void (k.shoulders = { ...(k.shoulders ?? { L: [0, 0], R: [0, 0] }), [s]: [v, k.shoulders?.[s][1] ?? 0] }))} onDone={commit} />
              ))}
              <Slide label="Shoulders in" value={(shoulders.L[1] + shoulders.R[1]) / 2} min={-0.07} max={0.09} step={0.002} format={(v) => (v > 0.003 ? "Hunched" : v < -0.003 ? "Open" : "Rests")} onLive={slide((k, v) => void (k.shoulders = { L: [k.shoulders?.L[0] ?? 0, v], R: [k.shoulders?.R[0] ?? 0, v] }))} onDone={commit} />
            </>
          ) : null}
          {layer === "ends" && end
            ? (["Turn", "Tip", "Roll"] as const).map((n, a) => (
                <Slide key={n} label={n} value={key.turns?.[end]?.[a] ?? 0} min={-120} max={120} step={5} format={(v) => `${v}°`} onLive={slide((k, v) => {
                  const now = [...(k.turns?.[end] ?? [0, 0, 0])] as [number, number, number];
                  now[a] = v;
                  k.turns = { ...k.turns, [end]: now };
                })} onDone={commit} />
              ))
            : null}
          {layer === "ends" && !end ? <p className="py-1 text-[11px] text-muted-foreground">Pick a hand or a foot on the stage to turn it.</p> : null}
          {layer === "bends" ? (
            joint && key.bends?.[joint] ? (
              <Button size="sm" variant="ghost" onClick={() => change((k) => void (k.bends = Object.fromEntries(Object.entries(k.bends ?? {}).filter(([x]) => x !== joint))))}>
                Let the {JOINT_LABEL[joint].toLowerCase()} find its own bend
              </Button>
            ) : (
              <p className="py-1 text-[11px] leading-snug text-muted-foreground">Pull an elbow or a knee round. The hand or foot stays where it is.</p>
            )
          ) : null}
          <fieldset className="mt-1.5">
            <legend className="mb-1 text-xs font-medium text-foreground/75">Rests on something</legend>
            <div className="flex flex-wrap gap-1">
              {CONTACTS.map((b) => {
                const on = !!key.contacts?.includes(b);
                return (
                  <button key={b} aria-pressed={on} onClick={() => change((k) => void (k.contacts = on ? k.contacts?.filter((x) => x !== b) : [...(k.contacts ?? []), b]))} className={cn("h-7 rounded-lg px-2 text-[11px] font-semibold", on ? "bg-brand-700 text-white" : "bg-muted hover:bg-brand-100")}>
                    {BALL_LABEL[b]}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-2.5">
            <Words label="How to redraw this pose" rows={2} value={words} placeholder="Redraw it: chin higher, one shoulder up" onDone={setWords} />
            <Button size="sm" className="mt-1.5 w-full" disabled={!!busy} onClick={redraw}>
              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />} {busy ? `${busy}…` : "Redraw only this pose"}
            </Button>
          </div>
          <div className="mt-1.5 flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => change((k) => void Object.assign(k, mirrorPose(k)))}>
              <ArrowsLeftRight weight="bold" /> Mirror
            </Button>
            <Button size="sm" variant="ghost" onClick={() => {
              const id = uid("k");
              const room = (poses[i + 1]?.t ?? 1.1) - key.t;
              if (room * beat.dur < 0.1) return toast("There is no room after this pose. Move the next one first.");
              edit((d) => {
                const b = d.beats.find((x) => x.id === beat.id);
                b?.poses?.splice(i + 1, 0, { ...structuredClone(key), id, name: `${key.name} again`.slice(0, 40), t: Math.min(1, key.t + room / 2) });
              });
              set({ pose: id });
            }}>
              <Copy weight="bold" /> Copy
            </Button>
            <Button size="sm" variant="ghost" disabled={poses.length < 2} onClick={() => (edit((d) => {
              const b = d.beats.find((x) => x.id === beat.id);
              if (b?.poses) b.poses = b.poses.filter((k) => k.id !== key.id);
            }), set({ pose: null, handle: null }))}>
              <Trash weight="bold" /> Delete
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

export function EasePicker({ value, onChange }: { value: (typeof SPACINGS)[number]; onChange: (s: (typeof SPACINGS)[number]) => void }) {
  return (
    <>
      <div className="grid grid-cols-5 gap-1.5">
        {SPACINGS.map((s) => (
          <button key={s} onClick={() => onChange(s)} aria-pressed={value === s} aria-label={SPACING_LABEL[s]} title={SPACING_LABEL[s]} className={cn("rounded-lg border-2 p-1", value === s ? "border-brand-500 bg-brand-50" : "border-transparent bg-muted hover:bg-brand-50")}>
            <SpacingIcon kind={s} />
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground">{SPACING_LABEL[value]}. Each dot is one frame later.</p>
    </>
  );
}
