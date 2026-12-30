"use client";
/* eslint-disable react-hooks/immutability -- three.js objects are moved imperatively in useFrame (idiomatic R3F). */
// Directing a physical action on the stage: four drawings (start, wind-up, action, end), six handles on the one that
// is open, the others standing behind it, and what the physics makes of them.
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, LineDashedMaterial, LineSegments, Matrix4, Mesh, PerspectiveCamera, Quaternion, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bodyAt, carried, limbs, phases, rigTime, type BodyState, type Compiled } from "@/lib/beats/engine";
import { retime } from "@/lib/beats/actions";
import { rigWords, RIG_STAGE_LABEL } from "@/lib/beats/rig";
import type { RigHandle } from "@/lib/beats/rig-edit";
import { change as changeBeat, filledIn, goBy, insertBeat, ownerOf, posed, pull, timeAgain, WAY_LABEL, wayOf, WAYS } from "@/lib/beats/by-hand";
import { coverBeats } from "@/lib/beats/make";
import { allPhysical, isDrawn } from "@/lib/beats/physical";
import { END_POSES, poseOf } from "@/lib/beats/poses";
import { BALL_COLOR, RIG_BALLS, type Ball, type Beat, type RigPose } from "@/lib/beats/types";
import type { Vec3 } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn, uid } from "@/lib/utils";
import { Popover } from "./fields";
import { useEditorApi, usePlayer, useView, type EditorApi, type RigTab } from "./state";

const TABS: RigTab[] = ["start", "windup", "action", "end"];
const GHOST: Record<RigTab, string> = { start: "#8d9685", windup: "#4b7fd6", action: "#f08a24", end: "#5f9a3a" };

/** Seconds into the beat at which a drawing is on the stage. */
export const momentOf = (c: Compiled, b: Beat, tab: RigTab) => (tab === "start" ? 0 : (c.keys.get(b.id)?.find((k) => k.name === tab)?.t ?? 0));

/** The selected beat, when the physics plays it and the stage is showing the action. */
function useRigBeat() {
  const beat = useBodyBeat();
  return beat?.rig ? beat : undefined;
}
/** The selected beat of a character, whatever plays it. */
function useBodyBeat() {
  const { doc } = useEditorApi();
  const sel = useView((s) => s.sel);
  const mode = useView((s) => s.mode);
  const beat = mode === "action" && sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  return beat && doc.elements.find((e) => e.id === beat.el)?.kind === "character" ? beat : undefined;
}

const UP = new Vector3(0, 1, 0);
const ball = new SphereGeometry(1, 14, 10);
const tube = new CylinderGeometry(1, 1, 1, 10, 1, true);
/** One quiet, solid figure: enough to read a pose, too little to be mistaken for the character. */
function figure(s: BodyState): BufferGeometry {
  const H = s.height;
  const l = limbs(s);
  const b = s.balls;
  const parts: BufferGeometry[] = [];
  const m = new Matrix4();
  const q = new Quaternion();
  const dot = (p: Vec3, r: number) => parts.push(ball.clone().applyMatrix4(m.makeScale(r * H, r * H, r * H).setPosition(...p)));
  const rod = (a: Vec3, z: Vec3, r: number) => {
    const from = new Vector3(...a);
    const way = new Vector3(...z).sub(from);
    const L = way.length();
    if (L < 1e-4) return;
    parts.push(tube.clone().applyMatrix4(m.compose(from.addScaledVector(way, 0.5), q.setFromUnitVectors(UP, way.clone().normalize()), new Vector3(r * H, L, r * H))));
  };
  dot(b.head.p, 0.1);
  dot(b.chest.p, 0.105);
  dot(b.hips.p, 0.1);
  rod(b.hips.p, b.chest.p, 0.098);
  for (const x of ["L", "R"] as const) {
    const [hand, foot] = [b[`hand${x}`].p, b[`foot${x}`].p];
    const balls: [Vec3, number][] = [[l[`shoulder${x}`], 0.042], [l[`elbow${x}`], 0.032], [hand, 0.042], [l[`hip${x}`], 0.05], [l[`knee${x}`], 0.043], [foot, 0.046]];
    for (const [p, r] of balls) dot(p, r);
    const rods: [Vec3, Vec3, number][] = [[l[`shoulder${x}`], l[`elbow${x}`], 0.032], [l[`elbow${x}`], hand, 0.03], [l[`hip${x}`], l[`knee${x}`], 0.043], [l[`knee${x}`], foot, 0.038]];
    for (const [a, z, r] of rods) rod(a, z, r);
  }
  const all = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return all;
}

