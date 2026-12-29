"use client";
// The film in 2D: a character or a scene as a small drawing in its own colours, until there is a picture of it.
import { BallFigure } from "@/components/beats/panels";
import { elementFromCharacter } from "@/lib/beats/direct";
import type { FilmScene } from "@/lib/film/types";
import type { Character, Project } from "@/lib/types";
import { mainPicture } from "@/lib/world";
import { cn } from "@/lib/utils";

export function Figure({ project, c, className }: { project: Pick<Project, "characters">; c: Character; className?: string }) {
  const el = elementFromCharacter(project, c.id, project.characters.findIndex((x) => x.id === c.id));
  return <span className={cn("grid place-items-center", className)}>{el ? <BallFigure el={el} /> : null}</span>;
}

export function ScenePicture({ project, scene, className }: { project: Project; scene: FilmScene; className?: string }) {
  const e = project.environments.find((x) => x.id === (scene.anim.envId ?? scene.place));
  const url = e && mainPicture(e);
  const ids = [...new Set([...scene.beats.flatMap((b) => b.who), ...scene.anim.elements.map((x) => x.refId ?? "")])];
  const cast = project.characters.filter((c) => ids.includes(c.id)).slice(0, 4);
  return (
    <span aria-hidden className={cn("relative flex w-full items-end justify-center overflow-hidden", className)} style={{ background: `linear-gradient(${e?.skyColor ?? scene.anim.sky ?? "#dbe9ef"} 0 66%, ${e?.floorColor ?? scene.anim.floor ?? "#cddcae"} 66%)` }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        cast.map((c) => <Figure key={c.id} project={project} c={c} className="-mx-1.5 h-[82%] max-lg:h-full" />)
      )}
    </span>
  );
}
