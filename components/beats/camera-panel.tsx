"use client";
// How the camera moves through a shot: a ready-made move, how its speed is shared out, and how far it goes.
import { Button } from "@/components/ui/button";
import { CAMERA_MOVE_INFO } from "@/lib/beats/camera-moves";
import { CAMERA_MOVES, type CameraMoveId, type Shot } from "@/lib/beats/types";
import { cn } from "@/lib/utils";
import { Section, Slide } from "./fields";
import { EasePicker } from "./pose-panel";
import { useEditorApi, usePlayer } from "./state";

export function CameraMovePanel({ shot: s, row }: { shot: Shot; row?: boolean }) {
  const { edit, live, commit } = useEditorApi();
  const change = (fn: (x: Shot) => void) =>
    edit((d) => {
      const x = d.shots.find((y) => y.id === s.id);
      if (x) fn(x);
    });
  const play = () => {
    usePlayer.getState().seek(s.start);
    usePlayer.getState().play(true);
  };
  const pick = (id: CameraMoveId | null) => {
    change((x) => {
      x.cameraEnd = undefined;
      x.move = id ? { id, amount: x.move?.amount ?? 1, ...(x.move?.reverse ? { reverse: true } : {}) } : undefined;
    });
    if (id) play();
  };
  return (
    <Section title="Camera move">
      <div className={row ? "flex gap-1.5 overflow-x-auto pb-1 [&>button]:w-[92px] [&>button]:shrink-0" : "grid grid-cols-3 gap-1.5"}>
        <button aria-pressed={!s.move} onClick={() => pick(null)} className={cn("rounded-lg border-2 p-1 text-center text-[11px] font-semibold leading-tight", !s.move ? "border-brand-500 bg-brand-50" : "border-transparent bg-muted hover:bg-brand-50")}>
          <MoveIcon id={null} />
          None
        </button>
        {CAMERA_MOVES.map((id) => (
          <button key={id} aria-pressed={s.move?.id === id} title={CAMERA_MOVE_INFO[id].blurb} onClick={() => pick(id)} className={cn("rounded-lg border-2 p-1 text-center text-[11px] font-semibold leading-tight", s.move?.id === id ? "border-brand-500 bg-brand-50" : "border-transparent bg-muted hover:bg-brand-50")}>
            <MoveIcon id={id} />
            {CAMERA_MOVE_INFO[id].label}
          </button>
        ))}
      </div>
      {s.move ? <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{CAMERA_MOVE_INFO[s.move.id].blurb}</p> : null}
      {s.move || s.cameraEnd ? (
        <div className="mt-2">
          <p className="mb-1 text-xs font-medium text-foreground/75">Spacing of the move</p>
          <EasePicker value={s.spacing ?? "ease-in-out"} onChange={(v) => (change((x) => void (x.spacing = v)), play())} />
        </div>
      ) : null}
      {s.move && s.move.id !== "pov" && s.move.id !== "selfie" ? (
        <>
          <Slide label="How far" value={s.move.amount} min={0.25} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onLive={(v) => live((d) => { const x = d.shots.find((y) => y.id === s.id); if (x?.move) x.move.amount = v; })} onDone={commit} />
          <Button size="sm" variant={s.move.reverse ? "soft" : "ghost"} aria-pressed={!!s.move.reverse} onClick={() => (change((x) => void (x.move!.reverse = !x.move!.reverse)), play())}>
            Play it backwards
          </Button>
        </>
      ) : null}
    </Section>
  );
}

/** The path of the camera, seen from above or from the side; the green dot is the subject. */
const PATHS: Record<CameraMoveId, string> = {
  "push-in": "M24 27V17",
  "pull-back": "M24 16V27",
  "close-up": "M24 28V13",
  "side-tracking": "M8 24H38",
  "backward-tracking": "M24 15V27M20 6l4 4 4-4",
  "vertical-arc": "M8 22A17 17 0 0 1 24 4",
  "arc-180": "M8 13a16 14 0 0 0 32 0",
  "arc-360": "M24 25a13 11 0 1 1 5-1",
  pendulum: "M9 14a16 12 0 0 0 30 0a16 12 0 0 1-30 0",
  "crane-down": "M9 4C9 15 13 22 20 24",
  drone: "M20 21C14 19 9 13 7 4",
  fpv: "M5 5C10 24 22 27 28 17S36 6 43 10",
  pov: "M24 10V26M17 26 24 10 31 26",
  selfie: "M27 14 35 21",
};
function MoveIcon({ id }: { id: CameraMoveId | null }) {
  return (
    <svg viewBox="0 0 48 30" className="mb-1 w-full rounded bg-white" aria-hidden>
      <defs>
        <marker id={`cam-${id}`} viewBox="0 0 6 6" refX={4} refY={3} markerWidth={4.5} markerHeight={4.5} orient="auto">
          <path d="M0 0 6 3 0 6Z" fill="var(--brand-700)" />
        </marker>
      </defs>
      <circle cx={24} cy={10} r={3.6} fill="#8ecb3c" />
      {id ? <path d={PATHS[id]} fill="none" stroke="var(--brand-700)" strokeWidth={2} strokeLinecap="round" markerEnd={`url(#cam-${id})`} /> : <rect x={20} y={21} width={8} height={5} rx={1} fill="var(--brand-700)" />}
    </svg>
  );
}