/** The other drawings, standing where they happen. */
export function Ghosts() {
  const { compiled } = useEditorApi();
  const beat = useRigBeat();
  const tab = useView((s) => s.tab);
  const on = useView((s) => s.ghosts) && !!tab;
  const playing = usePlayer((s) => s.playing);
  const list = useMemo(() => {
    if (!beat || !on || playing) return [];
    return TABS.filter((x) => x !== tab).flatMap((x) => {
      const s = bodyAt(compiled, beat.el, beat.start + momentOf(compiled, beat, x), true);
      return s ? [{ x, g: figure(s) }] : [];
    });
  }, [beat, on, playing, tab, compiled]);
  useEffect(() => () => list.forEach((l) => l.g.dispose()), [list]);
  return list.map((l) => (
    <mesh key={l.x} geometry={l.g} renderOrder={-1}>
      <meshLambertMaterial color={GHOST[l.x]} transparent opacity={0.34} />
    </mesh>
  ));
}

const PHASE_COLOR = { antic: new Color("#4b7fd6"), action: new Color("#f08a24"), settle: new Color("#5f9a3a") };
/** What the physics filled in: the body on every second frame between the drawings, coloured by what it is doing. */
export function InBetweens() {
  const { compiled } = useEditorApi();
  const beat = useRigBeat();
  const on = useView((s) => s.ghosts);
  const playing = usePlayer((s) => s.playing);
  const lines = useMemo(() => {
    if (!beat || !on || playing) return null;
    const p = phases(beat);
    const n = Math.min(30, Math.max(2, Math.round(p.dur * 12)));
    const [at, ink]: [number[], number[]] = [[], []];
    for (let i = 0; i <= n; i++) {
      const t = (p.dur * i) / n;
      const s = bodyAt(compiled, beat.el, beat.start + t, true);
      if (!s) return null;
      const l = limbs(s);
      const b = s.balls;
      const c = t < p.antic ? PHASE_COLOR.antic : t < p.antic + p.action ? PHASE_COLOR.action : PHASE_COLOR.settle;
      for (const v of [b.hips.p, b.chest.p, b.chest.p, b.head.p, l.shoulderL, l.elbowL, l.elbowL, b.handL.p, l.shoulderR, l.elbowR, l.elbowR, b.handR.p, l.hipL, l.kneeL, l.kneeL, b.footL.p, l.hipR, l.kneeR, l.kneeR, b.footR.p]) {
        at.push(...v);
        ink.push(c.r, c.g, c.b);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(ink), 3));
    return g;
  }, [beat, on, playing, compiled]);
  useEffect(() => () => lines?.dispose(), [lines]);
  return lines ? (
    <lineSegments geometry={lines} frustumCulled={false} raycast={() => null} renderOrder={1}>
      <lineBasicMaterial vertexColors transparent opacity={0.5} depthWrite={false} toneMapped={false} />
    </lineSegments>
  ) : null;
}

const SHARE: Record<Ball, number> = { hips: 0.32, chest: 0.3, head: 0.08, handL: 0.05, handR: 0.05, footL: 0.1, footR: 0.1 };
type Drag = (e: ThreeEvent<PointerEvent>, at: Vec3, ground: boolean, move: (d: Vec3) => void, done?: () => void) => void;

