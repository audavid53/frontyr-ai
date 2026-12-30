"use client";
// The right-hand side for a sound, for the place, and for the body of a character.
import { useState } from "react";
import { CircleNotch, Play, Sparkle, SpeakerHigh, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { VoiceDials, VoicePicker } from "@/components/studio/voice-picker";
import { Pick, Section, Slide, Words } from "@/components/beats/fields";
import { useEditorApi, useView } from "@/components/beats/state";
import { clipStart, docEnd, type AnimElement, type AudioClip } from "@/lib/beats/types";
import { foleyFor, groundOf, placeSound, soundClip, soundsOf } from "@/lib/film/sounds";
import { setBody, type Body } from "@/lib/film/film";
import { canDraft, startDrafts, stopDrafts, useDraftVoice } from "@/lib/draft-voice";
import { useProjects } from "@/lib/store";
import { useCredits } from "@/lib/use-credits";
import { mainPicture } from "@/lib/world";
import { canSpeak, lineCost } from "@/lib/voice-line";
import { cn } from "@/lib/utils";
import { recordAudio, speaksIn, voiceOf } from "./audio";
import { deep, SOUND_LOOK, wash } from "./look";
import { listen } from "./sound-track";

export function SoundFields({ clip: a }: { clip: AudioClip }) {
  const { doc, project, scene, edit, live, commit } = useEditorApi();
  const update = useProjects((s) => s.update);
  const credits = useCredits();
  const { prices } = credits;
  const [busy, setBusy] = useState(false);
  const change = (fn: (x: AudioClip) => void) => edit((d) => { const x = d.audio?.find((y) => y.id === a.id); if (x) fn(x); });
  const speaker = doc.elements.find((e) => e.id === a.who);
  const character = project.characters.find((c) => c.id === speaker?.refId);
  const voice = a.kind === "voice";
  const spoken = voice ? voiceOf(project, scene.id, a) : undefined;
  const audio = voice ? canSpeak(credits, spoken) : credits.audio;
  const cost = voice ? lineCost(prices, spoken) : (prices?.audioSfx ?? 2);
  const near = doc.beats.filter((b) => b.id === a.tie || Math.abs(b.start - clipStart(doc, a)) < 6).slice(0, 30);
  const name = (id: string) => doc.elements.find((e) => e.id === id)?.name ?? "";
  const english = voice && canDraft(speaksIn(project, scene.id)(a).language);
  const drafted = useDraftVoice((s) => s.state) === "ready" && english;
  const record = async () => {
    setBusy(true);
    try {
      await recordAudio(project.id, scene.id, [a.id], { step: () => {}, stopped: () => false });
    } catch (e) {
      toast(e instanceof Error ? e.message : "The sound could not be made.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Section title={voice ? "Line" : "What is heard"}>
        {a.kind === "music" ? <p className="text-[13px] font-semibold">{a.text}</p> : (
          <Words label={voice ? "Line" : "What is heard"} value={a.text} onDone={(v) => {
            if (!v.trim()) return;
            // The line lives on the beat, so the mouth and the script of the scene stay with it.
            if (voice && a.tie) return edit((d) => { const b = d.beats.find((x) => x.id === a.tie); if (b?.speech) b.speech.line = v.trim(); });
            change((x) => { x.text = v.trim(); x.url = undefined; x.auto = undefined; x.builtin = voice ? undefined : (foleyFor(v) ?? undefined); });
          }} />
        )}
        {voice ? <input aria-label="How it is said" placeholder="How it is said: whispering, out of breath" defaultValue={a.delivery ?? ""} maxLength={120} onBlur={(e) => e.target.value !== (a.delivery ?? "") && change((x) => { x.delivery = e.target.value; x.url = undefined; })} className="mt-2 h-9 w-full rounded-xl border border-border px-3 text-[13px] italic outline-none focus:border-brand-400" /> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void listen(doc, a, speaksIn(project, scene.id))}><Play weight="fill" /> Listen</Button>
          {a.kind === "music" ? null : (
            <Button size="sm" variant="primary" disabled={!audio || busy} onClick={record}>
              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {busy ? "Recording…" : `${a.url ? "Record again" : "Record"} ${cost ? ` · ${cost} credit${cost === 1 ? "" : "s"}` : ""}`}
            </Button>
          )}
        </div>
        <p className="mt-2 text-[11.5px] leading-snug text-muted-foreground">
          {a.url ? "This is the finished sound." : voice ? (drafted ? "A draft voice made on your device reads the line for now." : "Your browser reads the line for now.") : a.builtin || foleyFor(a.text) ? "A sound made by the app stands in for now." : a.kind === "music" ? "" : "Silent until it is recorded. The app has no stand-in for these words."}
          {!audio && a.kind !== "music" && !a.url ? " This voice or effect is not set up on the server yet." : ""}
        </p>
        {english && !a.url ? <DraftVoices /> : null}
      </Section>
      {voice && character ? (
        <Section title={`${character.name}'s voice`}>
          <VoicePicker value={voiceOf(project, scene.id, a)} color={character.color} onChange={(id) => update(project.id, (p) => {
            const c = p.characters.find((x) => x.id === character.id);
            if (c) c.elevenVoice = id;
            // Lines already recorded in the old voice have to be said again.
            for (const s of p.film?.scenes ?? []) for (const x of s.anim.audio ?? []) if (x.kind === "voice" && !x.voice && s.anim.elements.find((e) => e.id === x.who)?.refId === character.id) x.url = undefined;
          })} />
          <VoiceDials key={character.id} projectId={project.id} c={character} />
        </Section>
      ) : null}
      <Section title="Timing">
        {a.kind === "effect" ? (
          <Pick label="Moves with" value={a.tie ?? ""} options={[{ value: "", label: "Nothing, it stays put" }, ...near.map((b) => ({ value: b.id, label: `${name(b.el)}: ${b.label}` }))]} onChange={(v) => change((x) => {
            const t = clipStart(doc, a);
            x.tie = v || undefined;
            x.at = t - (doc.beats.find((b) => b.id === v)?.start ?? 0);
          })} />
        ) : null}
        {a.tie ? <p className="mb-1 text-[11.5px] leading-snug text-muted-foreground">Drag the action and this sound goes along. Drag the sound to move it against the action.</p> : null}
        <Slide label="Volume" value={a.volume} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onLive={(v) => live((d) => { const x = d.audio?.find((y) => y.id === a.id); if (x) x.volume = v; })} onDone={commit} />
        <Button size="sm" variant="ghost" className="mt-2 text-red-600" onClick={() => (edit((d) => void (d.audio = d.audio?.filter((x) => x.id !== a.id))), useView.getState().set({ sel: null }))}>
          <Trash weight="bold" /> Remove
        </Button>
      </Section>
    </>
  );
}

/** Turning the free draft voices on and off, for every line at once. */
function DraftVoices() {
  const { state, progress } = useDraftVoice();
  if (state === "loading")
    return (
      <p role="status" className="mt-2 flex items-center gap-2 text-[12px] font-semibold">
        <CircleNotch weight="bold" className="size-4 animate-spin" /> {progress < 1 ? `Downloading draft voices, ${Math.round(progress * 100)}%` : "Getting draft voices ready"}
        <button onClick={stopDrafts} className="ml-auto text-muted-foreground underline">Stop</button>
      </p>
    );
  if (state === "ready") return <button onClick={stopDrafts} className="mt-2 text-[12px] font-semibold text-muted-foreground underline">Go back to the browser&apos;s voice</button>;
  return (
    <div className="mt-2">
      <Button size="sm" onClick={startDrafts}><SpeakerHigh weight="fill" /> Use better draft voices</Button>
      <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{state === "failed" ? "The draft voices could not be loaded. Check your connection and try again." : "Free, for all lines in English. Downloads about 100 MB once."}</p>
    </div>
  );
}

/** What an action sounds like, on the action itself. */
export function BeatSounds({ beatId }: { beatId: string }) {
  const { doc, compiled, project, edit } = useEditorApi();
  const list = (doc.audio ?? []).filter((a) => a.tie === beatId);
  const beat = doc.beats.find((b) => b.id === beatId);
  if (!beat) return null;
  const add = () => {
    const place = project.environments.find((e) => e.id === doc.envId)?.name ?? "";
    const heard = soundsOf(beat, compiled, groundOf(place));
    const made = (heard.length ? heard : [{ text: "Whoosh", at: 0, dur: Math.min(0.6, beat.dur), builtin: "whoosh" as const }]).map((h) => soundClip(h, beat));
    edit((d) => void (d.audio = [...(d.audio ?? []), ...made]));
    useView.getState().set({ sel: { kind: "audio", id: made[0].id } });
  };
  return (
    <Section title="Sounds" actions={<button onClick={add} className="rounded-full bg-muted px-3 py-1 text-xs font-bold hover:bg-brand-100">Add</button>}>
      {list.length ? (
        <div className="flex flex-wrap gap-1.5">
          {list.map((a) => (
            <button key={a.id} onClick={() => useView.getState().set({ sel: { kind: "audio", id: a.id } })} className="max-w-full truncate rounded-full px-3 py-1.5 text-xs font-bold" style={{ background: wash(SOUND_LOOK[a.kind].color), color: deep(SOUND_LOOK[a.kind].color) }}>
              {a.text}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Silent. A sound added here moves with the action.</p>
      )}
    </Section>
  );
}

export function PlaceFields() {
  const { doc, project, scene, edit } = useEditorApi();
  const update = useProjects((s) => s.update);
  const env = project.environments.find((e) => e.id === doc.envId);
  const pick = (id?: string) => {
    const place = project.environments.find((e) => e.id === id);
    edit((d) => {
      d.envId = id;
      if (!place) return;
      d.sky = place.skyColor;
      d.floor = place.floorColor;
      // The background sound belongs to the place, unless somebody chose another.
      d.audio = [...(d.audio ?? []).filter((a) => !(a.kind === "ambience" && a.auto && !a.url)), ...((d.audio ?? []).some((a) => a.kind === "ambience" && (!a.auto || a.url)) ? [] : [{ id: `amb-${scene.id}`, kind: "ambience" as const, at: 0, dur: Math.max(4, docEnd(d)), auto: true, volume: 0.35, ...placeSound(`${place.name} ${place.description}`) }])];
    });
    useProjects.getState().updateScene(project.id, scene.id, (s) => void (s.place = id));
  };
  return (
    <>
      <Section title="Where it happens">
        <div className="grid grid-cols-2 gap-2">
          {project.environments.map((e) => (
            <button key={e.id} aria-pressed={e.id === doc.envId} onClick={() => pick(e.id)} className={cn("overflow-hidden rounded-2xl border-2 text-left", e.id === doc.envId ? "border-[#16b8a6]" : "border-transparent bg-muted")}>
              <PlacePicture e={e} className="h-16" />
              <span className="block truncate px-2 py-1.5 text-xs font-bold">{e.name}</span>
            </button>
          ))}
          <button aria-pressed={!doc.envId} onClick={() => pick(undefined)} className={cn("rounded-2xl border-2 px-2 py-3 text-xs font-bold", doc.envId ? "border-transparent bg-muted" : "border-[#16b8a6]")}>
            Plain ground
          </button>
        </div>
        <p className="mt-3 text-xs leading-snug text-muted-foreground">Places are made in the World step. A place with a picture shows it behind the stage.</p>
      </Section>
      {env ? (
        <Section title="Colours">
          <div className="flex gap-5">
            {([["skyColor", "Sky"], ["floorColor", "Ground"]] as const).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-xs font-semibold">
                <input type="color" value={env[k]} onChange={(e) => update(project.id, (p) => { const x = p.environments.find((y) => y.id === env.id); if (x) x[k] = e.target.value; })} className="size-8 cursor-pointer rounded-lg border-0 bg-transparent p-0" />
                {label}
              </label>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

/** The place in 2D: its picture, or its sky and ground until it has one. */
export function PlacePicture({ e, className }: { e: { name: string; skyColor: string; floorColor: string; imageUrl?: string; refUrl?: string }; className?: string }) {
  const url = mainPicture(e as Parameters<typeof mainPicture>[0]);
  return (
    <span className={cn("block w-full overflow-hidden", className)} style={{ background: `linear-gradient(${e.skyColor} 0 62%, ${e.floorColor} 62%)` }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={e.name} className="size-full object-cover" />
      ) : null}
    </span>
  );
}

/** Weight, squash and looseness. On a character of the World they apply in every scene. */
export function BodySliders({ el, characterId }: { el?: AnimElement; characterId?: string }) {
  const api = useEditorApi();
  const id = characterId ?? el?.refId;
  const c = useProjects((s) => s.projects[api.project.id]?.characters.find((x) => x.id === id));
  const now: Body = { mass: el?.mass ?? c?.body?.mass, squash: el?.squash ?? c?.body?.squash, loose: el?.loose ?? c?.body?.loose };
  const store = (b: Body) => {
    if (c) useProjects.getState().update(api.project.id, (p) => setBody(p, c.id, b));
    else if (el) api.edit((d) => { const x = d.elements.find((y) => y.id === el.id); if (x) Object.assign(x, b); });
  };
  return <BodyDials value={now} onDone={store} />;
}

export function BodyDials({ value, onDone }: { value: Body; onDone: (b: Body) => void }) {
  const [draft, setDraft] = useState<Body>({});
  const dial = (k: keyof Body, label: string, max: number, normal: number, words: [string, string, string]) => {
    const v = draft[k] ?? value[k] ?? normal;
    return (
      <Slide label={label} value={v} min={0} max={max} step={0.05} format={(x) => (x < normal * 0.7 ? words[0] : x > normal * 1.35 ? words[2] : words[1])} onLive={(x) => setDraft({ [k]: x })} onDone={() => {
        if (draft[k] === undefined) return;
        onDone({ [k]: draft[k] });
        setDraft({});
      }} />
    );
  };
  return (
    <>
      {dial("mass", "Weight", 1, 0.5, ["Light", "Average", "Heavy"])}
      {dial("squash", "Squash", 2, 1, ["Stiff", "Natural", "Rubbery"])}
      {dial("loose", "Looseness", 2, 1, ["Tight", "Natural", "Floppy"])}
    </>
  );
}
