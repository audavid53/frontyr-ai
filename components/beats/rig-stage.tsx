"use client";
/* eslint-disable react-hooks/immutability -- three.js objects are moved imperatively in useFrame (idiomatic R3F). */
// Directing a physical action on the stage: four drawings (start, wind-up, action, end), six handles on the one that
// is open, the others standing behind it, and what the physics makes of them.
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, LineDashedMaterial, LineSegments, Matrix4, Mesh, PerspectiveCamera, Quaternion, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bodyAt, limbs, phases, rigTime, type BodyState, type Compiled } from "@/lib/beats/engine";
import { retime } from "@/lib/beats/actions";
import { rigWords, RIG_STAGE_LABEL } from "@/lib/beats/rig";
import { pullRig, type RigHandle } from "@/lib/beats/rig-edit";
import { BALL_COLOR, RIG_BALLS, type Ball, type Beat, type RigPose } from "@/lib/beats/types";
import type { Vec3 } from "@/lib/types";
import { toBeat } from "@/lib/beats/pose-tools";
import { cn } from "@/lib/utils";
import { useEditorApi, usePlayer, useView, type RigTab } from "./state";

const TABS: RigTab[] = ["start", "windup", "action", "end"];
const GHOST: Record<RigTab, string> = { start: "#8d9685", windup: "#4b7fd6", action: "#f08a24", end: "#5f9a3a" };

/** Seconds into the beat at which a drawing is on the stage. */
export const momentOf = (c: Compiled, b: Beat, tab: RigTab) => (tab === "start" ? 0 : (c.keys.get(b.id)?.find((k) => k.name === tab)?.t ?? 0));

/** The selected beat, when the physics plays it and the stage is showing the action. */
function useRigBeat() {
  const { doc } = useEditorApi();
  const sel = useView((s) => s.sel);
  const mode = useView((s) => s.mode);
  const beat = mode === "action" && sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  return beat?.rig ? beat : undefined;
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

const SHARE: Record<Ball, number> = { hips: 0.32, chest: 0.3, head: 0.08, handL: 0.05, handR: 0.05, footL: 0.1, footR: 0.1 };
type Drag = (e: ThreeEvent<PointerEvent>, at: Vec3, ground: boolean, move: (d: Vec3) => void, done?: () => void) => void;

/** Dotted bones between six handles. On the ground, a disc shows where the weight falls. */
export function RigHandles({ drag }: { drag: Drag }) {
  const { compiled, live, commit } = useEditorApi();
  const beat = useRigBeat();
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
  // Start is how the beat before left the body. Mid-flip only the height is anybody's choice.
  const list: RigHandle[] = !beat || !tab || tab === "start" ? [] : flying && beat.rig?.flip ? ["hips"] : tab === "end" ? [...RIG_BALLS, "base"] : [...RIG_BALLS];
  const show = !!beat && !!tab && !playing;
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
    if (e.button !== 0 || !tab || tab === "start") return;
    const p = at.current.get(h);
    const solved = compiled.rigs.get(beat.id);
    if (!p || !solved) return;
    useView.getState().set({ handle: h === "base" ? null : h });
    const f = solved.at(solved.peak);
    const top = { pose: { ...f.balls, turn: f.turn } as RigPose, rise: solved.facts.rise };
    drag(
      e,
      p,
      h === "base",
      (d) =>
        live((x) => {
          const b = x.beats.find((y) => y.id === beat.id);
          if (b?.rig) b.rig = pullRig(beat.rig!, tab, h, toBeat(compiled, beat, d), beat.weight, top);
        }),
      () => {
        // The timing follows from the new drawing, and what came after it stays after it.
        live((x) => void Object.assign(x, retime(x, [beat.id])));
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

const HELP: Record<RigTab, string> = { start: "How the beat before left the body. Change that one to change this.", windup: "Pull the hips lower to store more energy.", action: "The strongest moment. Pull any handle.", end: "Where it comes to rest. Pull the ring to move it." };

/** The four drawings as tabs, the energy, and what comes of it in one sentence. */
export function RigBar() {
  const { compiled, doc } = useEditorApi();
  const beat = useRigBeat();
  const tab = useView((s) => s.tab);
  const playing = usePlayer((s) => s.playing);
  const bars = useRef<HTMLDivElement>(null);
  const solved = beat && compiled.rigs.get(beat.id);
  const height = doc.elements.find((e) => e.id === beat?.el)?.height ?? 1.7;
  // The open drawing stays in view when a pull has moved its moment.
  useEffect(() => {
    if (beat && tab && !usePlayer.getState().playing) usePlayer.getState().seek(beat.start + momentOf(compiled, beat, tab));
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
  if (!beat || !solved) return null;
  const open = (x: RigTab) => {
    usePlayer.getState().play(false);
    usePlayer.getState().seek(beat.start + momentOf(compiled, beat, x));
    useView.getState().set({ tab: x, handle: null, layer: null, look: "body" });
  };
  return (
    <div className="mx-auto mt-2 w-full max-w-[720px] shrink-0">
      <div className="rounded-2xl bg-white p-1.5 shadow-card md:flex md:items-center md:gap-3">
        <div role="radiogroup" aria-label="Drawings of this action" className="grid grid-cols-4 gap-1 md:w-[360px] md:shrink-0">
          {TABS.map((x) => (
            <button key={x} role="radio" aria-checked={tab === x} onClick={() => open(x)} className={cn("h-8 truncate rounded-xl text-xs font-bold", tab === x && !playing ? "bg-foreground text-white" : "text-foreground/80 hover:bg-black/5")}>
              <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: GHOST[x] }} />
              {RIG_STAGE_LABEL[x]}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1 px-1.5 max-md:pb-0.5 max-md:pt-1.5 md:pr-4">
          <div ref={bars} role="img" aria-label="Energy: stored, moving, lifted" title="Energy. Blue is stored, orange is moving, green is height." className="flex h-1.5 overflow-hidden rounded-full bg-black/10">
            <span className="bg-[#4b7fd6]" />
            <span className="bg-[#f08a24]" />
            <span className="bg-[#5f9a3a]" />
          </div>
          <p className="mt-1 text-[11px] font-medium leading-snug">{tab && !playing ? HELP[tab] : rigWords(solved.facts, beat.rig!, height)}</p>
        </div>
      </div>
    </div>
  );
}
