"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Chair, ChatCircle, Cube, FilmSlate, Flask, PersonSimpleRun, Plus, SignOut, Trash } from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/chip";
import { toast } from "@/components/ui/toast";
import { useProjects } from "@/lib/store";
import { useMe } from "@/lib/use-me";
import { PaymentReturn } from "./top-up";
import { isSample, refreshedSample, SAMPLES } from "@/lib/sample-registry";
import { PALM_SAMPLE_ID } from "@/lib/beats/sample-palm";
import { CHAIR_SAMPLE_ID } from "@/lib/beats/sample-chair";
import { SITS_SAMPLE_ID } from "@/lib/beats/sample-sits";
import { blankAnimation } from "@/lib/beats/project";
import { PHASES } from "@/lib/types";
import { api } from "@/lib/api";
import { pullRemoteProjects } from "@/lib/sync";

const TILES: Record<string, { background: string; icon: React.ReactNode }> = {
  [PALM_SAMPLE_ID]: { background: "linear-gradient(160deg,#ffb27a,#e4532f)", icon: <PersonSimpleRun weight="fill" /> },
  [CHAIR_SAMPLE_ID]: { background: "linear-gradient(160deg,#7fc6c0,#2f6f73)", icon: <ChatCircle weight="fill" /> },
  [SITS_SAMPLE_ID]: { background: "linear-gradient(160deg,#c7b2f7,#6b4fc9)", icon: <Chair weight="fill" /> },
  "sample-lab-short": { background: "linear-gradient(160deg,#b4e05a,#4e9a1a)", icon: <Flask weight="fill" /> },
};

export function StudioHome() {
  const router = useRouter();
  const me = useMe();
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

  const newAnimation = () => {
    const p = blankAnimation();
    put(p);
    router.push(`/studio/${p.id}`);
  };

  const signOut = async () => {
    await api("/api/auth/signout", {});
    window.location.href = "/";
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[520px] px-5 pb-32 pt-[max(env(safe-area-inset-top),16px)]">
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

      <h1 className="mt-6 text-[28px] font-extrabold tracking-tight">Hi {me?.user?.name?.split(" ")[0] ?? "director"}</h1>
      <p className="text-sm text-muted-foreground">Pick up where you left off, or start something new.</p>

      {me && !me.features.ai ? (
        <div className="mt-4 rounded-2xl border border-amber/40 bg-amber/10 p-3 text-xs leading-relaxed text-[#8a5a00]">
          <b>Offline mode.</b> No OpenAI key is configured, so generation uses built-in drafts. Add <code>OPENAI_API_KEY</code> to enable real scripts, images, voices and vision checks.
        </div>
      ) : null}

      <div className="mt-5 space-y-2.5">
        {SAMPLES.map((sm, i) => (
          <button key={sm.id} onClick={() => openSample(sm.id)} className="flex w-full items-center gap-3 rounded-[22px] bg-white p-3 text-left shadow-sm transition active:scale-[0.99]">
            <span className="grid size-14 place-items-center rounded-2xl text-white [&>svg]:size-7" style={{ background: TILES[sm.id]?.background ?? "linear-gradient(160deg,#d4d7db,#6b7075)" }}>
              {TILES[sm.id]?.icon ?? <Cube weight="fill" />}
            </span>
            <span className="flex-1">
              <span className="flex items-center gap-2 text-[15px] font-bold">
                {sm.title} <Badge>Sample</Badge>
              </span>
              <span className="block text-xs text-muted-foreground">{sm.blurb}</span>
            </span>
          </button>
        ))}
      </div>

      <h2 className="mb-3 mt-7 text-lg font-bold">Your projects</h2>
      {!hydrated ? (
        <div className="h-24 animate-pulse rounded-[22px] bg-white/70" />
      ) : list.filter((p) => !isSample(p.id)).length === 0 ? (
        <div className="rounded-[22px] border-2 border-dashed border-brand-200 p-6 text-center text-sm text-muted-foreground">
          <FilmSlate weight="fill" className="mx-auto mb-2 size-9 text-brand-400" />
          No projects yet. Start with an idea.
        </div>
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
                        <Badge>{p.engine === "beats" ? "Animation" : PHASES[phase]?.label}</Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {p.aspect} · {p.type}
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

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] bg-gradient-to-t from-background via-background to-transparent px-5 pb-[max(env(safe-area-inset-bottom),18px)] pt-6">
        <div className="flex gap-2">
          <Button variant="primary" size="lg" className="flex-1" disabled={!hydrated} onClick={newAnimation}>
            <Plus weight="bold" /> New animation
          </Button>
          <Button size="lg" onClick={() => router.push("/studio/new")}>
            From an idea
          </Button>
        </div>
      </div>
    </div>
  );
}
