"use client";
// Keeps a character or a place of a film for every other film. Once it is kept, the button brings the library up to date.
import { Books, Check } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { differs } from "@/lib/saved/items";
import { contentOf, saveCard, useLibrary } from "@/lib/saved/store";
import type { Character, Environment, Project } from "@/lib/types";

export function SaveToLibrary({ project, ...card }: { project: Project } & ({ kind: "character"; x: Character } | { kind: "place"; x: Environment })) {
  const item = useLibrary((s) => (card.x.savedAs ? s.items[card.x.savedAs] : undefined));
  const changed = item && differs(contentOf(project, card), item);
  const save = () => {
    const r = saveCard(project.id, card.kind, card.x.id);
    if (r) toast(r.fresh ? `${card.x.name} is in your library. Use ${card.kind === "place" ? "it" : "them"} in any film.` : `Your library has the new ${card.x.name}. Films that have ${card.kind === "place" ? "it" : "them"} already stay as they are.`, "success");
  };
  return (
    <Button variant={item && !changed ? "ghost" : "soft"} className="mt-3 w-full" disabled={!!item && !changed} onClick={save}>
      {item && !changed ? <Check weight="bold" /> : <Books weight="fill" />} {!item ? "Save to your library" : changed ? "Save the changes to your library" : "In your library"}
    </Button>
  );
}
