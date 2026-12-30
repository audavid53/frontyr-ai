"use client";
// The floating prompt. One line of words makes new beats, or changes what is selected. Beside it, a few round icons
// for what is selected; each opens the prompt with its own options.
import { useEffect, useRef, useState } from "react";
import { ArrowBendUpRight, Barbell, CaretDown, CircleNotch, FrameCorners, HandPointing, Lightning, MagicWand, PersonArmsSpread, PersonSimpleRun, SlidersHorizontal, Smiley, SpeakerHigh, VideoCamera, X, type Icon } from "@phosphor-icons/react";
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
import { INTENTS, type AnimDoc, type AnimElement, type Beat } from "@/lib/beats/types";
import { saveVersion } from "@/lib/store";
import { cn } from "@/lib/utils";
import { placeWithSet } from "@/lib/world/look";
import { ModelPicker } from "@/components/film/models";
import { Round, wash } from "@/components/film/look";
import { BodySliders, SoundFields } from "@/components/film/sound-fields";
import { RIG_STAGE_LABEL } from "@/lib/beats/rig";
import { shotFrom } from "@/lib/beats/shot-words";
import { CameraMovePanel } from "./camera-panel";
import { Framing } from "./inspector";
import { addByHand, ReadyPoses } from "./rig-stage";
import { rewriteBeat, writeBeats } from "./generate";
import { useEditorApi, usePlayer, useView, type Tool } from "./state";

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

