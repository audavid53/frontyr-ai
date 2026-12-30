"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Books, CaretRight, Chair, ChatCircle, Cube, Flask, MagicWand, PersonSimpleRun, SignOut, Trash, TreePalm } from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/chip";
import { toast } from "@/components/ui/toast";
import { useProjects } from "@/lib/store";
import { clearIdea, readIdea } from "@/lib/idea-draft";
import { useMe } from "@/lib/use-me";
import { PaymentReturn } from "./top-up";
import { isSample, refreshedSample, SAMPLES } from "@/lib/sample-registry";
import { PALM_SAMPLE_ID } from "@/lib/beats/sample-palm";
import { CHAIR_SAMPLE_ID } from "@/lib/beats/sample-chair";
import { RUN_SAMPLE_ID } from "@/lib/beats/sample-run";
import { SITS_SAMPLE_ID } from "@/lib/beats/sample-sits";
import { blankAnimation } from "@/lib/beats/project";
import { PHASES } from "@/lib/types";
import { api } from "@/lib/api";
import { useView } from "@/components/beats/state";
import { STEP_LOOK } from "@/components/film/look";
import { pullRemoteProjects } from "@/lib/sync";
import { CastRow } from "@/components/saved/cast-row";
import { SavedPicture, type Shown } from "@/components/saved/picture";
import { startWith, type Saved } from "@/lib/saved/items";
import { useSaved } from "@/lib/saved/store";
import { useLibrarySync } from "@/lib/saved/sync";

const TILES: Record<string, { background: string; icon: React.ReactNode }> = {
  [RUN_SAMPLE_ID]: { background: "linear-gradient(160deg,#6fe0d5,#1d8f86)", icon: <PersonSimpleRun weight="fill" /> },
  [PALM_SAMPLE_ID]: { background: "linear-gradient(160deg,#ffb27a,#e4532f)", icon: <TreePalm weight="fill" /> },
  [CHAIR_SAMPLE_ID]: { background: "linear-gradient(160deg,#7fc6c0,#2f6f73)", icon: <ChatCircle weight="fill" /> },
  [SITS_SAMPLE_ID]: { background: "linear-gradient(160deg,#c7b2f7,#6b4fc9)", icon: <Chair weight="fill" /> },
  "sample-lab-short": { background: "linear-gradient(160deg,#b4e05a,#4e9a1a)", icon: <Flask weight="fill" /> },
};

const TRY = ["Two robots argue over the last battery", "A knight finds the dragon asleep, and tiptoes past it", "A girl races the rain home with her kite"];

