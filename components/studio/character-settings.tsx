"use client";
// Everything that can be set on one character, the same in a film's World step and in the library: the voice, the body, and
// who they are. The picture is next to it, and differs between the two.
import { PersonSimpleRun, SpeakerHigh, UserCircle } from "@phosphor-icons/react";
import { BodyDials } from "@/components/film/sound-fields";
import { wash } from "@/components/film/look";
import { Input, Textarea } from "@/components/ui/input";
import type { Body } from "@/lib/film/film";
import type { Character } from "@/lib/types";
import type { VoiceTune } from "@/lib/voice-tune";
import { CharacterVoice } from "./voice-picker";

/** Written words are stored when the field is left, so a film is not saved on every letter. */
const Words = ({ label, value, onDone, max = 2000, hint = "Not written yet" }: { label: string; value: string; onDone: (v: string) => void; max?: number; hint?: string }) => (
  <label className="block">
    <span className="mb-1 block text-xs font-extrabold">{label}</span>
    <Textarea key={value} defaultValue={value} rows={1} maxLength={max} placeholder={hint} className="min-h-0 resize-none bg-white [field-sizing:content]" onBlur={(e) => e.target.value.trim() !== value && onDone(e.target.value.trim())} />
  </label>
);
const Part = ({ title, icon, tint, children }: { title: string; icon: React.ReactNode; tint: string; children: React.ReactNode }) => (
  <section aria-label={title} className="rounded-[24px] p-4" style={{ background: tint }}>
    <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold">{icon} {title}</h3>
    {children}
  </section>
);

export function CharacterSettings({ c, set, onBody, onVoice, onTune }: { c: Character; set: (fn: (x: Character) => void) => void; onBody: (b: Body) => void; onVoice: (id: string) => void; onTune: (t: VoiceTune) => void }) {
  const words = (key: "clothes" | "carries" | "personality" | "moves" | "voice" | "role" | "prompt", label: string, hint?: string) => <Words label={label} value={c[key] ?? ""} hint={hint} onDone={(v) => set((x) => void (x[key] = v))} />;
  return (
    <div className="space-y-3">
      <Part title="Voice" icon={<SpeakerHigh weight="fill" className="size-4.5" />} tint={wash(c.color, 14)}>
        <CharacterVoice c={c} onVoice={onVoice} onTune={onTune} />
      </Part>
      <Part title="Body" icon={<PersonSimpleRun weight="fill" className="size-4.5" />} tint={wash(c.color, 14)}>
        <BodyDials value={c.body ?? {}} onDone={onBody} />
        <label className="mt-1 flex items-center gap-2 text-[13px]">
          <span className="flex-1">Height</span>
          <Input key={c.blockout.height} type="number" min={0.1} max={30} step={0.05} defaultValue={c.blockout.height} onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== c.blockout.height) set((x) => void (x.blockout.height = Math.min(30, Math.max(0.1, v)))); }} className="h-9 w-24 bg-white text-right" /> m
        </label>
        <p className="mt-2 text-xs leading-snug text-foreground/70">Weight changes how long {c.name} winds up and how deep they land. Squash is how far the body gives and stretches.</p>
      </Part>
      <Part title="Who they are" icon={<UserCircle weight="fill" className="size-4.5" />} tint="var(--muted)">
        <div className="space-y-3">
          {words("role", "Role")}
          <Words label="What they look like" value={c.appearance} onDone={(v) => set((x) => {
            // The prompt for pictures follows the words until somebody writes one of their own.
            if (!x.prompt || x.prompt === x.appearance || x.prompt === x.name) x.prompt = v;
            if (x.description === x.appearance) x.description = v;
            x.appearance = v;
          })} />
          {words("clothes", "Clothes")}
          {words("carries", "Carries")}
          {words("personality", "Personality")}
          {words("moves", "How they move")}
          {words("voice", "How they sound", "Low and slow, with a laugh in it")}
          {words("prompt", "Picture prompt")}
        </div>
      </Part>
    </div>
  );
}
