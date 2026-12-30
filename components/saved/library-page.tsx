"use client";
// Everything the person keeps for every film: characters, places and scenes.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, FilmSlate, Plus } from "@phosphor-icons/react";
import { VoiceTag } from "@/components/studio/voice-picker";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { blankAnimation } from "@/lib/beats/project";
import { addScene, KINDS, unsaved, type SavedKind, type SavedScene } from "@/lib/saved/items";
import { saveLoose, useLibrary, useOwnFilms, useSaved } from "@/lib/saved/store";
import { useLibrarySync } from "@/lib/saved/sync";
import { useProjects } from "@/lib/store";
import { NewCharacter } from "./new-character";
import { KIND_NAME } from "./picker";
import { CardPicture, SavedPicture } from "./picture";

const ItemEditor = dynamic(() => import("./item-editor").then((m) => m.ItemEditor), { ssr: false });

export function LibraryPage() {
  useLibrarySync();
  const router = useRouter();
  const [kind, setKind] = useState<SavedKind>("character");
  const [open, setOpen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const saved = useSaved();
  const films = useOwnFilms();
  const ready = useLibrary((s) => s.hydrated);
  const list = saved.filter((i) => i.kind === kind);
  const loose = unsaved(films, saved, kind).slice(0, 60);
  const item = saved.find((i) => i.id === open);
  const filmFrom = (s: SavedScene) => {
    const p = blankAnimation();
    p.title = s.name;
    p.film!.step = s.scene.anim.beats.length ? "motion" : "script";
    addScene(p, s);
    useProjects.getState().put(p);
    router.push(`/studio/${p.id}`);
  };
  const tile = "overflow-hidden rounded-[26px] bg-white text-left shadow-sm transition hover:shadow-card active:scale-[0.99]";
  const shape = kind === "character" ? "h-40 w-full" : "aspect-video w-full";
  return (
    <div className="mx-auto min-h-dvh max-w-[960px] px-5 pb-16 pt-[max(env(safe-area-inset-top),16px)]">
      <header className="flex items-center gap-3">
        <Link href="/studio" aria-label="Back to projects" className="grid size-10 shrink-0 place-items-center rounded-full bg-white shadow-sm hover:bg-brand-100"><ArrowLeft weight="bold" className="size-4" /></Link>
        <h1 className="text-[28px] font-extrabold tracking-tight">Your library</h1>
      </header>
      <Segmented value={kind} onChange={setKind} className="mt-4 max-w-md" options={KINDS.map((k) => ({ value: k, label: KIND_NAME[k] }))} />
      {!ready ? <div className="mt-5 h-40 animate-pulse rounded-[26px] bg-white/70" /> : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((i) => (
              <button key={i.id} onClick={() => setOpen(i.id)} className={tile}>
                <SavedPicture item={i} whole className={shape} />
                <span className="block truncate px-4 pt-2.5 text-[15px] font-extrabold">{i.name}</span>
                {i.kind === "character" ? <span className="block px-4"><VoiceTag c={i.character} /></span> : null}
                <span className="block truncate px-4 pb-3.5 text-xs font-semibold text-muted-foreground">{i.kind === "scene" ? i.characters.map((c) => c.name).join(", ") || "Nobody in it" : (i.kind === "character" ? i.character.description : i.place.description) || "No description yet"}</span>
              </button>
            ))}
            {kind === "character" ? (
              <button onClick={() => setMaking(true)} className="grid min-h-32 place-items-center rounded-[26px] bg-brand-100/70 text-[13px] font-extrabold text-brand-900 hover:bg-brand-100"><span className="grid justify-items-center gap-1.5"><Plus weight="bold" className="size-6" /> New character</span></button>
            ) : null}
          </div>
          {!list.length && kind !== "character" ? <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{kind === "scene" ? "No scenes yet. Open the menu on a scene in any film and choose “Save to library”. It keeps everybody in it, the place and the animation." : "No places yet. Open a place in the World step of a film and save it."}</p> : null}
          {loose.length ? (
            <>
              <h2 className="mb-3 mt-9 text-sm font-bold">In your films, not saved yet</h2>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {loose.map((l) => (
                  <li key={l.project + l.id} className="flex items-center gap-3 rounded-[22px] bg-white p-2.5 shadow-sm">
                    {l.content.kind === "scene" ? null : <CardPicture card={l.content.kind === "character" ? { kind: "character", x: l.content.character } : { kind: "place", x: l.content.place }} className="size-12 rounded-full" />}
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{l.content.name}</span><span className="block truncate text-xs text-muted-foreground">{l.film}</span></span>
                    <Button size="sm" variant="soft" className="rounded-full" onClick={() => saveLoose(l)} aria-label={`Save ${l.content.name}`}>Save</Button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
      <Sheet open={making} onClose={() => setMaking(false)} title="New character">
        <NewCharacter onMade={(id) => (setMaking(false), setOpen(id))} />
      </Sheet>
      <Sheet open={!!item} onClose={() => setOpen(null)} title={item?.name} className={item?.kind === "character" ? "max-w-[860px]" : "max-w-[560px]"}>
        {item ? <ItemEditor key={item.id} item={item} onGone={() => setOpen(null)} /> : null}
        {item?.kind === "scene" ? <Button variant="primary" className="mt-3 w-full" onClick={() => filmFrom(item)}><FilmSlate weight="fill" /> Start a film with this scene</Button> : null}
      </Sheet>
    </div>
  );
}