export function StudioHome() {
  const router = useRouter();
  const [text, setText] = useState("");
  // What was typed on the front page is still there after signing in.
  useEffect(() => {
    const id = setTimeout(() => setText((now) => now || readIdea()), 0);
    return () => clearTimeout(id);
  }, []);
  const me = useMe();
  const saved = useSaved();
  const [cast, setCast] = useState<Saved[]>([]);
  useLibrarySync();
  const { projects, hydrated, put, remove } = useProjects();
  const list = useMemo(() => Object.values(projects).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [projects]);

  useEffect(() => {
    if (hydrated && me?.user && !me.user.guest && me.features.db) pullRemoteProjects().catch(() => {});
  }, [hydrated, me]);

  const openSample = (id: string) => {
    // An older copy of the sample is replaced by the current one.
    const fresh = refreshedSample(id, projects[id]);
    if (fresh) put(fresh);
    router.push(`/studio/${id}`);
  };

  /** Into the editor. A story becomes a script first; one moment goes straight to the stage. */
  const start = (words: string, how: "script" | "motion") => {
    const p = blankAnimation();
    p.film!.step = how;
    startWith(p, cast, how === "motion");
    const line = (words.trim().split("\n").find((l) => l.trim() && !/^\s*(?:INT|EXT|I\/E)[.\s/]/i.test(l)) ?? "").trim().split(/[.!?]/)[0];
    if (line) Object.assign(p, { idea: words.trim(), title: (line[0].toUpperCase() + line.slice(1)).slice(0, 48) });
    put(p);
    useView.getState().set(how === "script" ? { write: words.trim() || null, ask: null } : { ask: words.trim() || null, write: null });
    clearIdea();
    router.push(`/studio/${p.id}`);
  };

  const signOut = async () => {
    await api("/api/auth/signout", {});
    window.location.href = "/";
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[720px] px-5 pb-16 pt-[max(env(safe-area-inset-top),16px)]">
      <PaymentReturn />
      <header className="flex items-center justify-between">
        <Wordmark />
        <div className="flex items-center gap-2">
          {me?.user?.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={me.user.picture} alt="" className="size-8 rounded-full" referrerPolicy="no-referrer" />
          ) : (
            <span className="grid size-8 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">{me?.user?.name?.[0] ?? "·"}</span>
          )}
          <Button size="iconSm" variant="ghost" onClick={signOut} aria-label="Sign out">
            <SignOut weight="bold" />
          </Button>
        </div>
      </header>

      <h1 className="mt-[8vh] text-[32px] font-extrabold leading-tight tracking-tight">What is the film about?</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (hydrated) start(text, "script");
        }}
        className="mt-4 rounded-[28px] border-2 border-border bg-white p-3.5 focus-within:border-brand-500"
      >
        <textarea
          aria-label="What is the film about?"
          rows={3}
          maxLength={60_000}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
          placeholder="A courier races over rooftops with one hot soup. A pigeon wants it."
          className="field-sizing-content max-h-[40dvh] w-full resize-none bg-transparent px-1 text-lg leading-snug outline-none placeholder:text-muted-foreground"
        />
        <CastRow
          cast={cast.flatMap((i): (Shown & { id: string })[] => (i.kind === "character" ? [{ kind: i.kind, id: i.id, x: i.character }] : i.kind === "place" ? [{ kind: i.kind, id: i.id, x: i.place }] : []))}
          onRemove={(id) => setCast((l) => l.filter((x) => x.id !== id))}
          onAdd={(items) => setCast((l) => [...l, ...items.filter((i) => !l.some((x) => x.id === i.id))])}
        />
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <Button className="rounded-full" disabled={!hydrated} onClick={() => start(text, "motion")}>
            <PersonSimpleRun weight="fill" className="text-[#ff7a59]" /> {text.trim() ? "Animate it as one moment" : "Start on an empty stage"}
          </Button>
          <Button type="submit" variant="primary" className="rounded-full" disabled={!hydrated}>
            <MagicWand weight="fill" /> Write the script
          </Button>
        </div>
      </form>
      {text ? null : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {TRY.map((x) => (
            <button key={x} onClick={() => setText(x)} className="rounded-full border border-border bg-white px-3 py-1.5 text-left text-xs font-semibold hover:border-brand-400">
              {x}
            </button>
          ))}
        </div>
      )}
      {me && !me.features.ai ? <p className="mt-3 text-xs leading-relaxed text-muted-foreground">No OpenAI key is set, so the app splits your own words into scenes and beats and understands plain actions only. Add <code>OPENAI_API_KEY</code> for scripts from an idea and acting drawn for your scene.</p> : null}

      <h2 className="mb-3 mt-9 text-sm font-bold">Your library</h2>
      <Link href="/studio/library" className="flex items-center gap-3 rounded-[22px] bg-white p-3 shadow-sm">
        {saved.length ? (
          <span className="flex shrink-0 -space-x-3">
            {saved.slice(0, 4).map((i) => <SavedPicture key={i.id} item={i} className="size-12 rounded-full ring-[3px] ring-white" />)}
          </span>
        ) : (
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-800"><Books weight="fill" className="size-6" /></span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">Characters, places and scenes</span>
          <span className="block text-xs text-muted-foreground">{saved.length ? `${saved.length} saved, ready for any film` : "Keep them here and use them in any film"}</span>
        </span>
        <CaretRight weight="bold" className="size-4 text-muted-foreground" />
      </Link>

      {!hydrated || list.some((p) => !isSample(p.id)) ? (
        <>
<h2 className="mb-3 mt-9 text-sm font-bold">Your projects</h2>
      {!hydrated ? (
        <div className="h-24 animate-pulse rounded-[22px] bg-white/70" />
      ) : (
        <ul className="space-y-2.5">
          {list
            .filter((p) => !isSample(p.id))
            .map((p) => {
              const phase = PHASES.findIndex((x) => x.id === p.phase);
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-[22px] bg-white p-3 shadow-sm">
                  <Link href={`/studio/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-lg font-extrabold text-white">{p.title.slice(0, 1)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold">{p.title}</span>
                      <span className="mt-1 flex items-center gap-1.5">
                        <Badge>{p.film ? `${p.film.scenes.length} ${p.film.scenes.length === 1 ? "scene" : "scenes"}, ${STEP_LOOK[p.film.step].label.toLowerCase()}` : PHASES[phase]?.label}</Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {p.film ? p.aspect : `${p.aspect} · ${p.type}`}
                        </span>
                      </span>
                      <span className={p.engine === "beats" ? "hidden" : "mt-1.5 flex gap-1"}>
                        {PHASES.map((x, i) => (
                          <span key={x.id} className="h-1 w-6 rounded-full" style={{ background: i <= phase ? "var(--brand-500)" : "var(--brand-100)" }} />
                        ))}
                      </span>
                    </span>
                  </Link>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={`Delete ${p.title}`}
                    onClick={() => {
                      if (!confirm(`Delete “${p.title}”? This can't be undone.`)) return;
                      remove(p.id);
                      if (me?.features.db && !me.user?.guest) api(`/api/projects/${p.id}`, undefined, "DELETE").catch(() => {});
                      toast("Project deleted");
                    }}
                  >
                    <Trash weight="fill" className="text-muted-foreground" />
                  </Button>
                </li>
              );
            })}
        </ul>
      )}
        </>
      ) : null}

      <h2 className="mb-3 mt-9 text-sm font-bold">Open an example</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {SAMPLES.map((sm) => (
          <button key={sm.id} title={sm.blurb} onClick={() => openSample(sm.id)} className="flex items-center gap-3 rounded-2xl bg-white p-2 text-left shadow-sm transition active:scale-[0.99]">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white [&>svg]:size-5" style={{ background: TILES[sm.id]?.background ?? "linear-gradient(160deg,#d4d7db,#6b7075)" }}>
              {TILES[sm.id]?.icon ?? <Cube weight="fill" />}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{sm.title}</span>
          </button>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Looking for the earlier film planner?{" "}
        <Link href="/studio/new" className="font-semibold text-brand-800 underline underline-offset-2">
          It is still here
        </Link>
      </p>
    </div>
  );
}
