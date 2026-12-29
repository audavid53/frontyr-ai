"use client";
// Which AI does the work. One press in any prompt box for the writing and acting model; all three kinds in the settings.
import { useState } from "react";
import { Brain, CaretDown, GearSix } from "@phosphor-icons/react";
import { Popover } from "@/components/beats/fields";
import { Sheet } from "@/components/ui/sheet";
import { useAiChoice } from "@/lib/ai-choice";
import { IMAGE_CHOICES, TEXT_MODELS } from "@/lib/ai-options";
import { useCredits } from "@/lib/use-credits";
import { cn } from "@/lib/utils";
import { perSecond, VIDEO_OPTIONS, type VideoOptionId } from "@/lib/video-options";

function Option({ on, label, side, blurb, off, onPick }: { on: boolean; label: string; side?: string; blurb: string; off?: boolean; onPick: () => void }) {
  return (
    <button role="radio" aria-checked={on} disabled={off} onClick={onPick} className={cn("mb-1 block w-full rounded-xl px-3 py-2 text-left disabled:opacity-45", on ? "bg-brand-100" : "hover:bg-black/5")}>
      <span className="flex items-baseline gap-2 text-[13px] font-bold"><span className="flex-1">{label}</span>{side ? <span className="text-xs font-semibold text-muted-foreground">{side}</span> : null}</span>
      <span className="block text-xs leading-snug text-muted-foreground">{off ? "Not set up on this server." : blurb}</span>
    </button>
  );
}
function TextOptions({ onPick }: { onPick?: () => void }) {
  const { text, set } = useAiChoice();
  return <div role="radiogroup" aria-label="Writing and acting model">{TEXT_MODELS.map((m) => <Option key={m.id} on={m.id === text} label={m.label} side={m.name} blurb={m.blurb} onPick={() => (set({ text: m.id }), onPick?.())} />)}</div>;
}

export function ModelPicker({ up = true }: { up?: boolean }) {
  const text = useAiChoice((s) => s.text);
  return (
    <Popover label="AI model" up={up} button={<><Brain weight="fill" className="size-4 text-[#8b6cf6]" /> {TEXT_MODELS.find((m) => m.id === text)?.label} <CaretDown weight="bold" className="size-3" /></>} className="w-72 text-foreground">
      {(close) => <TextOptions onPick={close} />}
    </Popover>
  );
}

export function ModelSettings() {
  const [open, setOpen] = useState(false);
  const { image, video, set } = useAiChoice();
  const { images, videoOptions } = useCredits();
  const head = "mb-1.5 mt-5 text-sm font-extrabold first:mt-0";
  return (
    <>
      <button aria-label="AI models" title="AI models" onClick={() => setOpen(true)} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-black/5"><GearSix weight="fill" className="size-5" /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title="AI models">
        <h3 className={head}>Script, acting and matching</h3>
        <TextOptions />
        <p className="px-3 text-xs text-muted-foreground">If your OpenAI account has no access to a model yet, GPT-5.5 is used instead.</p>
        <h3 className={head}>Pictures and storyboard</h3>
        <div role="radiogroup" aria-label="Image model">{IMAGE_CHOICES.map((m) => <Option key={m.id} on={m.id === image} label={m.label} blurb={m.blurb} off={!images[m.id]} onPick={() => set({ image: m.id })} />)}</div>
        <h3 className={head}>Video, for new films</h3>
        <div role="radiogroup" aria-label="Video model">
          {(Object.keys(VIDEO_OPTIONS) as VideoOptionId[]).filter((id) => videoOptions.includes(id)).map((id) => <Option key={id} on={id === video} label={VIDEO_OPTIONS[id].label} side={`${perSecond(id)} credits a second`} blurb={VIDEO_OPTIONS[id].note} onPick={() => set({ video: id })} />)}
          {videoOptions.length ? null : <p className="px-3 text-xs text-muted-foreground">No video model is set up on this server.</p>}
        </div>
      </Sheet>
    </>
  );
}
