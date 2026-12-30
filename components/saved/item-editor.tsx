"use client";
// One thing from the library: its picture, its name, its words, and for a character the body and the voice.
import { useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { BodyDials } from "@/components/film/sound-fields";
import { ImageActions, useImageActions } from "@/components/studio/media-card";
import { VoicePicker } from "@/components/studio/timeline/panels";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { characterPrompt, placePrompt } from "@/lib/pictures";
import type { Saved, SavedCharacter, SavedPlace } from "@/lib/saved/items";
import { useLibrary } from "@/lib/saved/store";
import { useCredits } from "@/lib/use-credits";
import { mainPicture, setView } from "@/lib/world";
import { LABEL, SavedPicture } from "./picture";

export function ItemEditor({ item, onGone }: { item: Saved; onGone: () => void }) {
  const [sure, setSure] = useState(false);
  const change = useLibrary((s) => s.change);
  const rename = (name: string) =>
    change(item.id, (d) => {
      d.name = name;
      if (d.kind === "character") d.character.name = name;
      else if (d.kind === "place") d.place.name = name;
      else d.scene.name = name;
    });
  return (
    <div className="space-y-3">
      <SavedPicture item={item} whole className={item.kind === "character" ? "h-60 w-full rounded-[24px]" : "aspect-video w-full rounded-[24px]"} />
      {item.kind === "scene" ? null : <Picture item={item} />}
      <label className="block"><span className={LABEL}>Name</span><Input defaultValue={item.name} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== item.name && rename(e.target.value.trim())} /></label>
      {item.kind === "character" ? <Person item={item} /> : item.kind === "place" ? (
        <Words label="What it is" value={item.place.description} onDone={(v) => change(item.id, (d) => { if (d.kind === "place") { if (!d.place.prompt || d.place.prompt === d.place.description) d.place.prompt = v; d.place.description = v; } })} />
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">{[item.scene.summary, `${item.scene.beats.length} ${item.scene.beats.length === 1 ? "beat" : "beats"}`, item.characters.length ? `With ${item.characters.map((c) => c.name).join(", ")}` : "", item.place ? `At ${item.place.name}` : ""].filter(Boolean).map((s) => s.replace(/[.\s]+$/, "")).join(". ")}.</p>
      )}
      <p className="text-xs leading-snug text-muted-foreground">Changes here are for the next film you use it in. Films that have it already keep their own copy.</p>
      <Button variant="ghost" className="w-full text-red-600" onBlur={() => setSure(false)} onClick={() => {
        if (!sure) return setSure(true);
        useLibrary.getState().remove(item.id);
        toast(`${item.name} is out of your library. Films keep their copy.`);
        onGone();
      }}><Trash weight="fill" /> {sure ? "Press again to delete it from your library" : "Delete from your library"}</Button>
    </div>
  );
}

function Picture({ item }: { item: SavedCharacter | SavedPlace }) {
  const change = useLibrary((s) => s.change);
  useCredits();
  const card = item.kind === "character" ? item.character : item.place;
  const first = item.kind === "character" ? "Front" : "Wide view";
  const actions = useImageActions({
    kind: item.kind === "character" ? "character" : "environment",
    title: item.name,
    prompt: item.kind === "character" ? characterPrompt(item.character) : placePrompt(item.place),
    style: "",
    aspect: item.kind === "character" ? "portrait" : "landscape",
    view: first,
    imageUrl: mainPicture(card),
    onChange: (p) => {
      const url = p.imageUrl ?? p.refUrl;
      if (url) change(item.id, (d) => { if (d.kind !== "scene") setView(d.kind === "character" ? d.character : d.place, first, first, url, p.imageUrl ? "generated" : "uploaded"); });
    },
  });
  return <ImageActions actions={actions} hasImage={!!mainPicture(card)} />;
}

function Person({ item }: { item: SavedCharacter }) {
  const change = useLibrary((s) => s.change);
  const c = item.character;
  const set = (fn: (x: SavedCharacter["character"]) => void) => change(item.id, (d) => void (d.kind === "character" && fn(d.character)));
  return (
    <>
      <Words label="What they look like" value={c.appearance} onDone={(v) => set((x) => {
        // The prompt for pictures follows the words until somebody writes one of their own.
        if (!x.prompt || x.prompt === x.appearance || x.prompt === x.name) x.prompt = v;
        if (x.description === x.appearance) x.description = v;
        x.appearance = v;
      })} />
      <Words label="Clothes" value={c.clothes ?? ""} onDone={(v) => set((x) => void (x.clothes = v))} />
      <Words label="Personality" value={c.personality} onDone={(v) => set((x) => void (x.personality = v))} />
      <Words label="How they move" value={c.moves ?? ""} onDone={(v) => set((x) => void (x.moves = v))} />
      <div className="rounded-[24px] bg-muted p-4">
        <h3 className="mb-1 text-sm font-extrabold">Body</h3>
        <BodyDials value={c.body ?? {}} onDone={(b) => set((x) => void (x.body = { ...x.body, ...b }))} />
      </div>
      <div className="px-4">
        <h3 className="-ml-4 mb-2 text-sm font-extrabold">Voice</h3>
        <VoicePicker value={c.elevenVoice} color={c.color} onChange={(id) => set((x) => void (x.elevenVoice = id))} />
      </div>
    </>
  );
}

const Words = ({ label, value, onDone }: { label: string; value: string; onDone: (v: string) => void }) => (
  <label className="block"><span className={LABEL}>{label}</span><Textarea key={value} defaultValue={value} rows={2} maxLength={2000} className="min-h-0 [field-sizing:content]" onBlur={(e) => e.target.value !== value && onDone(e.target.value.trim())} /></label>
);
