"use client";
// Choosing from the library, several at a time. What is only in another film so far can be picked too: it is then kept.
import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { unsaved, type Saved, type SavedKind } from "@/lib/saved/items";
import { saveLoose, useLibrary, useOwnFilms, useSaved } from "@/lib/saved/store";
import type { Project } from "@/lib/types";
import { cn } from "@/lib/utils";
import { NewCharacter } from "./new-character";
import { CardPicture, SavedPicture } from "./picture";

export const KIND_NAME: Record<SavedKind, string> = { character: "Characters", place: "Places", scene: "Scenes" };

interface Props {
  open: boolean;
  kinds: SavedKind[];
  /** The film it is for: who is in it already cannot be added twice. */
  project?: Project;
  taken?: string[];
  action: string;
  onClose: () => void;
  onDone: (items: Saved[]) => void;
}
export function SavedPicker(props: Props) {
  // Outside of the form it is opened from, whose Enter key means something else.
  return props.open ? createPortal(<Picker {...props} />, document.body) : null;
}

function Picker({ kinds, project, taken = [], action, onClose, onDone }: Props) {
  const saved = useSaved();
  const films = useOwnFilms();
  const [picked, setPicked] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const inFilm = new Set([...taken, ...(project ? [...project.characters, ...project.environments].map((x) => x.savedAs) : [])]);
  const toggle = (id: string) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const done = () => {
    const { items } = useLibrary.getState();
    onDone(picked.map((id) => items[id]).filter(Boolean));
    onClose();
  };
  const people = kinds.includes("character");
  if (making)
    return (
      <Sheet open onClose={() => setMaking(false)} title="New character">
        <NewCharacter onMade={(id) => (setPicked((l) => [...l, id]), setMaking(false))} />
      </Sheet>
    );
  return (
    <Sheet open onClose={onClose} title={kinds.length > 1 ? "Characters and places" : KIND_NAME[kinds[0]]} className="max-w-[560px]">
      <div className="space-y-5 pb-20">
        {kinds.map((kind) => {
          const list = saved.filter((i) => i.kind === kind);
          const loose = unsaved(films.filter((p) => p.id !== project?.id), saved, kind).slice(0, 24);
          if (!list.length && !loose.length && kind !== kinds[0]) return null;
          return (
            <section key={kind}>
              {kinds.length > 1 ? <h3 className="mb-2 text-sm font-extrabold">{KIND_NAME[kind]}</h3> : null}
              {!list.length && !loose.length ? (
                <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
                  {kind === "scene" ? "No scenes saved yet. Open the menu on a scene in any film and choose “Save to library”. It keeps everybody in it, the place and the animation." : kind === "place" ? "No places saved yet. Open a place in the World step and save it to your library." : "Nobody here yet. Make a character now, or save one from the World step of any film."}
                </p>
              ) : null}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {kind === "character" ? (
                  <button type="button" onClick={() => setMaking(true)} className="grid min-h-28 place-items-center rounded-[20px] bg-brand-100/70 text-[12.5px] font-extrabold text-brand-900 hover:bg-brand-100">
                    <span className="grid justify-items-center gap-1"><Plus weight="bold" className="size-5" /> New</span>
                  </button>
                ) : null}
                {list.map((i) => (
                  <Tile key={i.id} name={i.name} on={picked.includes(i.id)} used={inFilm.has(i.id)} onClick={() => toggle(i.id)}>
                    <SavedPicture item={i} whole className="h-20 w-full" />
                  </Tile>
                ))}
              </div>
              {loose.length ? (
                <>
                  <h4 className="mb-2 mt-4 text-xs font-bold text-muted-foreground">From your {project ? "other " : ""}films. Picking one also saves it to your library.</h4>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {loose.map((l) => (
                      <Tile key={l.project + l.id} name={l.content.name} note={l.film} onClick={() => { const item = saveLoose(l); if (item) setPicked((x) => [...x, item.id]); }}>
                        {l.content.kind === "character" ? <CardPicture card={{ kind: "character", x: l.content.character }} whole className="h-20 w-full" /> : l.content.kind === "place" ? <CardPicture card={{ kind: "place", x: l.content.place }} className="h-20 w-full" /> : null}
                      </Tile>
                    ))}
                  </div>
                </>
              ) : null}
            </section>
          );
        })}
        <Link href="/studio/library" className="inline-block text-sm font-bold text-brand-800 underline underline-offset-2">{people ? "Open the library to change them" : "Open the library"}</Link>
      </div>
      <div className="sticky bottom-0 -mx-1 bg-white px-1 pb-1 pt-2">
        <Button variant="primary" className="w-full" disabled={!picked.length} onClick={done}>
          {action}{picked.length > 1 ? `, ${picked.length}` : ""}
        </Button>
      </div>
    </Sheet>
  );
}

function Tile({ name, note, on, used, onClick, children }: { name: string; note?: string; on?: boolean; used?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={!!on} disabled={used} onClick={onClick} className={cn("relative overflow-hidden rounded-[20px] bg-muted text-left transition active:scale-[0.98] disabled:opacity-55", on && "ring-[3px] ring-brand-500")}>
      {children}
      <span className="block truncate px-2.5 pt-1.5 text-[13px] font-extrabold">{name}</span>
      <span className="block truncate px-2.5 pb-2 text-[11px] font-semibold text-muted-foreground">{used ? "Already in" : note ?? "\u00a0"}</span>
      {on ? <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-brand-700 text-white"><Check weight="bold" className="size-3.5" /></span> : null}
    </button>
  );
}
