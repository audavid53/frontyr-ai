"use client";
// Small controls shared by the side panel and the inspector.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

const Folded = createContext(false);
/** Everything one can do without. Inside it, each section is one line until it is opened. */
export function FineTune({ children, title = "Fine-tune" }: { children: React.ReactNode; title?: string }) {
  return (
    <details className="group/fine">
      <summary className="flex h-12 cursor-pointer list-none items-center border-b border-border px-4 text-[13px] font-bold hover:bg-black/[0.03] [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{title}</span>
        <CaretDown weight="bold" className="size-3.5 transition group-open/fine:rotate-180" />
      </summary>
      <div className="bg-black/[0.015]">
        <Folded.Provider value>{children}</Folded.Provider>
      </div>
    </details>
  );
}

/** A button with a small panel over the page. Escape or a press elsewhere closes it. */
export function Popover({ button, label, children, className, up, fixed }: { button: React.ReactNode; label: string; children: (close: () => void) => React.ReactNode; className?: string; up?: boolean; /** Inside something that scrolls: placed on the page, so nothing cuts it off. */ fixed?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<DOMRect | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" aria-label={label} aria-expanded={open} onClick={(e) => (setAt(e.currentTarget.getBoundingClientRect()), setOpen(!open))} className="flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-xs font-semibold hover:bg-black/10">
        {button}
      </button>
      {open ? (
        <div role="dialog" aria-label={label} style={fixed && at ? { top: at.bottom + 6, left: at.left } : undefined} className={cn("z-50 max-h-[60dvh] overflow-y-auto rounded-[20px] bg-white p-2.5 shadow-card ring-1 ring-black/10", fixed ? "fixed" : up ? "absolute bottom-10 right-0" : "absolute right-0 top-10", className)}>
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

export function Section({ title, actions, children, className }: { title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  if (useContext(Folded))
    return (
      <details className={cn("group border-b border-border", className)}>
        <summary className="flex h-10 cursor-pointer list-none items-center px-4 text-[13px] font-semibold hover:bg-black/[0.03] [&::-webkit-details-marker]:hidden">
          <span className="flex-1">{title}</span>
          <CaretDown weight="bold" className="size-3 text-foreground/50 transition group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-3.5">
          {actions ? <div className="flex justify-end">{actions}</div> : null}
          {children}
        </div>
      </details>
    );
  return (
    <section className={cn("border-b border-border px-4 py-3.5", className)}>
      <header className="mb-2 flex min-h-7 items-center gap-1">
        <h3 className="flex-1 text-[13px] font-bold">{title}</h3>
        {actions}
      </header>
      {children}
    </section>
  );
}

/** A slider with its number. Dragging is shown live and stored on release. */
export function Slide({ label, value, min, max, step = 0.01, unit = "", format, onLive, onDone }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; format?: (v: number) => string; onLive: (v: number) => void; onDone: () => void }) {
  return (
    <label className="flex items-center gap-2 py-1 text-xs font-medium">
      <span className="w-[74px] shrink-0 text-foreground/75">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onLive(Number(e.target.value))} onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone} className="h-6 min-w-0 flex-1 accent-[var(--brand-600)]" />
      <span className="w-14 shrink-0 text-right text-[11px] tabular-nums">{format ? format(value) : `${value.toFixed(2)}${unit}`}</span>
    </label>
  );
}

export function Num({ label, value, step = 0.1, onDone }: { label: string; value: number; step?: number; onDone: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    const v = Number(text);
    if (text !== null && text.trim() && Number.isFinite(v)) onDone(v);
    setText(null);
  };
  return (
    <label className="block min-w-0 flex-1 text-[11px] font-medium text-foreground/70">
      {label}
      <input type="number" step={step} value={text ?? String(Math.round(value * 100) / 100)} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="mt-0.5 h-8 w-full rounded-lg border border-border bg-white px-2 text-xs text-foreground outline-none focus:border-brand-400" />
    </label>
  );
}

/** Text kept locally while typing, stored when you leave the field. */
export function Words({ value, onDone, placeholder, rows = 2, label }: { value: string; onDone: (v: string) => void; placeholder?: string; rows?: number; label: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <textarea
      aria-label={label}
      rows={rows}
      maxLength={2000}
      value={text ?? value}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== null && text !== value) onDone(text);
        setText(null);
      }}
      className="w-full resize-none rounded-xl border border-border bg-white px-3 py-2 text-[13px] leading-snug outline-none placeholder:text-muted-foreground focus:border-brand-400"
    />
  );
}

export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="flex items-center gap-2 py-1 text-xs font-medium">
      <span className="w-[74px] shrink-0 text-foreground/75">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-white px-2 text-xs font-semibold outline-none focus:border-brand-400">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Toggle({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} title={label} onClick={onClick} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition", on ? "bg-brand-100 text-brand-900" : "text-foreground/75 hover:bg-black/5")}>
      {children}
    </button>
  );
}
