"use client";
// The world, first in 2D: everyone and every place as a picture. A character also has a body here: how heavy it is and how
// far it gives, which is what the animation is made with.
import { useState } from "react";
import { Books, CircleNotch, Cube, MapPin, Palette, PencilSimple, Plus, Sparkle, UserPlus } from "@phosphor-icons/react";
import { CharacterCard, PlaceCard, StyleCardView, writeWorld } from "@/components/studio/phases/world-cards";
import { VoiceDials, VoicePicker } from "@/components/studio/voice-picker";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { makeCharacter, makePlace, setBody } from "@/lib/film/film";
import { canDraw, drawCost, drawPlace, drawSheet, matchToPicture, unmatched } from "@/lib/pictures";
import { useProjects } from "@/lib/store";
import type { Character, Project } from "@/lib/types";
import { useCredits } from "@/lib/use-credits";
import { mainPicture, SHEET, setView, sheetPicture } from "@/lib/world";
import { Figure } from "./pictures";
import { wash } from "./look";
import { BodyDials, PlacePicture } from "./sound-fields";
import { SaveToLibrary } from "@/components/saved/save-button";
import { SavedPicker } from "@/components/saved/picker";
import { addCharacter as bringCharacter, addPlace as bringPlace, type SavedKind } from "@/lib/saved/items";

const feel = (v: number | undefined, normal: number, words: [string, string, string]) => ((v ?? normal) < normal * 0.7 ? words[0] : (v ?? normal) > normal * 1.35 ? words[2] : words[1]);

