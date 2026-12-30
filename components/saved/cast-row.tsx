"use client";
// Who and where, under the words of a new film: picked from the library, shown as faces that can be taken out again.
import { useState } from "react";
import { UserPlus, X } from "@phosphor-icons/react";
import type { Saved } from "@/lib/saved/items";
import type { Project } from "@/lib/types";
import { SavedPicker } from "./picker";
import { CardPicture, type Shown } from "./picture";

export function CastRow({ cast, project, onAdd, onRemove }: { cast: (Shown & { id: string })[]; project?: Project; onAdd: (items: Saved[]) => void; onRemove: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      {cast.map((c) => (
        <span key={c.id} className="inline-flex h-10 max-w-52 items-center gap-2 rounded-full bg-muted pl-1 text-[13px] font-bold">
          <CardPicture card={c} className="size-8 rounded-full" />
          <span className="truncate">{c.x.name}</span>
          <button type="button" aria-label={`Leave out ${c.x.name}`} onClick={() => onRemove(c.id)} className="grid size-10 shrink-0 place-items-center rounded-full text-foreground/60 hover:text-foreground">
            <X weight="bold" className="size-3.5" />
          </button>
        </span>
      ))}
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand-100 px-4 text-[13px] font-extrabold text-brand-900 hover:bg-brand-200">
        <UserPlus weight="fill" className="size-[18px]" /> {cast.length ? "Add more" : "Add characters"}
      </button>
      <SavedPicker open={open} kinds={["character", "place"]} project={project} taken={cast.map((c) => c.id)} action="Use in this film" onClose={() => setOpen(false)} onDone={onAdd} />
    </div>
  );
}