/** A round button at the bottom of the screen. With something selected it offers what can be done with it. */
export function PromptDock() {
  const { doc, project, compiled, edit, aspect, show } = useEditorApi();
  const tool = useView((s) => s.tool);
  const set = useView((s) => s.set);
  const [styles, setStyles] = useState(false);
  const sel = useView((s) => s.sel);
  const ask = useView((s) => s.ask);
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const shot = sel?.kind === "shot" ? doc.shots.find((s) => s.id === sel.id) : undefined;
  const chars = doc.elements.filter((e) => e.kind === "character");
  const target = doc.elements.find((e) => e.id === (sel?.kind === "element" ? sel.id : beat?.el)) ?? chars[0] ?? doc.elements[0];
  const [typed, setTyped] = useState<{ for: string; text: string }>({ for: "", text: "" });
  const [busy, setBusy] = useState("");
  const [guide, setGuide] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  // Each beat has its own words in the box; what was typed for something else is not carried over.
  const key = beat?.id ?? shot?.id ?? "";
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
  const frame = (words: string) => {
    if (!shot) return;
    const to = shotFrom(words, shot);
    if (!to) return toast("Say a size, a place in the picture or a camera move, such as: wide, on a third, push in.", "error");
    if (to.rule !== "free") Object.assign(to, { camera: compose(compiled, to, aspect), cameraEnd: undefined });
    edit((d) => void (d.shots = d.shots.map((x) => (x.id === shot.id ? to : x))));
    setTyped({ for: "", text: "" });
    playFrom(shot.start);
  };
  const next = () => {
    if (!beat) return;
    usePlayer.getState().play(false);
    usePlayer.getState().seek(beat.start + beat.dur - (beat.rig ? beat.settle.secs * 0.5 : 0));
    set({ sel: { kind: "element", id: beat.el }, tool: "say" });
  };
  // Opened to be typed in.
  useEffect(() => {
    if (tool === "say") input.current?.focus();
  }, [tool, key]);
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

  const go = () => (shot ? frame(text) : beat ? change(text) : create(text));
  const prop = target?.kind === "prop";
  const moves = MOVES.filter((m) => (m.region === "prop") === !!prop);
  const quick = prop ? moves : QUICK.map(moveOf);
  const chip = "h-8 shrink-0 rounded-full border border-border bg-white px-3 text-xs font-semibold hover:border-brand-400 active:scale-95";
  const alter = (fn: (b: Beat) => void) =>
    edit((d) => {
      const b = d.beats.find((x) => x.id === beat?.id);
      if (b) fn(b);
    });
  const person = beat ? doc.elements.find((e) => e.id === beat.el)?.kind === "character" : false;
  const el = sel?.kind === "element" ? doc.elements.find((e) => e.id === sel.id) : undefined;
  const clip = sel?.kind === "audio" ? doc.audio?.find((a) => a.id === sel.id) : undefined;
  const flip = (t: Tool) => set({ tool: tool === t ? null : t });

  /** What can be done with what is selected. */
  const tools: Entry[] = beat
    ? [
        ...(person && beat.rig && compiled.rigs.has(beat.id) ? [{ id: "poses", label: "Poses", icon: PersonArmsSpread, color: "#4b7fd6", run: () => set({ tool: tool === "poses" ? null : "poses", editing: true, tab: useView.getState().tab ?? "end", layer: null, look: "body" }) } as Entry] : []),
        { id: "feel", label: "Feel", icon: Lightning, color: "#ff9f1c" },
        ...(person ? [{ id: "mood", label: "Mood", icon: Smiley, color: "#f25ca2" } as Entry] : []),
        { label: "Next", icon: ArrowBendUpRight, color: "#16b8a6", run: next },
      ]
    : el?.kind === "character"
      ? [
          { label: "New beat", icon: HandPointing, color: "#4b7fd6", run: () => addByHand({ doc, edit }, el.id, now()) },
          { id: "moves", label: "Moves", icon: PersonSimpleRun, color: "#ff7a59" },
          { id: "body", label: "Body", icon: Barbell, color: "#8b6cf6" },
        ]
      : el
        ? [{ id: "moves", label: "Moves", icon: PersonSimpleRun, color: "#ff7a59" }]
        : shot
          ? [
              { id: "frame", label: "Framing", icon: FrameCorners, color: "#ff9f1c" },
              { id: "camera", label: "Camera", icon: VideoCamera, color: "#3ba7f5" },
            ]
          : clip
            ? [{ id: "sound", label: "Sound", icon: SpeakerHigh, color: "#f25ca2" }]
            : [];
  const what = beat?.label ?? el?.name ?? shot?.name ?? clip?.text;
  const card = tool && (tool === "say" || tools.some((t) => t.id === tool));
  return (
    <div data-dock className="pointer-events-none absolute inset-x-0 bottom-3 z-[38] flex flex-col items-center gap-2 px-2">
      {card ? (
        <section aria-label="Prompt" className="pointer-events-auto max-h-[56dvh] w-full max-w-[640px] overflow-y-auto rounded-[26px] bg-white p-2.5 shadow-dock ring-1 ring-black/10">
          {what ? (
            <div className="flex items-center gap-1 px-2 pb-1 text-[11px] font-bold">
              <span className="min-w-0 flex-1 truncate">{beat || shot ? "Changing" : "For"}: {what}</span>
              <button aria-label="Close" onClick={() => set({ tool: null })} className="grid size-6 place-items-center rounded-md hover:bg-black/5">
                <X weight="bold" className="size-3" />
              </button>
            </div>
          ) : null}
          {tool === "sound" ? null : (
            <div className="flex items-end gap-1.5 rounded-2xl border-2 border-border bg-white p-1 focus-within:border-brand-500">
              {!beat && !shot && doc.elements.length > 1 ? (
                <select aria-label="Who" value={target?.id ?? ""} onChange={(e) => set({ sel: { kind: "element", id: e.target.value }, tool: "say" })} className="h-9 max-w-28 shrink-0 rounded-xl bg-muted px-2 text-xs font-bold outline-none">
                  {doc.elements.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <textarea
                ref={input}
                aria-label={shot ? "Change this shot" : beat ? "Change this beat" : "What happens?"}
                rows={1}
                maxLength={2000}
                value={text}
                disabled={!!busy}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") return set({ tool: null });
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void go();
                }}
                placeholder={shot ? "Close-up on a third, push in slowly" : beat ? "Say it another way, or: bigger, snappier, heavier" : "What happens? She jumps over the crate, then waves"}
                className="field-sizing-content max-h-24 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground"
              />
              <Button variant="primary" size="sm" className="h-9 shrink-0 px-4" disabled={!!busy} onClick={go}>
                {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />}
                <span className={cn(!busy && "hidden sm:inline")}>{busy ? `${busy}…` : shot ? "Change" : beat ? "Redo" : "Generate"}</span>
              </Button>
            </div>
          )}
          <div className="px-1 pt-2">
            {tool === "poses" ? <PoseTools beat={beat!} /> : null}
            {tool === "feel" && beat ? (
              <div className="flex flex-wrap gap-1.5" aria-label="Quick changes">
                {NUDGES.map((n) => (
                  <button key={n} className={chip} onClick={() => press([n])}>
                    {n[0].toUpperCase() + n.slice(1)}
                  </button>
                ))}
              </div>
            ) : null}
            {tool === "mood" && beat ? (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mood">
                {INTENTS.map((i) => (
                  <button key={i} role="radio" aria-checked={beat.intent === i} className={cn(chip, beat.intent === i && "border-foreground bg-foreground text-white")} onClick={() => (alter((b) => ((b.intent = i), (b.feeling ||= 0.7))), playFrom(beat.start - 0.1))}>
                    {i[0].toUpperCase() + i.slice(1)}
                  </button>
                ))}
              </div>
            ) : null}
            {tool === "moves" ? (prop ? (
              <div className="flex flex-wrap gap-1.5">{moves.map((m) => <button key={m.id} title={m.words.action} className={chip} onClick={() => add(m.id)}>{m.label}</button>)}</div>
            ) : (["Travel", "Body", "Arms and head", "Speech"] as const).map((g) => (
              <div key={g} className="mb-2.5 last:mb-0">
                <p className="mb-1 text-[11px] font-semibold text-muted-foreground">{g}</p>
                <div className="flex flex-wrap gap-1.5">
                  {moves.filter((m) => m.group === g).map((m) => (
                    <button key={m.id} title={m.words.action} className={chip} onClick={() => add(m.id)}>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            ))) : null}
            {tool === "body" && el ? <BodySliders el={el} /> : null}
            {tool === "frame" && shot ? <Framing shot={shot} row /> : null}
            {tool === "camera" && shot ? <CameraMovePanel shot={shot} row /> : null}
            {tool === "sound" && clip ? <SoundFields key={clip.id} clip={clip} /> : null}
            {tool === "say" && !shot ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="no-scrollbar flex min-w-40 flex-1 gap-1.5 overflow-x-auto" aria-label={beat ? "Quick changes" : "Quick moves"}>
                  {beat
                    ? NUDGES.map((n) => <button key={n} className={chip} onClick={() => press([n])}>{n[0].toUpperCase() + n.slice(1)}</button>)
                    : quick.map((m) => <button key={m.id} title={m.words.action} className={chip} onClick={() => add(m.id)}>{m.label}</button>)}
                </div>
                <ModelPicker />
                <button onClick={() => setStyles(!styles)} aria-expanded={styles} className="flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-xs font-semibold hover:bg-black/10">
                  {STYLE_NOTES.find((s) => s.id === doc.style)?.label.split(" ")[0]} <CaretDown weight="bold" className="size-3" />
                </button>
                {styles ? (
                  <div className="basis-full">
                    {STYLE_NOTES.map((s) => (
                      <button key={s.id} aria-pressed={doc.style === s.id} onClick={() => (edit((d) => void (d.style = s.id)), setStyles(false), playFrom(beat ? beat.start : 0))} className={cn("mb-1 block w-full rounded-xl px-3 py-2 text-left", doc.style === s.id ? "bg-brand-100" : "hover:bg-black/5")}>
                        <span className="block text-[13px] font-bold">{s.label}</span>
                        <span className="block text-xs leading-snug text-muted-foreground">{s.blurb}</span>
                      </button>
                    ))}
                    <button onClick={() => setGuide(true)} className="w-full rounded-xl px-3 py-2 text-left text-[13px] font-bold text-brand-800 hover:bg-black/5">
                      What guides the motion
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      <div role="toolbar" aria-label="Prompt and tools" className={cn("pointer-events-auto flex items-center gap-1 rounded-full bg-white p-1.5 shadow-dock ring-1 ring-black/10", tools.length && "pr-2")}>
        <button aria-label={busy ? busy : "Prompt"} aria-expanded={tool === "say"} title="Say what happens" onClick={() => flip("say")} className={cn("grid size-12 shrink-0 place-items-center rounded-full bg-brand-gradient text-white shadow-md transition active:scale-95", tool === "say" && "ring-[3px] ring-brand-300")}>
          {busy ? <CircleNotch weight="bold" className="size-6 animate-spin" /> : <MagicWand weight="fill" className="size-6" />}
        </button>
        {tools.map((t) => (
          <button key={t.label} aria-pressed={t.id ? tool === t.id : undefined} onClick={t.run ?? (() => flip(t.id!))} className="flex w-[54px] flex-col items-center gap-0.5 rounded-2xl py-1 text-[10.5px] font-bold transition active:scale-95 hover:bg-black/5" style={t.id && tool === t.id ? { background: wash(t.color, 24) } : undefined}>
            <Round icon={t.icon} color={t.color} />
            <span className="max-w-full truncate">{t.label}</span>
          </button>
        ))}
        {sel ? (
          <button onClick={() => set({ tune: true })} className="flex w-[54px] flex-col items-center gap-0.5 rounded-2xl py-1 text-[10.5px] font-bold hover:bg-black/5 lg:hidden">
            <Round icon={SlidersHorizontal} color="#4a7a17" />
            Adjust
          </button>
        ) : null}
      </div>
      {guide ? <div className="pointer-events-auto"><Guide onClose={() => setGuide(false)} /></div> : null}
    </div>
  );
}

type Entry = { label: string; icon: Icon; color: string } & ({ id: Tool; run?: () => void } | { id?: undefined; run: () => void });

/** Which drawing, and a shelf of ready poses for it. The handles on the stage do the rest. */
function PoseTools({ beat }: { beat: Beat }) {
  const tab = useView((s) => s.tab) ?? "end";
  if (!beat.rig) return null;
  return (
    <>
      <div role="radiogroup" aria-label="Which pose" className="mb-2 flex gap-1 rounded-full bg-muted p-1">
        {(["start", "windup", "action", "end"] as const).map((x) => (
          <button key={x} role="radio" aria-checked={tab === x} onClick={() => useView.getState().set({ tab: x })} className={cn("h-7 flex-1 rounded-full text-xs font-bold", tab === x ? "bg-white shadow-sm" : "text-foreground/65")}>
            {x === "start" ? "First pose" : x === "end" ? "Last pose" : RIG_STAGE_LABEL[x]}
          </button>
        ))}
      </div>
      <ReadyPoses tab={tab} row />
      <p className="mt-1.5 px-1 text-[11px] leading-snug text-muted-foreground">Pick one to start from, or pull the handles on the stage. The physics works out everything between.</p>
    </>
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