export function WorldPage({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  useCredits();
  const [open, setOpen] = useState<{ kind: "character" | "place" | "style"; id: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [picking, setPicking] = useState<SavedKind | null>(null);
  const people = project.characters.filter((c) => !sheetPicture(c) && !mainPicture(c));
  const places = project.environments.filter((e) => !mainPicture(e));
  const cost = (people.length + places.length) * drawCost();
  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (e) {
      toast(e instanceof Error ? e.message : "The picture could not be made.", "error");
    } finally {
      setBusy("");
    }
  };
  const latest = () => useProjects.getState().projects[project.id];
  const drawCharacter = async (c: Character) => {
    setBusy(c.id);
    const url = await drawSheet(latest(), c);
    update(project.id, (d) => { const x = d.characters.find((y) => y.id === c.id); if (x) setView(x, SHEET, "Front", url, "generated"); }, { track: false });
  };
  const drawAll = () => attempt(async () => {
    for (const c of people) await drawCharacter(c);
    for (const e of places) {
      setBusy(e.id);
      const url = await drawPlace(latest(), e);
      update(project.id, (d) => { const x = d.environments.find((y) => y.id === e.id); if (x) setView(x, "Wide view", "Wide view", url, "generated"); }, { track: false });
    }
    await match();
  });
  const waiting = [...project.characters, ...project.environments].filter(unmatched);
  /** The 3D stand-ins are read from the pictures, a few at a time. */
  const match = async () => {
    const list = [...latest().characters, ...latest().environments].filter(unmatched);
    let next = 0;
    let done = 0;
    setBusy("match");
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (next < list.length) {
        const change = await matchToPicture(list[next++]);
        if (change) (update(project.id, change, { track: false }), done++);
      }
    }));
    if (done) toast(`${done} ${done === 1 ? "3D stand-in matches its picture" : "3D stand-ins match their pictures"} now. Lay a scene out again to use the new set.`, "success");
    else if (list.length) toast("Matching needs an OpenAI key on the server. The words of each card are used until then.", "error");
  };
  const addCharacter = () => {
    const c = makeCharacter(project, `Character ${project.characters.length + 1}`);
    update(project.id, (d) => void d.characters.push(c));
    setOpen({ kind: "character", id: c.id });
  };
  const addPlace = () => {
    const e = makePlace(project, `Place ${project.environments.length + 1}`);
    update(project.id, (d) => void d.environments.push(e));
    setOpen({ kind: "place", id: e.id });
  };
  const c = open?.kind === "character" ? project.characters.find((x) => x.id === open.id) : undefined;
  const e = open?.kind === "place" ? project.environments.find((x) => x.id === open.id) : undefined;
  const add = "grid min-h-32 place-items-center rounded-[26px] bg-brand-100/70 text-[13px] font-extrabold text-brand-900 hover:bg-brand-100";
  const shelf = "flex min-h-14 items-center justify-center gap-2 rounded-[26px] bg-white px-3 text-[13px] font-extrabold shadow-sm hover:shadow-card";
  const stylePic = project.style.imageUrl ?? project.style.refUrl;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-16 pt-4">
      <div className="mx-auto max-w-[1080px]">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-2xl font-extrabold tracking-tight">Characters</h2>
          <Button size="sm" className="h-10 rounded-full px-4" onClick={() => setOpen({ kind: "style", id: "" })}>
            {stylePic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={stylePic} alt="" className="size-6 rounded-full object-cover" />
            ) : <Palette weight="fill" className="text-[#f25ca2]" />} {project.style.name || "Drawing style"}
          </Button>
          <Button size="sm" variant="soft" className="h-10 rounded-full px-4" disabled={!!busy || !project.film?.scenes.some((s) => s.beats.length)} onClick={() => (setBusy("write"), void attempt(() => writeWorld(latest())))}>
            {busy === "write" ? <CircleNotch weight="bold" className="animate-spin" /> : <PencilSimple weight="fill" />} Describe from the script
          </Button>
          {waiting.length && !(people.length + places.length) ? (
            <Button size="sm" variant="primary" className="h-10 rounded-full px-4" disabled={!!busy} onClick={() => void attempt(match)}>
              {busy === "match" ? <CircleNotch weight="bold" className="animate-spin" /> : <Cube weight="fill" />} {busy === "match" ? "Matching…" : `Match the 3D to the pictures, ${waiting.length}`}
            </Button>
          ) : null}
          {people.length + places.length ? (
            <Button size="sm" variant="primary" className="h-10 rounded-full px-4" disabled={!!busy || !canDraw()} onClick={() => void drawAll()}>
              {busy && busy !== "write" ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {busy === "match" ? "Matching the 3D…" : busy && busy !== "write" ? "Drawing…" : `Draw everything in 2D${canDraw() ? ` · ${cost} credits` : ""}`}
            </Button>
          ) : null}
        </div>
        {!canDraw() && people.length + places.length ? <p className="-mt-2 mb-4 text-xs text-muted-foreground">No image model is set up on this server, so stand-in drawings are shown. You can upload your own pictures from any card.</p> : null}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {project.characters.map((x) => {
            const pic = sheetPicture(x) ?? mainPicture(x);
            return (
              <button key={x.id} onClick={() => setOpen({ kind: "character", id: x.id })} className="overflow-hidden rounded-[26px] bg-white text-left shadow-sm transition hover:shadow-card active:scale-[0.99]">
                <span className="relative grid h-44 place-items-center" style={{ background: wash(x.color, 22) }}>
                  {busy === x.id ? <CircleNotch weight="bold" className="size-6 animate-spin" /> : pic ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pic} alt={x.name} className="size-full object-contain" />
                  ) : <Figure project={project} c={x} className="h-40" />}
                </span>
                <span className="block border-t-4 px-4 pb-3.5 pt-2.5" style={{ borderColor: x.color }}>
                  <span className="block truncate text-[15px] font-extrabold">{x.name}</span>
                  <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">
                    {feel(x.body?.mass, 0.5, ["Light", "Average weight", "Heavy"])}, {feel(x.body?.squash, 1, ["stiff", "natural", "rubbery"])}
                  </span>
                </span>
              </button>
            );
          })}
          <div className="grid gap-3">
            <button onClick={addCharacter} className={add}><span className="grid justify-items-center gap-1.5"><UserPlus weight="fill" className="size-6" /> Add a character</span></button>
            <button onClick={() => setPicking("character")} className={shelf}><Books weight="fill" className="size-5" /> From your library</button>
          </div>
        </div>
        <h2 className="mb-4 mt-9 text-2xl font-extrabold tracking-tight">Places</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {project.environments.map((x) => (
            <button key={x.id} onClick={() => setOpen({ kind: "place", id: x.id })} className="overflow-hidden rounded-[26px] bg-white text-left shadow-sm transition hover:shadow-card active:scale-[0.99]">
              <span className="relative block">
                <PlacePicture e={x} className="aspect-video" />
                {busy === x.id ? <CircleNotch weight="bold" className="absolute inset-0 m-auto size-6 animate-spin" /> : null}
              </span>
              <span className="flex items-center gap-2 px-4 py-3">
                <MapPin weight="fill" className="size-4 shrink-0 text-[#16b8a6]" />
                <span className="truncate text-[15px] font-extrabold">{x.name}</span>
              </span>
            </button>
          ))}
          <div className="grid gap-3">
            <button onClick={addPlace} className={add}><span className="grid justify-items-center gap-1.5"><Plus weight="bold" className="size-6" /> Add a place</span></button>
            <button onClick={() => setPicking("place")} className={shelf}><Books weight="fill" className="size-5" /> From your library</button>
          </div>
        </div>
      </div>
      <Sheet open={!!(c || e || open?.kind === "style")} onClose={() => setOpen(null)} title={c?.name ?? e?.name ?? "Drawing style"} className="max-w-[560px]">
        {c ? (
          <>
            <input key={c.id} aria-label="Name" defaultValue={c.name} maxLength={60} onBlur={(ev) => ev.target.value.trim() && ev.target.value !== c.name && update(project.id, (d) => {
              const x = d.characters.find((y) => y.id === c.id)!;
              x.name = ev.target.value.trim();
              for (const s of d.film?.scenes ?? []) for (const el of s.anim.elements) if (el.refId === c.id) el.name = x.name;
            })} className="mb-3 h-11 w-full rounded-2xl border border-border px-4 text-lg font-extrabold outline-none focus:border-brand-400" />
            <section className="mb-3 rounded-[24px] p-4" style={{ background: wash(c.color, 14) }}>
              <h3 className="mb-1 text-sm font-extrabold">Body</h3>
              <BodyDials value={c.body ?? {}} onDone={(b) => update(project.id, (d) => setBody(d, c.id, b))} />
              <p className="mt-1.5 text-xs leading-snug text-foreground/70">Weight changes how long {c.name} winds up and how deep they land. Squash is how far the body gives and stretches. Used in every scene.</p>
            </section>
            <section className="mb-3">
              <h3 className="mb-2 text-sm font-extrabold">Voice</h3>
              <VoicePicker value={c.elevenVoice} color={c.color} onChange={(id) => update(project.id, (d) => void (d.characters.find((x) => x.id === c.id)!.elevenVoice = id))} />
              <VoiceDials key={c.id} projectId={project.id} c={c} />
            </section>
            <CharacterCard project={project} c={c} />
          </>
        ) : e ? (
          <>
            <input key={e.id} aria-label="Name" defaultValue={e.name} maxLength={60} onBlur={(ev) => ev.target.value.trim() && update(project.id, (d) => void (d.environments.find((x) => x.id === e.id)!.name = ev.target.value.trim()))} className="mb-3 h-11 w-full rounded-2xl border border-border px-4 text-lg font-extrabold outline-none focus:border-brand-400" />
            <PlaceCard project={project} e={e} />
          </>
        ) : open?.kind === "style" ? <StyleCardView project={project} s={project.style} /> : null}
        {c ? <SaveToLibrary key={c.id} project={project} kind="character" x={c} /> : e ? <SaveToLibrary key={e.id} project={project} kind="place" x={e} /> : null}
        {c || e ? (
          <Button variant="ghost" className="mt-1 w-full text-red-600" onClick={() => {
            setOpen(null);
            update(project.id, (d) => {
              if (c) d.characters = d.characters.filter((x) => x.id !== c.id);
              if (e) {
                d.environments = d.environments.filter((x) => x.id !== e.id);
                for (const s of d.film?.scenes ?? []) { if (s.place === e.id) s.place = undefined; if (s.anim.envId === e.id) s.anim.envId = undefined; }
              }
              if (c) for (const s of d.film?.scenes ?? []) for (const b of s.beats) b.who = b.who.filter((x) => x !== c.id);
            });
          }}>Remove from the film</Button>
        ) : null}
      </Sheet>
      <SavedPicker
        open={!!picking}
        kinds={[picking ?? "character"]}
        project={project}
        action="Add to the film"
        onClose={() => setPicking(null)}
        onDone={(items) => {
          update(project.id, (d) => {
            for (const i of items) {
              if (i.kind === "character") bringCharacter(d, i);
              else if (i.kind === "place") bringPlace(d, i);
            }
          });
        }}
      />
    </div>
  );
}
