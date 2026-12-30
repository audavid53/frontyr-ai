"use client";
// Layout from above: who stands where when the shot opens, where they travel, and what the camera takes in.
// Drag people, the camera or the point it looks at.
import { useMemo, useState } from "react";
import { compose, shotCamera } from "@/lib/beats/compose";
import { bodyAt, propAt } from "@/lib/beats/engine";
import { heldShot } from "@/lib/beats/make";
import type { Shot } from "@/lib/beats/types";
import { letGo, mayEdit, useEditorApi, usePlayer, useView } from "./state";

const RAD = Math.PI / 180;

export function PlanView() {
  const { doc, compiled, aspect, live, commit } = useEditorApi();
  const sel = useView((s) => s.sel);
  const set = useView((s) => s.set);
  const t = usePlayer((s) => (s.playing ? Math.round(s.t * 12) / 12 : s.t));
  const [zoom, setZoom] = useState(1);
  const shot = (sel?.kind === "shot" ? doc.shots.find((s) => s.id === sel.id) : undefined) ?? heldShot(doc, t);

  const people = useMemo(
    () =>
      doc.elements.map((el) => {
        const at = shot?.start ?? 0;
        const place = (x: number): [number, number] => {
          if (el.kind === "character") {
            const b = bodyAt(compiled, el.id, x)!;
            return [b.root[0], b.root[2]];
          }
          const p = propAt(compiled, el.id, x).p;
          return [p[0], p[2]];
        };
        const n = 24;
        const way = Array.from({ length: n + 1 }, (_, i) => place(at + ((shot?.dur ?? 0) * i) / n));
        return { el, start: place(at + 0.001), yaw: el.kind === "character" ? bodyAt(compiled, el.id, at + 0.001)!.yaw : el.facing, way, travels: way.some((p) => Math.hypot(p[0] - way[0][0], p[1] - way[0][1]) > 0.15) };
      }),
    [doc.elements, compiled, shot],
  );

  // Fit the cast and the camera, measured when a shot is opened so nothing jumps while dragging.
  const view = useMemo(() => {
    const pts: [number, number][] = people.filter((p) => p.el.shape !== "tree" || p.el.kind === "character").flatMap((p) => p.way);
    if (shot) pts.push([shot.camera.pos[0], shot.camera.pos[2]]);
    if (!pts.length) pts.push([0, 0]);
    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[1]);
    const w = Math.max(8, Math.max(...xs) - Math.min(...xs) + 4, Math.max(...zs) - Math.min(...zs) + 3);
    return { x: (Math.max(...xs) + Math.min(...xs)) / 2, z: (Math.max(...zs) + Math.min(...zs)) / 2, w };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot?.id, doc.elements.length]);
  const W = view.w / zoom;

  if (!shot)
    return (
      <div className="grid size-full place-items-center rounded-xl bg-white p-6 text-center text-sm text-muted-foreground">
        <p className="max-w-[30ch]">Add a shot with the + on the Shots row to lay out its cast and camera.</p>
      </div>
    );

  const at = (e: { clientX: number; clientY: number }, on: SVGSVGElement): [number, number] => {
    const m = on.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };
  const drag = (move: (s: Shot, dx: number, dz: number) => void, click?: () => void) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const on = (e.currentTarget as SVGElement).ownerSVGElement;
    if (!on) return;
    const from = at(e.nativeEvent, on);
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!useView.getState().editing && !moved && Math.hypot(at(ev, on)[0] - from[0], at(ev, on)[1] - from[1]) >= W * 0.008) return void mayEdit();
      const p = at(ev, on);
      if (!moved && Math.hypot(p[0] - from[0], p[1] - from[1]) < W * 0.008) return;
      moved = true;
      live((d) => {
        const s = d.shots.find((x) => x.id === shot.id);
        if (s) move(s, p[0] - from[0], p[1] - from[1]);
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) commit();
      else click?.();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const cam = shotCamera(compiled, shot, Math.max(shot.start, Math.min(t, shot.start + shot.dur)));
  const dir = Math.atan2(cam.target[0] - cam.pos[0], cam.target[2] - cam.pos[2]);
  const half = Math.atan(Math.tan((cam.fov * RAD) / 2) * aspect);
  const far = Math.hypot(cam.target[0] - cam.pos[0], cam.target[2] - cam.pos[2]) * 1.6 + 1;
  const ray = (a: number) => `${cam.pos[0] + Math.sin(dir + a) * far},${cam.pos[2] + Math.cos(dir + a) * far}`;
  const u = W / 100;

  return (
    <div className="relative size-full overflow-hidden rounded-xl bg-white">
      <svg viewBox={`${view.x - W / 2} ${view.z - W / 2} ${W} ${W}`} className="size-full touch-none" role="img" aria-label={`Plan of ${shot.name} from above`} onWheel={(e) => setZoom((z) => Math.min(6, Math.max(0.3, z * Math.exp(-e.deltaY * 0.0015))))}>
        <defs>
          <pattern id="plan-grid" width={1} height={1} patternUnits="userSpaceOnUse">
            <path d="M1 0H0V1" fill="none" stroke="#dfe8d2" strokeWidth={u * 0.18} />
          </pattern>
        </defs>
        <rect x={view.x - 60} y={view.z - 60} width={120} height={120} fill="url(#plan-grid)" onClick={letGo} />
        <polygon points={`${cam.pos[0]},${cam.pos[2]} ${ray(half)} ${ray(-half)}`} fill="#3ba7f5" fillOpacity={0.13} />
        {[-1, 1].map((s) => (
          <line key={s} x1={cam.pos[0]} y1={cam.pos[2]} x2={cam.pos[0] + Math.sin(dir + (s * half) / 3) * far} y2={cam.pos[2] + Math.cos(dir + (s * half) / 3) * far} stroke="#3ba7f5" strokeOpacity={0.6} strokeWidth={u * 0.22} strokeDasharray={`${u} ${u}`} />
        ))}
        {people.map(({ el, start: [x, z], yaw, way, travels }) => {
          const on = shot.on.includes(el.id);
          const label = (r: number) => (
            <text x={x} y={z + r + u * 3.2} textAnchor="middle" fontSize={u * 2.7} fontWeight={on ? 800 : 600} fill="#16210c" className="pointer-events-none select-none">
              {el.name}
            </text>
          );
          if (el.kind === "prop" && el.attach) return null;
          if (el.kind === "prop")
            return (
              <g key={el.id} className="cursor-pointer" onPointerDown={drag((s, dx, dz) => void (s.marks[el.id] = { pos: [x + dx, s.marks[el.id]?.pos[1] ?? el.pos[1], z + dz], facing: el.facing }), () => set({ sel: { kind: "element", id: el.id } }))}>
                {el.shape === "tree" || el.shape === "sphere" || el.shape === "cylinder" || el.shape === "cone" ? <circle cx={x} cy={z} r={Math.max(el.size[0] / 2, u)} fill={el.color} /> : <rect x={x - el.size[0] / 2} y={z - el.size[2] / 2} width={Math.max(el.size[0], u * 1.5)} height={Math.max(el.size[2], u * 1.5)} fill={el.color} />}
                {el.shape === "tree" ? null : label(el.size[2] / 2)}
              </g>
            );
          const r = Math.max(el.height * 0.15, u * 1.6);
          return (
            <g key={el.id}>
              {travels ? <polyline points={way.map((p) => p.join(",")).join(" ")} fill="none" stroke={el.color} strokeWidth={u * 0.7} strokeLinecap="round" strokeDasharray={`${u * 0.1} ${u * 1.4}`} /> : null}
              {travels ? <circle cx={way.at(-1)![0]} cy={way.at(-1)![1]} r={r * 0.6} fill="none" stroke={el.color} strokeWidth={u * 0.5} /> : null}
              <g className="cursor-grab" onPointerDown={drag((s, dx, dz) => void (s.marks[el.id] = { ...s.marks[el.id], pos: [x + dx, bodyAt(compiled, el.id, shot.start + 0.001)!.root[1], z + dz], facing: s.marks[el.id]?.facing ?? yaw }), () => set({ sel: { kind: "element", id: el.id } }))}>
                <path d={`M ${x + Math.sin(yaw * RAD + 0.6) * r} ${z + Math.cos(yaw * RAD + 0.6) * r} L ${x + Math.sin(yaw * RAD) * r * 1.9} ${z + Math.cos(yaw * RAD) * r * 1.9} L ${x + Math.sin(yaw * RAD - 0.6) * r} ${z + Math.cos(yaw * RAD - 0.6) * r} Z`} fill={el.color} />
                <circle cx={x} cy={z} r={r} fill={el.color} stroke={on ? "#16210c" : "#fff"} strokeWidth={u * 0.5} />
                {label(r)}
              </g>
              {/* Turn: drag the small handle round. */}
              <circle
                cx={x + Math.sin(yaw * RAD) * r * 2.6}
                cy={z + Math.cos(yaw * RAD) * r * 2.6}
                r={u * 1.1}
                fill="#fff"
                stroke={el.color}
                strokeWidth={u * 0.5}
                className="cursor-crosshair"
                onPointerDown={drag((s, dx, dz) => void (s.marks[el.id] = { ...s.marks[el.id], pos: s.marks[el.id]?.pos ?? [x, bodyAt(compiled, el.id, shot.start + 0.001)!.root[1], z], facing: Math.round(Math.atan2(Math.sin(yaw * RAD) * r * 2.6 + dx, Math.cos(yaw * RAD) * r * 2.6 + dz) / RAD) }))}
              />
            </g>
          );
        })}
        <circle cx={cam.target[0]} cy={cam.target[2]} r={u * 1.3} fill="#fff" stroke="#1767ea" strokeWidth={u * 0.5} className="cursor-move" onPointerDown={drag((s, dx, dz) => ((s.rule = "free"), (s.cameraEnd = undefined), (s.move = undefined), (s.camera = { ...shot.camera, target: [shot.camera.target[0] + dx, shot.camera.target[1], shot.camera.target[2] + dz] })))} />
        <g className="cursor-grab" transform={`translate(${cam.pos[0]} ${cam.pos[2]}) rotate(${-dir / RAD})`} onPointerDown={drag((s, dx, dz) => ((s.rule = "free"), (s.cameraEnd = undefined), (s.move = undefined), (s.camera = { ...shot.camera, pos: [shot.camera.pos[0] + dx, shot.camera.pos[1], shot.camera.pos[2] + dz] })), () => set({ sel: { kind: "shot", id: shot.id } }))}>
          <rect x={-u * 2} y={-u * 3.2} width={u * 4} height={u * 4.4} rx={u * 0.8} fill="#1767ea" />
          <path d={`M ${-u * 1.2} ${u} L ${-u * 2} ${u * 3} H ${u * 2} L ${u * 1.2} ${u} Z`} fill="#1767ea" />
        </g>
      </svg>
      {shot.rule === "free" ? (
        <button
          className="absolute bottom-3 left-3 h-8 rounded-lg bg-brand-100 px-3 text-xs font-bold text-brand-900"
          onClick={() => {
            live((d) => {
              const s = d.shots.find((x) => x.id === shot.id);
              if (s) {
                s.rule = "thirds";
                s.camera = compose(compiled, { ...shot, rule: "thirds" }, aspect);
              }
            });
            commit();
          }}
        >
          Frame it on a third
        </button>
      ) : null}
    </div>
  );
}