/** Dotted bones between six handles. On the ground, a disc shows where the weight falls. */
export function RigHandles({ drag }: { drag: Drag }) {
  const { doc, compiled, live, commit } = useEditorApi();
  const beat = useRigBeat();
  const editing = useView((s) => s.editing);
  const tab = useView((s) => s.tab);
  const active = useView((s) => s.handle);
  const playing = usePlayer((s) => s.playing);
  const grips = useRef(new Map<RigHandle, Group>());
  const at = useRef(new Map<RigHandle, Vec3>());
  const weight = useRef<Mesh>(null);
  const bones = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(20 * 3), 3));
    return new LineSegments(g, new LineDashedMaterial({ color: "#16210c", dashSize: 0.035, gapSize: 0.025, depthTest: false, transparent: true, opacity: 0.85, toneMapped: false }));
  }, []);
  useEffect(() => () => (bones.geometry.dispose(), (bones.material as LineDashedMaterial).dispose()), [bones]);
  const flying = !!beat?.rig?.air && tab === "action";
  const goes = !!beat && carried(beat);
  // The steps of a walk are the way's. Mid-flip only the height is anybody's choice.
  const list: RigHandle[] = !beat || !tab || (goes && tab === "action") ? [] : flying && beat.rig?.flip ? ["hips"] : tab === "end" ? [...RIG_BALLS, "base"] : [...RIG_BALLS];
  const show = !!beat && !!tab && !playing && editing;
  useFrame(({ camera }) => {
    if (!show || !beat) return;
    const s = bodyAt(compiled, beat.el, beat.start + momentOf(compiled, beat, tab!), true);
    if (!s) return;
    const l = limbs(s);
    const b = s.balls;
    const pairs: Vec3[] = [b.hips.p, b.chest.p, b.chest.p, b.head.p, b.chest.p, l.elbowL, l.elbowL, b.handL.p, b.chest.p, l.elbowR, l.elbowR, b.handR.p, b.hips.p, l.kneeL, l.kneeL, b.footL.p, b.hips.p, l.kneeR, l.kneeR, b.footR.p];
    pairs.forEach((p, i) => bones.geometry.attributes.position.setXYZ(i, ...p));
    bones.geometry.attributes.position.needsUpdate = true;
    bones.computeLineDistances();
    const mid = [0, 1, 2].map((i) => (b.footL.p[i] + b.footR.p[i]) / 2) as Vec3;
    for (const [h, g] of grips.current) {
      const p: Vec3 = h === "base" ? [mid[0], s.root[1] + 0.012, mid[2]] : b[h].p;
      at.current.set(h, p);
      g.position.set(...p);
      if (h !== "base") g.quaternion.copy(camera.quaternion);
      const k = camera.position.distanceTo(g.position) * Math.tan(((camera as PerspectiveCamera).fov * Math.PI) / 360) * 0.034;
      g.scale.setScalar(h === "base" ? s.height * 0.17 : k);
    }
    if (weight.current) {
      const c = (Object.keys(SHARE) as Ball[]).reduce((a, x) => a.map((v, i) => v + b[x].p[i] * SHARE[x]) as Vec3, [0, 0, 0] as Vec3);
      weight.current.visible = !flying;
      weight.current.position.set(c[0], s.root[1] + 0.016, c[2]);
      weight.current.scale.setScalar(s.height * 0.035);
      const half = Math.hypot(b.footL.p[0] - b.footR.p[0], b.footL.p[2] - b.footR.p[2]) / 2 + s.height * 0.08;
      (weight.current.material as unknown as { color: { set: (c: string) => void } }).color.set(Math.hypot(c[0] - mid[0], c[2] - mid[2]) <= half ? "#4e9a1a" : "#e08a00");
    }
  });
  if (!show || !beat) return null;

  const down = (h: RigHandle) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || !tab) return;
    const p = at.current.get(h);
    const solved = compiled.rigs.get(beat.id);
    if (!p || !solved) return;
    useView.getState().set({ handle: h === "base" ? null : h });
    const f = solved.at(solved.peak);
    // The first pose is the last pose of the beat before: pulling it changes that one.
    const own = ownerOf(doc, beat, tab);
    const top = { pose: { ...f.balls, turn: f.turn } as RigPose, rise: solved.facts.rise };
    drag(
      e,
      p,
      h === "base",
      (d) =>
        live((x) => {
          const i = x.beats.findIndex((y) => y.id === own.beat.id);
          if (i >= 0) x.beats[i] = pull(compiled, own.beat, own.tab, h, d, top);
        }),
      () => {
        // The timing follows from the new drawing, and what came after it stays after it.
        live((x) => {
          Object.assign(x, timeAgain(x, own.beat));
          if (own.beat.id !== beat.id) Object.assign(x, retime(x, [beat.id]));
          coverBeats(x);
        });
        commit();
      },
    );
  };
  return (
    <>
      <primitive object={bones} renderOrder={27} frustumCulled={false} />
      <mesh ref={weight} rotation={[-Math.PI / 2, 0, 0]} renderOrder={26}>
        <circleGeometry args={[1, 24]} />
        <meshBasicMaterial depthTest={false} transparent opacity={0.9} toneMapped={false} />
      </mesh>
      {list.map((h) =>
        h === "base" ? (
          <group key={h} ref={(g) => void (g ? grips.current.set(h, g) : grips.current.delete(h))}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} onPointerDown={down(h)} onClick={(e) => e.stopPropagation()} renderOrder={25}>
              <ringGeometry args={[0.8, 1.05, 40]} />
              <meshBasicMaterial color="#16210c" depthTest={false} transparent opacity={0.55} side={DoubleSide} toneMapped={false} />
            </mesh>
          </group>
        ) : (
          <group key={h} ref={(g) => void (g ? grips.current.set(h, g) : grips.current.delete(h))}>
            <mesh renderOrder={29}>
              <circleGeometry args={[active === h ? 1.4 : 1.22, 28]} />
              <meshBasicMaterial color="#16210c" depthTest={false} transparent toneMapped={false} />
            </mesh>
            <mesh renderOrder={30}>
              <circleGeometry args={[1, 28]} />
              <meshBasicMaterial color={BALL_COLOR[h]} depthTest={false} transparent toneMapped={false} />
            </mesh>
            {/* A bigger, unseen target, so a finger can hit it. */}
            <mesh onPointerDown={down(h)} onClick={(e) => e.stopPropagation()}>
              <circleGeometry args={[2, 20]} />
              <meshBasicMaterial depthTest={false} depthWrite={false} transparent opacity={0} />
            </mesh>
          </group>
        ),
      )}
    </>
  );
}

