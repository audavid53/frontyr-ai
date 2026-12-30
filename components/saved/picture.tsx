"use client";
// How something from the library looks, wherever it is shown: its picture, or the small drawing it has until then.
import { Figure, ScenePicture } from "@/components/film/pictures";
import { wash } from "@/components/film/look";
import type { Saved } from "@/lib/saved/items";
import type { Character, Environment, Project } from "@/lib/types";
import { cn } from "@/lib/utils";
import { mainPicture, sheetPicture } from "@/lib/world";

export const LABEL = "mb-1 block text-[13px] font-extrabold";
export type Shown = { kind: "character"; x: Character } | { kind: "place"; x: Environment };

/** Small and round it shows the face, large the whole figure. */
export function CardPicture({ card, whole, className }: { card: Shown; whole?: boolean; className?: string }) {
  if (card.kind === "place") {
    const url = mainPicture(card.x);
    return (
      <span aria-hidden className={cn("block shrink-0 overflow-hidden", className)} style={{ background: `linear-gradient(${card.x.skyColor} 0 62%, ${card.x.floorColor} 62%)` }}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-full object-cover" />
        ) : null}
      </span>
    );
  }
  const url = whole ? (sheetPicture(card.x) ?? mainPicture(card.x)) : (mainPicture(card.x) ?? sheetPicture(card.x));
  return (
    <span aria-hidden className={cn("relative block shrink-0 overflow-hidden", className)} style={{ background: wash(card.x.color, 26) }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className={cn("size-full", whole ? "object-contain" : "object-cover object-top")} />
      ) : (
        <Figure project={{ characters: [card.x] }} c={card.x} className="absolute inset-[5%] [&_svg]:size-full" />
      )}
    </span>
  );
}

export function SavedPicture({ item, whole, className }: { item: Saved; whole?: boolean; className?: string }) {
  if (item.kind === "scene") return <span className={cn("block shrink-0 overflow-hidden", className)}><ScenePicture project={{ characters: item.characters, environments: item.place ? [item.place] : [] } as unknown as Project} scene={item.scene} className="h-full" /></span>;
  return <CardPicture card={item.kind === "character" ? { kind: "character", x: item.character } : { kind: "place", x: item.place }} whole={whole} className={className} />;
}
