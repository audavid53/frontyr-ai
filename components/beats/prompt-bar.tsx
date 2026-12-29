"use client";
// Say it, get it. One line of words makes new beats, or changes the beat that is selected. Under it, the moves and
// changes people ask for most, one press each.
import { useEffect, useRef, useState } from "react";
import { CaretDown, CircleNotch, DotsThree, MagicWand, Plus, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { castFor } from "@/lib/beats/cast";
import { compose } from "@/lib/beats/compose";
import { retime } from "@/lib/beats/actions";
import { actOut, suggestAll } from "@/lib/beats/direct";
import { compile } from "@/lib/beats/engine";
import { LIBRARY } from "@/lib/beats/library";
import { coverBeats, makeBeat, makeShot } from "@/lib/beats/make";
import { MOVES, moveOf } from "@/lib/beats/moves";
import { nudge, NUDGES, nudgesIn, reTimes, type Nudge } from "@/lib/beats/rig-edit";
import { PRINCIPLES, STYLE_NOTES } from "@/lib/beats/skill";
import type { AnimDoc, AnimElement } from "@/lib/beats/types";
import { saveVersion } from "@/lib/store";
import { cn } from "@/lib/utils";
import { placeWithSet } from "@/lib/world/look";
import { ModelPicker } from "@/components/film/models";
import { Popover } from "./fields";
import { rewriteBeat, writeBeats } from "./generate";
import { useEditorApi, usePlayer, useView } from "./state";

const QUICK = ["walk", "run", "jump", "flip", "punch", "kick", "throw", "dodge", "sit", "wave", "talk", "fall"];
/** That there is no key is worth saying once. */
let told = false;
const now = () => Math.round(usePlayer.getState().t * 24) / 24;
const playFrom = (t: number) => (usePlayer.getState().seek(Math.max(0, t)), usePlayer.getState().play(true));

/** Put new elements on stage. The first character brings a camera, so there is a picture from the start. */
export function bring(d: AnimDoc, els: AnimElement[], aspect: number) {
  d.elements.push(...els);
  const lead = els.find((e) => e.kind === "character");
  if (d.shots.length || !lead) return;
  const s = makeShot(d, 0, 6, [lead.id], { rule: "centre", size: "wide", follow: 1 });
  s.camera = compose(compile(d), s, aspect);
  d.shots.push(s);
}

export function PromptBar() {
  const { doc, project, edit, aspect, show } = useEditorApi();
  const sel = useView((s) => s.sel);
  const ask = useView((s) => s.ask);
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const chars = doc.elements.filter((e) => e.kind === "character");
  const target = doc.elements.find((e) => e.id === (sel?.kind === "element" ? sel.id : beat?.el)) ?? chars[0] ?? doc.elements[0];
  const [typed, setTyped] = useState<{ for: string; text: string }>({ for: "", text: "" });
  const [busy, setBusy] = useState("");
  const [guide, setGuide] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  // Each beat has its own words in the box; what was typed for something else is not carried over.
  const key = beat?.id ?? "";
  const text = typed.for === key ? typed.text : (beat?.text ?? "");
  const setText = (v: string) => setTyped({ for: key, text: v });
  const stage = { aspect, env: placeWithSet(project.environments.find((e) => e.id === doc.envId)), show, step: setBusy };

  const create = async (words: string) => {
    if (words.trim().length < 3) return toast("Say what happens first.", "error");
    setBusy("Generating");
    try {
      const cast = castFor(words, doc);
      const base = structuredClone(doc);
      if (cast.length) bring(base, cast, aspect);
      const who = target && target.kind === "character" ? target : (base.elements.find((e) => e.kind === "character") ?? base.elements[0]);
      const start = now();
      if (cast.length) show(base);
      const r = await writeBeats(base, words, who.id, start, stage);
      if (!r.beats.length) return toast("No action found in those words. Try a verb such as jumps, sits, runs or waves.", "error");
      await saveVersion(project.id, "Before generating beats");
      edit((d) => {
        if (cast.length) bring(d, structuredClone(cast), aspect);
        d.beats.push(...r.beats);
        coverBeats(d);
      });
      // One new beat is opened and loops; several play through together.
      useView.getState().set({ sel: r.beats.length === 1 ? { kind: "beat", id: r.beats[0].id } : null, panel: null });
      setTyped({ for: "", text: "" });
      playFrom(start);
      toast(`${r.beats.length} ${r.beats.length === 1 ? "beat" : "beats"} added.${r.problem ? ` ${r.problem}, so the built-in reader wrote them.` : r.offline && !told ? " The built-in reader wrote them: add an OpenAI key for acting drawn for your scene." : ""}`, "success");
      told ||= r.offline;
    } finally {
      show(null);
      setBusy("");
    }
  };
  const press = (list: Nudge[]) => {
    if (!beat) return;
    edit((d) => {
      const i = d.beats.findIndex((x) => x.id === beat.id);
      if (i < 0) return;
      d.beats[i] = list.reduce(nudge, d.beats[i]);
      if (d.beats[i].rig && list.some(reTimes)) Object.assign(d, retime(d, [beat.id]));
    });
    useView.getState().set({ tab: null });
    playFrom(beat.start - 0.1);
  };
  const change = async (words: string) => {
    if (!beat) return;
    const small = nudgesIn(words);
    if (small) {
      press(small);
      return setTyped({ for: "", text: "" });
    }
    setBusy("Generating");
    try {
      const r = await rewriteBeat(doc, beat, words.trim() || beat.label, stage);
      if (!r.beat) return toast("No action found in those words. Try a verb such as jumps, sits or runs, or say bigger, snappier, heavier.", "error");
      await saveVersion(project.id, "Before regenerating a beat");
      edit((d) => {
        const i = d.beats.findIndex((x) => x.id === beat.id);
        if (i < 0) return;
        d.beats[i] = r.beat!;
        d.beats.push(...r.extra);
        coverBeats(d);
      });
      if (r.problem) toast(`${r.problem}. The built-in reader wrote this beat.`);
      setTyped({ for: "", text: "" });
      playFrom(beat.start - 0.1);
    } finally {
      setBusy("");
    }
  };
  const add = (id: string) => {
    if (!target) return create(`the hero ${moveOf(id).verbs[0] ?? id}s`);
    const start = beat ? beat.start + beat.dur - (beat.rig ? beat.settle.secs * 0.5 : 0) : now();
    const made = actOut(doc, [suggestAll(makeBeat(target.id, id, start), target)]);
    const main = made.find((b) => b.rig) ?? made[0];
    if (id === "jump" && !main.rig && !main.turn) main.turn = 90;
    edit((d) => {
      d.beats.push(...made);
      coverBeats(d);
    });
    useView.getState().set({ sel: { kind: "beat", id: main.id }, panel: null });
    playFrom(made[0].start - 0.05);
  };
  const next = () => {
    if (!beat) return;
    usePlayer.getState().play(false);
    usePlayer.getState().seek(beat.start + beat.dur - (beat.rig ? beat.settle.secs * 0.5 : 0));
    useView.getState().set({ sel: null });
    input.current?.focus();
  };
  // Words from the start page are generated as soon as the stage is there.
  const waiting = useRef(create);
  useEffect(() => void (waiting.current = create));
  useEffect(() => {
    if (!ask) return;
    const id = setTimeout(() => {
      useView.getState().set({ ask: null });
      void waiting.current(ask);
    }, 300);
    return () => clearTimeout(id);
  }, [ask]);

  const go = () => (beat ? change(text) : create(text));
  const prop = target?.kind === "prop";
  const moves = MOVES.filter((m) => (m.region === "prop") === !!prop);
  const quick = prop ? moves : QUICK.map(moveOf);
  const chip = "h-8 shrink-0 rounded-full border border-border bg-white px-3 text-xs font-semibold hover:border-brand-400 active:scale-95";
  return (
    <div className="shrink-0 border-t border-border bg-white px-3 pb-2 pt-2.5">
      <div className="mx-auto max-w-[860px]">
        <div className={cn("rounded-2xl border-2 bg-white p-1.5 focus-within:border-brand-500", beat ? "border-foreground/70" : "border-border")}>
          {beat ? (
            <div className="flex items-center gap-1 px-2 pt-0.5 text-[11px] font-bold">
              <span className="min-w-0 flex-1 truncate">Changing: {beat.label}</span>
              <button onClick={() => useView.getState().set({ tune: true })} className="h-6 rounded-md px-1.5 text-brand-800 hover:bg-black/5 lg:hidden">
                Adjust
              </button>
              <button onClick={next} className="flex h-6 items-center gap-1 rounded-md px-1.5 text-brand-800 hover:bg-black/5">
                <Plus weight="bold" className="size-3" /> What happens next
              </button>
              <button aria-label="Stop changing this beat" onClick={() => useView.getState().set({ sel: null, ball: null })} className="grid size-6 place-items-center rounded-md hover:bg-black/5">
                <X weight="bold" className="size-3" />
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-1.5">
            {!beat && doc.elements.length > 1 ? (
              <select aria-label="Who" value={target?.id ?? ""} onChange={(e) => useView.getState().set({ sel: { kind: "element", id: e.target.value } })} className="h-9 max-w-28 shrink-0 rounded-xl bg-muted px-2 text-xs font-bold outline-none">
                {doc.elements.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            ) : null}
            <textarea
              ref={input}
              aria-label={beat ? "Change this beat" : "What happens?"}
              rows={1}
              maxLength={2000}
              value={text}
              disabled={!!busy}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                void go();
              }}
              placeholder={beat ? "Say it another way, or: bigger, snappier, heavier" : "What happens? She jumps over the crate, then waves"}
              className="field-sizing-content max-h-24 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground"
            />
            <Button variant="primary" size="sm" className="h-9 shrink-0 px-4" disabled={!!busy} onClick={go}>
              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />}
              <span className={cn(!busy && "hidden sm:inline")}>{busy ? `${busy}…` : beat ? "Redo" : "Generate"}</span>
            </Button>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto" aria-label={beat ? "Quick changes" : "Quick moves"}>
            {beat
              ? NUDGES.map((n) => (
                  <button key={n} className={chip} onClick={() => press([n])}>
                    {n[0].toUpperCase() + n.slice(1)}
                  </button>
                ))
              : quick.map((m) => (
                  <button key={m.id} title={m.words.action} className={chip} onClick={() => add(m.id)}>
                    {m.label}
                  </button>
                ))}
          </div>
          {prop ? null : (
            <Popover
              label="All moves"
              up
              button={<><DotsThree weight="bold" className="size-4" /> <span className="hidden sm:inline">{beat ? "Add a move" : "All moves"}</span></>}
              className="w-[min(92vw,420px)]"
            >
              {(close) =>
                (["Travel", "Body", "Arms and head", "Speech"] as const).map((g) => (
                  <div key={g} className="mb-3 last:mb-0">
                    <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{g}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {moves.filter((m) => m.group === g).map((m) => (
                        <button key={m.id} title={m.words.action} className={chip} onClick={() => (close(), add(m.id))}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              }
            </Popover>
          )}
          <ModelPicker />
          <Popover label="Animation style" up button={<><span className="text-muted-foreground max-sm:hidden">Style</span> {STYLE_NOTES.find((s) => s.id === doc.style)?.label.split(" ")[0]} <CaretDown weight="bold" className="size-3" /></>} className="w-72">
            {(close) => (
              <>
                {STYLE_NOTES.map((s) => (
                  <button key={s.id} aria-pressed={doc.style === s.id} onClick={() => (edit((d) => void (d.style = s.id)), close(), playFrom(beat ? beat.start : 0))} className={cn("mb-1 block w-full rounded-xl px-3 py-2 text-left", doc.style === s.id ? "bg-brand-100" : "hover:bg-black/5")}>
                    <span className="block text-[13px] font-bold">{s.label}</span>
                    <span className="block text-xs leading-snug text-muted-foreground">{s.blurb}</span>
                  </button>
                ))}
                <button onClick={() => (close(), setGuide(true))} className="w-full rounded-xl px-3 py-2 text-left text-[13px] font-bold text-brand-800 hover:bg-black/5">
                  What guides the motion
                </button>
              </>
            )}
          </Popover>
        </div>
      </div>
      {guide ? <Guide onClose={() => setGuide(false)} /> : null}
    </div>
  );
}

function Guide({ onClose }: { onClose: () => void }) {
  const { doc, edit } = useEditorApi();
  return (
    <Sheet open onClose={onClose} title="What guides the motion">
      <div className="space-y-6 pb-3">
        <dl className="space-y-3">
          {PRINCIPLES.map((p) => (
            <div key={p.title}>
              <dt className="text-sm font-bold">{p.title}</dt>
              <dd className="text-sm leading-relaxed text-foreground/75">{p.text}</dd>
            </div>
          ))}
        </dl>
        <section>
          <h3 className="text-sm font-bold">References</h3>
          <p className="mb-2 text-sm text-muted-foreground">Numbers and lessons from measured motion. The closest ones are shown to the AI so it learns the build, never the moves. Save your own from any beat, under Fine-tune.</p>
          <ul className="space-y-2">
            {[...(doc.references ?? []), ...LIBRARY].map((r) => (
              <li key={r.id} className="flex items-start gap-2">
                <details className="min-w-0 flex-1 text-xs leading-snug">
                  <summary className="cursor-pointer font-bold">{r.name}</summary>
                  <p className="mt-0.5 text-foreground/75">
                    Ready {r.secs.ready.toFixed(2)} s, move {r.secs.move.toFixed(2)} s, rest {r.secs.rest.toFixed(2)} s. {r.lesson}
                  </p>
                </details>
                {doc.references?.includes(r) ? (
                  <button aria-label={`Remove ${r.name}`} onClick={() => edit((d) => void (d.references = d.references?.filter((x) => x.id !== r.id)))} className="grid size-6 place-items-center rounded-md hover:bg-black/5">
                    <X weight="bold" className="size-3" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