const HELP: Record<RigTab, string> = { start: "The first pose. Pull any handle.", windup: "The wind-up. Pull the hips lower to store more energy.", action: "The strongest moment. Pull any handle.", end: "The last pose. Pull a handle, or the ring to move where it ends." };

/** The body as one drawing, picked from a shelf. Good to start from; the handles do the rest. */
export function ReadyPoses({ tab, onDone, row }: { tab: RigTab; onDone?: () => void; /** One line to scroll through, so the stage stays in sight. */ row?: boolean }) {
  const api = useEditorApi();
  const beat = useRigBeat();
  if (!beat || (tab === "action" && (beat.rig!.air || carried(beat)))) return null;
  return (
    <div className={row ? "flex gap-1 overflow-x-auto pb-1" : "grid grid-cols-3 gap-1 sm:grid-cols-4"}>
      {END_POSES.map((p) => (
        <button key={p.id} onClick={() => (redraw(api, beat, tab, (b) => posed(api.compiled, b.beat, b.tab, p.id)), onDone?.())} className={cn(row && "w-[76px] shrink-0", "flex flex-col items-center gap-0.5 rounded-xl p-1 text-center text-[10.5px] font-semibold leading-tight hover:bg-black/5")}>
          <PoseFigure id={p.id} color={GHOST[tab]} />
          {p.label}
        </button>
      ))}
    </div>
  );
}
/** A ready pose as a small stick figure, seen from three quarters. */
function PoseFigure({ id, color }: { id: string; color: string }) {
  const b = poseOf(id).balls;
  const at = (v: Vec3) => [20 + (v[0] * 0.8 + v[2] * 0.6) * 30, 41 - v[1] * 34];
  const line = (...p: Vec3[]) => p.map((v) => at(v).join(",")).join(" ");
  const [x, y] = at(b.head);
  return (
    <svg viewBox="-2 0 44 43" className="h-14 w-full rounded-lg bg-muted" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <polyline points={line(b.head, b.chest, b.hips)} strokeWidth={5} />
      <polyline points={line(b.handL, b.chest, b.handR)} />
      <polyline points={line(b.footL, b.hips, b.footR)} />
      <circle cx={x} cy={y} r={4} fill={color} stroke="none" />
    </svg>
  );
}

