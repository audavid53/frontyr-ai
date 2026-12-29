"use client";
// The look the whole editor shares: one colour per kind of thing, worn by round icons, pastel clips and pills.
import { Aperture, Cube, Export, FilmSlate, GlobeHemisphereWest, MapPin, MusicNotes, PersonSimpleRun, Scroll, SpeakerHigh, SquaresFour, UsersThree, VideoCamera, Waveform, ChatTeardropText, type Icon } from "@phosphor-icons/react";
import type { AudioKind } from "@/lib/beats/types";
import type { Step } from "@/lib/film/types";
import type { Filter } from "@/components/beats/state";
import { cn } from "@/lib/utils";

export interface Look {
  label: string;
  color: string;
  icon: Icon;
}
export const STEP_LOOK: Record<Step, Look & { next: string }> = {
  script: { label: "Script", color: "#3ba7f5", icon: Scroll, next: "Characters and world" },
  world: { label: "World", color: "#16b8a6", icon: GlobeHemisphereWest, next: "Build the animatic" },
  animatic: { label: "Animatic", color: "#ff9f1c", icon: FilmSlate, next: "Add motion" },
  motion: { label: "Motion", color: "#ff7a59", icon: PersonSimpleRun, next: "Export" },
  export: { label: "Export", color: "#8b6cf6", icon: Export, next: "" },
};
export const FILTER_LOOK: Record<Filter, Look> = {
  all: { label: "All", color: "#4a7a17", icon: SquaresFour },
  character: { label: "Characters", color: "#ff7a59", icon: UsersThree },
  thing: { label: "Things", color: "#8b6cf6", icon: Cube },
  place: { label: "Place", color: "#16b8a6", icon: MapPin },
  camera: { label: "Camera", color: "#ff9f1c", icon: VideoCamera },
  sound: { label: "Sound", color: "#f25ca2", icon: SpeakerHigh },
};
export const SOUND_LOOK: Record<AudioKind, Look> = {
  voice: { label: "Voices", color: "#f25ca2", icon: ChatTeardropText },
  effect: { label: "Effects", color: "#3ba7f5", icon: Waveform },
  ambience: { label: "Background", color: "#16b8a6", icon: Aperture },
  music: { label: "Music", color: "#8b6cf6", icon: MusicNotes },
};
/** A pale wash and a readable dark of one colour. */
export const wash = (c: string, k = 18) => `color-mix(in srgb, ${c} ${k}%, white)`;
export const deep = (c: string, k = 46) => `color-mix(in srgb, ${c} ${k}%, #16210c)`;

/** A round, filled, coloured icon. */
export function Round({ icon: I, color, soft, className }: { icon: Icon; color: string; soft?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full [&>svg]:size-[58%]", className)} style={soft ? { background: wash(color, 20), color: deep(color, 75) } : { background: color, color: "#fff" }}>
      <I weight="fill" />
    </span>
  );
}

/** A character as a round face: their picture, or their first letter in their colour. */
export function Face({ name, color, url, className }: { name: string; color: string; url?: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center overflow-hidden rounded-full text-[12px] font-extrabold text-white", className)} style={{ background: color }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover object-top" />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
