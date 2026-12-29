"use client";
// What can be brought into a scene: the characters of the story, stand-in people, and simple things.
import { Person } from "@phosphor-icons/react";
import { elementFromCharacter } from "@/lib/beats/direct";
import { makeElement } from "@/lib/beats/make";
import { OBJECTS, PEOPLE } from "@/lib/beats/cast";
import type { AnimElement } from "@/lib/beats/types";
import { mainPicture } from "@/lib/world";
import { bring } from "./prompt-bar";
import { Section } from "./fields";
import { useEditorApi, useView } from "./state";

/* ───────────── elements ───────────── */

/** Free ground beside whoever is already there. */
function spot(els: AnimElement[]): [number, number, number] {
  for (let i = 0; i < 40; i++) {
    const x = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.1;
    if (els.every((e) => e.attach || Math.hypot(e.pos[0] - x, e.pos[2]) > 0.9)) return [x, 0, 0];
  }
  return [0, 0, -2];
}

export function ElementsPanel() {
  const { doc, project, edit, aspect } = useEditorApi();
  const add = (el: AnimElement) => {
    edit((d) => {
      bring(d, [el], aspect);
    });
    useView.getState().set({ sel: { kind: "element", id: el.id } });
  };
  const count = (name: string) => {
    const n = doc.elements.filter((e) => e.name === name || e.name.startsWith(`${name} `)).length;
    return n ? `${name} ${n + 1}` : name;
  };
  const cast = project.characters.filter((c) => !doc.elements.some((e) => e.refId === c.id));
  return (
    <>
      {cast.length ? (
        <Section title="From your World">
          <div className="grid grid-cols-3 gap-2">
            {cast.map((c) => (
              <Tile
                key={c.id}
                label={c.name}
                onClick={() => {
                  const e = elementFromCharacter(project, c.id, doc.elements.filter((x) => x.kind === "character").length);
                  if (e) add({ ...e, ...c.body, pos: spot(doc.elements) });
                }}
              >
                {mainPicture(c) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mainPicture(c)} alt="" className="size-full object-cover" />
                ) : (
                  <Person weight="fill" className="size-9" style={{ color: c.color }} />
                )}
              </Tile>
            ))}
          </div>
        </Section>
      ) : null}
      <Section title="Characters">
        <div className="grid grid-cols-3 gap-2">
          {PEOPLE.map((p) => (
            <Tile key={p.name} label={p.name} onClick={() => add(makeElement({ kind: "character", ...p.make, name: count(p.name), pos: spot(doc.elements) }))}>
              <BallFigure el={p.make} />
            </Tile>
          ))}
        </div>
      </Section>
      <Section title="Objects">
        <div className="grid grid-cols-3 gap-2">
          {OBJECTS.map((p) => (
            <Tile key={p.name} label={p.name} onClick={() => add(makeElement({ kind: "prop", ...p.make, name: count(p.name), pos: spot(doc.elements) }))}>
              <ObjectIcon el={p.make} />
            </Tile>
          ))}
        </div>
      </Section>
    </>
  );
}

function Tile({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="group rounded-2xl border border-border bg-white p-1.5 text-center transition hover:border-brand-400 active:scale-[0.97]">
      <span className="grid h-16 place-items-center overflow-hidden rounded-xl bg-muted">{children}</span>
      <span className="mt-1 block truncate text-xs font-semibold">{label}</span>
    </button>
  );
}
export function BallFigure({ el }: { el: Partial<AnimElement> }) {
  const w = el.build === "stocky" ? 1.3 : el.build === "slim" ? 0.8 : 1;
  const k = ((el.height ?? 1.7) / 1.9) * 54;
  const y = (v: number) => 60 - v * k;
  const c = el.color;
  const dressed = !el.cloth || el.cloth === "outfit";
  return (
    <svg viewBox="0 0 60 64" className="h-full" aria-hidden>
      {el.cloth === "cape" ? <path d={`M${30 - 7 * w} ${y(0.72)} L${30 - 13 * w} ${y(0.15)} H${30 + 13 * w} L${30 + 7 * w} ${y(0.72)}Z`} fill={el.accent} /> : null}
      <g stroke={c} strokeWidth={k * 0.075 * w} strokeLinecap="round" fill="none">
        <path d={`M${30 - 4 * w} ${y(0.44)} L${30 - 5 * w} ${y(0.05)} M${30 + 4 * w} ${y(0.44)} L${30 + 5 * w} ${y(0.05)}`} />
        <path d={`M${30 - 7 * w} ${y(0.71)} L${30 - 11 * w} ${y(0.44)} M${30 + 7 * w} ${y(0.71)} L${30 + 11 * w} ${y(0.44)}`} />
      </g>
      <circle cx={30} cy={y(0.47)} r={k * 0.115 * w} fill={el.cloth === "skirt" || el.cloth === "cape" ? el.accent : dressed ? "#3d4a5c" : c} />
      <circle cx={30} cy={y(0.67)} r={k * 0.122 * w} fill={dressed ? el.accent : c} />
      <circle cx={30} cy={y(0.89)} r={k * 0.108} fill={c} />
      {el.hair !== "none" ? <circle cx={30} cy={y(1)} r={k * 0.05} fill="#3a2a20" /> : null}
    </svg>
  );
}
function ObjectIcon({ el }: { el: Partial<AnimElement> }) {
  const [w = 1, h = 1] = el.size ?? [];
  const k = 44 / Math.max(w, h);
  const W = Math.max(5, w * k);
  const H = h * k;
  if (el.shape === "tree")
    return (
      <svg viewBox="0 0 60 60" className="h-full" aria-hidden>
        <path d="M27 56 29 20h3l2 36z" fill={el.color} />
        <path d="M30 20C20 10 12 14 8 22c8-4 14-4 22-2 8-2 14-2 22 2-4-8-12-12-22-2Zm0 0C28 10 22 6 16 7c6 3 10 7 14 13 4-6 8-10 14-13-6-1-12 3-14 13Z" fill="#5f9a3a" />
      </svg>
    );
  return (
    <svg viewBox="0 0 60 60" className="h-full" aria-hidden>
      {el.shape === "sphere" ? <circle cx={30} cy={30} r={18} fill={el.color} /> : el.shape === "cone" ? <path d="M30 8 46 50H14Z" fill={el.color} /> : el.shape === "car" ? <path d="M6 40v-9l9-2 6-9h17l8 9 8 3v8h-5a6 6 0 0 1-12 0H23a6 6 0 0 1-12 0Z" fill={el.color} /> : <rect x={30 - W / 2} y={52 - H} width={W} height={H} rx={2} fill={el.color} />}
    </svg>
  );
}