/** One drawing of a beat changed at once, as one step to undo. */
export function redraw(api: Pick<EditorApi, "doc" | "edit">, beat: Beat, tab: RigTab, fn: (o: { beat: Beat; tab: RigTab }) => Beat) {
  const own = ownerOf(api.doc, beat, tab);
  api.edit((d) => {
    Object.assign(d, changeBeat(d, own.beat.id, (b) => fn({ beat: b, tab: own.tab })));
    if (own.beat.id !== beat.id) Object.assign(d, retime(d, [beat.id]));
    coverBeats(d);
  });
  useView.getState().set({ tab });
}
/** A new beat to be drawn by hand: its last pose is open for pulling. */
export function addByHand(api: Pick<EditorApi, "doc" | "edit">, el: string, at: number) {
  const id = uid("b");
  api.edit((d) => {
    Object.assign(d, insertBeat(d, el, at, id));
    coverBeats(d);
  });
  usePlayer.getState().play(false);
  useView.getState().set({ sel: { kind: "beat", id }, mode: "action", editing: true, tab: "end", tool: null, panel: null, look: "body", handle: null });
}

/** The four drawings as tabs, how the body gets there, the energy, and what comes of it in one sentence. */
export function RigBar() {
  const api = useEditorApi();
  const { compiled, doc, edit } = api;
  const beat = useBodyBeat();
  const tab = useView((s) => s.tab);
  const editing = useView((s) => s.editing);
  const playing = usePlayer((s) => s.playing);
  const bars = useRef<HTMLDivElement>(null);
  const solved = beat && compiled.rigs.get(beat.id);
  const height = doc.elements.find((e) => e.id === beat?.el)?.height ?? 1.7;
  // The open drawing stays in view when a pull has moved its moment.
  useEffect(() => {
    if (beat?.rig && tab && !usePlayer.getState().playing) usePlayer.getState().seek(beat.start + momentOf(compiled, beat, tab));
  }, [beat, tab, compiled]);
  useEffect(() => {
    if (!beat || !solved) return;
    const time = rigTime(beat, solved.secs);
    const dur = phases(beat).dur;
    const show = (t: number) => {
      const e = solved.at(time(Math.min(dur, Math.max(0, t - beat.start)))).energy;
      const [a, b, c] = Array.from(bars.current?.children ?? []) as HTMLElement[];
      if (!c) return;
      a.style.width = `${e.spring * 100}%`;
      b.style.width = `${e.motion * 100}%`;
      c.style.width = `${e.height * 100}%`;
    };
    show(usePlayer.getState().t);
    return usePlayer.subscribe((s) => show(s.t));
  }, [beat, solved]);
  if (!beat) return null;
  if (beat.rig && !solved)
    return <p className="mx-auto mt-2 w-full max-w-[820px] shrink-0 rounded-2xl bg-white px-4 py-2.5 text-xs font-medium shadow-card">Said while another beat moves the body. Its hands and head follow the words. Pull the poses of that other beat, or move this one clear of it.</p>;
  if (!beat.rig || !solved) {
    const old = doc.beats.filter((b) => isDrawn(doc, b));
    const hand = (only?: string) => {
      edit((d) => void Object.assign(d, allPhysical(d, only ? (b) => b.id === only : undefined)));
      usePlayer.getState().seek(Math.max(0, beat.start - 0.1));
      usePlayer.getState().play(true);
      toast("The physics plays it now. Undo brings the old drawings back.", "success");
    };
    return (
      <div className="mx-auto mt-2 flex w-full max-w-[820px] shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-[#fff3dc] px-3 py-2 text-xs font-semibold text-[#5c3a00]">
        <span className="min-w-40 flex-1">{beat.poses ? `This beat still plays ${beat.poses.length} drawn key poses.` : "This beat still plays drawn motion."} Hand it to the physics to get Start, Wind-up, Action and End.</span>
        <Button size="sm" variant="primary" onClick={() => hand(beat.id)}>Use physics</Button>
        {old.length > 1 ? <Button size="sm" onClick={() => hand()}>For all {old.length} old beats</Button> : null}
      </div>
    );
  }
  const goes = carried(beat);
  const way = wayOf(beat);
  const open = (x: RigTab) => {
    usePlayer.getState().play(false);
    usePlayer.getState().seek(beat.start + momentOf(compiled, beat, x));
    useView.getState().set({ tab: x, handle: null, layer: null, look: "body" });
  };
  const { drawn, frames } = filledIn(beat);
  const shared = tab === "start" && ownerOf(doc, beat, "start").beat.id !== beat.id;
  const help = !tab || playing
    ? goes ? `${frames} frames worked out from the ${drawn === 1 ? "last pose" : `${drawn} poses`} and the way.` : `${rigWords(solved.facts, beat.rig, height)} ${frames} frames worked out from ${drawn} ${drawn === 1 ? "pose" : "poses"}.`
    : !editing ? "Press Edit to pull this pose."
    : goes && tab === "action" ? "The steps follow from the way. Open End and pull the ring to go further."
    : shared ? "The first pose is where the beat before ended. Pull it and both change."
    : tab === "windup" && beat.rig.auto ? "Worked out from the first and last pose. Pull it to make it yours."
    : HELP[tab];
  const small = "h-7 shrink-0 rounded-full bg-muted px-2.5 text-[11px] font-bold hover:bg-brand-100";
  return (
    <div className="mx-auto mt-2 w-full max-w-[820px] shrink-0">
      <div className="rounded-2xl bg-white p-1.5 shadow-card">
        <div className="flex items-center gap-2 max-md:flex-wrap">
          <div role="radiogroup" aria-label="Drawings of this beat" className="grid min-w-0 flex-1 grid-cols-4 gap-1 max-md:basis-full">
            {TABS.map((x) => (
              <button key={x} role="radio" aria-checked={tab === x} onClick={() => open(x)} className={cn("h-8 truncate rounded-xl text-xs font-bold", tab === x && !playing ? "bg-foreground text-white" : "text-foreground/80 hover:bg-black/5")}>
                <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: GHOST[x] }} />
                {RIG_STAGE_LABEL[x]}
              </button>
            ))}
          </div>
          {way ? (
            <div role="radiogroup" aria-label="How it gets there" className="flex shrink-0 rounded-full bg-muted p-0.5 max-md:flex-1">
              {WAYS.map((w) => (
                <button key={w} role="radio" aria-checked={way === w} disabled={!editing} title={editing ? undefined : "Press Edit to change this"} onClick={() => (edit((d) => (Object.assign(d, changeBeat(d, beat.id, (b) => goBy(compiled, b, w))), coverBeats(d))), useView.getState().set({ tab: "end" }))} className={cn("h-7 rounded-full px-2.5 text-[11px] font-bold max-md:flex-1", way === w ? "bg-white shadow-sm" : "text-foreground/65 disabled:opacity-45")}>
                  {WAY_LABEL[w]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2 px-1.5 pt-1.5">
          <div className="min-w-0 flex-1">
            <div ref={bars} role="img" aria-label="Energy: stored, moving, lifted" title="Energy. Blue is stored, orange is moving, green is height." className="flex h-1.5 overflow-hidden rounded-full bg-black/10">
              <span className="bg-[#4b7fd6]" />
              <span className="bg-[#f08a24]" />
              <span className="bg-[#5f9a3a]" />
            </div>
            <p className="mt-1 text-[11px] font-medium leading-snug">{help}</p>
          </div>
          {editing && tab && !playing ? (
            <>
              {tab === "windup" && !beat.rig.auto ? <button className={small} onClick={() => redraw(api, beat, "windup", (o) => ({ ...o.beat, rig: { ...o.beat.rig!, auto: true } }))}>Work it out</button> : null}
              {tab === "start" && beat.rig.start ? <button className={small} onClick={() => redraw(api, beat, "start", (o) => ({ ...o.beat, rig: { ...o.beat.rig!, start: undefined } }))}>Carry on from before</button> : null}
              {tab === "action" && beat.rig.action && !beat.rig.air && !goes ? <button className={small} onClick={() => redraw(api, beat, "action", (o) => ({ ...o.beat, rig: { ...o.beat.rig!, action: undefined } }))}>Straight to the end</button> : null}
              {tab === "action" && (goes || beat.rig.air) ? null : (
                <Popover up label="Ready poses" button="Ready poses" className="w-[min(92vw,360px)]">
                  {(close) => <ReadyPoses tab={tab} onDone={close} />}
                </Popover>
              )}
            </>
          ) : null}
          <button className={cn(small, "bg-brand-100")} onClick={() => (useView.getState().set({ tab: null }), usePlayer.getState().seek(Math.max(0, beat.start - 0.05)), usePlayer.getState().play(true))}>Play</button>
        </div>
      </div>
    </div>
  );
}
