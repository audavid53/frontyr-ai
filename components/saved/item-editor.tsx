"use client";
// One thing from the library: its picture, its name, its words, and for a character the body and the voice.
import { useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { ImageActions, useImageActions } from "@/components/studio/media-card";
import { CharacterSettings } from "@/components/studio/character-settings";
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
  const looks = (
    <>
      <SavedPicture item={item} whole className={item.kind === "character" ? "h-60 w-full rounded-[24px] md:h-80" : "aspect-video w-full rounded-[24px]"} />
      {item.kind === "scene" ? null : <Picture item={item} />}
      <label className="block"><span className={LABEL}>Name</span><Input defaultValue={item.name} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== item.name && rename(e.target.value.trim())} /></label>
    </>
  );
  return (
    <div className="space-y-3">
      {item.kind === "character" ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-[280px_minmax(0,1fr)]"><div className="space-y-3 md:sticky md:top-0">{looks}</div><Person item={item} /></div>
      ) : looks}
      {item.kind === "character" ? null : item.kind === "place" ? (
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
  const set = (fn: (x: SavedCharacter["character"]) => void) => change(item.id, (d) => void (d.kind === "character" && fn(d.character)));
  return <CharacterSettings c={item.character} set={set} onBody={(b) => set((x) => void (x.body = { ...x.body, ...b }))} onVoice={(id) => set((x) => void (x.elevenVoice = id))} onTune={(t) => set((x) => void (x.voiceTune = { ...x.voiceTune, ...t }))} />;
}

const Words = ({ label, value, onDone }: { label: string; value: string; onDone: (v: string) => void }) => (
  <label className="block"><span className={LABEL}>{label}</span><Textarea key={value} defaultValue={value} rows={2} maxLength={2000} className="min-h-0 [field-sizing:content]" onBlur={(e) => e.target.value !== value && onDone(e.target.value.trim())} /></label>
);
