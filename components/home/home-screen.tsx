"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { saveIdea } from "@/lib/idea-draft";
import { Round, STEP_LOOK } from "@/components/film/look";
import { STEPS, type Step } from "@/lib/film/types";

const STEP_TEXT: Record<Step, string> = {
  script: "Your idea becomes scenes and beats: what is seen, what is said and what is heard.",
  world: "Characters and places, first in 2D. Set how heavy and how rubbery each body is.",
  animatic: "Every scene laid out for you: placed, framed, cut and voiced as still drawings.",
  motion: "Go in scene by scene and make the drawings move.",
  export: "Save the film, or have the shots rendered by different AI video models.",
};

export function HomeScreen() {
  const router = useRouter();
  const [idea, setIdea] = useState("");

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    saveIdea(idea.trim());
    router.push("/studio");
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[520px] bg-background pb-10">
      <header className="flex items-center justify-between px-5 pb-2 pt-[max(env(safe-area-inset-top),16px)]">
        <Wordmark />
        <Link href="/studio" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-brand-800 shadow-sm">
          My projects
        </Link>
      </header>

      <main className="px-5">
        <section className="mt-2 rounded-[28px] bg-brand-gradient p-5 shadow-card">
          <h1 className="text-[36px] font-extrabold leading-[1.02] tracking-[-0.035em] text-[#16210c]">Direct it before you generate it.</h1>
          <form onSubmit={start} className="mt-5 rounded-[22px] bg-white p-2">
            <textarea
              aria-label="Your idea"
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Describe your film in a sentence, or paste the whole story"
              className="block w-full resize-none rounded-[16px] px-3 py-2 text-base leading-relaxed outline-none placeholder:text-muted-foreground"
            />
            <Button type="submit" variant="dark" size="lg" className="w-full rounded-[18px]">
              Start <ArrowRight weight="bold" />
            </Button>
          </form>
        </section>

        <h2 className="mt-9 text-xl font-extrabold tracking-tight">From idea to film in five steps</h2>
        <ol className="mt-2 divide-y divide-border">
          {STEPS.map((step) => (
            <li key={step} className="flex gap-4 py-4">
              <Round icon={STEP_LOOK[step].icon} color={STEP_LOOK[step].color} className="size-10" />
              <div>
                <h3 className="font-extrabold leading-tight">{STEP_LOOK[step].label}</h3>
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{STEP_TEXT[step]}</p>
              </div>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
