"use client";
/* eslint-disable react-hooks/immutability -- the camera and meshes are three.js objects driven imperatively in useFrame (idiomatic R3F). */
// The picture: everything on stage at the current time, through the shot's camera or walking around it.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { BufferAttribute, BufferGeometry, Color, LinearFilter, DoubleSide, Group, LatheGeometry, PerspectiveCamera, Plane, Raycaster, SphereGeometry, Vector2, Vector3, DataTexture, BackSide, Mesh, MirroredRepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from "three";
import { PrimitiveMesh } from "@/components/three/primitive";
import { shotCamera } from "@/lib/beats/compose";
import { ballAt, bodyAt, centreAt, compile, freeFrom, limbs, originOf, phases, poseTimes, propAt, rotY, setFree } from "@/lib/beats/engine";
import { heldTime } from "@/lib/beats/hold";
import { drawnAt, heldShot } from "@/lib/beats/make";
import { tick } from "@/lib/beats/clock";
import { hasReference, measuredAt } from "@/lib/beats/references";
import { BALL_COLOR, docEnd, onStage, type AnimDoc, type AnimElement, type Ball } from "@/lib/beats/types";
import { moveOf } from "@/lib/beats/moves";
import type { Vec3 } from "@/lib/types";
import { mainPicture } from "@/lib/world";
import { placeWithSet, wearOf } from "@/lib/world/look";
import { canPose, LAYER_HANDLES, POSE_LAYERS, POSE_LAYER_LABEL, posesFrom, pullHandle, setPoses, toBeat, type Handle, type PoseLayer } from "@/lib/beats/pose-tools";
import { cn } from "@/lib/utils";
import { BallBody } from "./ball-body";
import { Ghosts, InBetweens, RigBar, RigHandles } from "./rig-stage";
import { letGo, mayEdit, useEditorApi, usePlayer, useView } from "./state";

const DEG = Math.PI / 180;

/** Runs the clock while playing (just the selected beat, when there is one), and draws a frame whenever the time moves. */
function Clock() {
  const invalidate = useThree((s) => s.invalidate);
  const { doc } = useEditorApi();
  useEffect(() => usePlayer.subscribe(() => invalidate()), [invalidate]);
  useEffect(() => useView.subscribe(() => invalidate()), [invalidate]);
  useEffect(() => invalidate(), [doc, invalidate]);
  const fresh = useRef(true);
  useFrame((_, dt) => {
    const p = usePlayer.getState();
    if (!p.playing) return void (fresh.current = true);
    const { sel, mode } = useView.getState();
    const beat = mode === "action" && sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
    const next = tick(p.t, Math.min(dt, 0.1), docEnd(doc), p.loop, fresh.current, beat);
    fresh.current = false;
    if (next === null) p.play(false);
    else p.seek(next);
  }, -2);
  return null;
}

/** Round dots: points are square without a picture. */
const DOT = (() => {
  const n = 32;
  const px = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i++) px[i * 4 + 3] = 255 * Math.min(1, Math.max(0, n / 2 - Math.hypot((i % n) - n / 2 + 0.5, Math.floor(i / n) - n / 2 + 0.5)));
  const t = new DataTexture(px, n, n);
  t.needsUpdate = true;
  return t;
})();

type Orbit = { target: Vector3; enabled: boolean };

/**
 * Three ways to look: through the shot, walking around freely, and turning around a selected beat. The last one
 * starts from the shot's own view, follows whoever acts, and ends when the beat is let go.
 */
function ShotCamera() {
  const { compiled, doc, aspect } = useEditorApi();
  const free = useView((s) => s.camera === "free");
  const orbit = useView((s) => s.orbit);
  const sel = useView((s) => s.sel);
  const beat = useView((s) => s.mode === "action") && sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const { camera: any, controls, invalidate } = useThree();
  const camera = any as PerspectiveCamera;
  const was = useRef(free);
  const last = useRef<Vec3 | null>(null);
  const held = useRef(false);
  useFrame(() => {
    const t = usePlayer.getState().t;
    if (free) {
      if (!was.current) {
        camera.fov = 40;
        camera.updateProjectionMatrix();
      }
      was.current = true;
      return;
    }
    was.current = false;
    const orb = controls as unknown as Orbit | null;
    const who = beat && centreAt(compiled, beat.el, t);
    if (orbit && who && orb) {
      // Travel with the actor, and ease the turning point onto them.
      const d = last.current ? who.map((v, i) => v - last.current![i]) : [0, 0, 0];
      last.current = who;
      camera.position.add(new Vector3(...d));
      orb.target.add(new Vector3(...d));
      const to = new Vector3(...who);
      if (orb.target.distanceTo(to) > 0.01) {
        orb.target.lerp(to, 0.14);
        invalidate();
      }
      camera.lookAt(orb.target);
      return;
    }
    last.current = null;
    const shot = heldShot(doc, t);
    const cam = shot ? shotCamera(compiled, shot, t, stopped(doc)) : { pos: [0, 1.6, 7] as Vec3, target: [0, 0.95, 0] as Vec3, fov: 30 };
    camera.position.set(...cam.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(...cam.target);
    if (cam.roll) camera.rotateZ((cam.roll * Math.PI) / 180);
    camera.fov = cam.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    if (who && orb) {
      // Ready to turn: the pivot sits on the line of sight, as far away as the actor.
      const dir = camera.getWorldDirection(new Vector3());
      const depth = Math.max(0.5, new Vector3(...who).sub(camera.position).dot(dir));
      orb.target.copy(camera.position).addScaledVector(dir, depth);
    }
  }, -1);
  const t0 = useMemo(() => {
    const shot = heldShot(doc, usePlayer.getState().t);
    return shot?.camera.target ?? ([0, 0.9, 0] as Vec3);
    // Where the free camera starts turning around: set once, when it is switched on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [free]);
  if (free) return <OrbitControls key="walk" makeDefault target={t0} maxPolarAngle={Math.PI * 0.55} />;
  if (!beat) return null;
  return (
    <OrbitControls
      key="beat"
      makeDefault
      enableDamping={false}
      enablePan={false}
      maxPolarAngle={Math.PI * 0.62}
      onStart={() => (held.current = true)}
      onEnd={() => (held.current = false)}
      // Only a real drag or a scroll turns the view: pulling a ball switches the controls off first.
      onChange={() => held.current && !useView.getState().orbit && useView.getState().set({ orbit: true })}
    />
  );
}

/** A palm: one smooth trunk that flares into its roots, ringed bark and a crown of bent leaves. */
function Tree({ el }: { el: AnimElement }) {
  const [w, h] = el.size;
  const { trunk, leaf } = useMemo(() => {
    const r = (y: number) => w * (0.46 - 0.16 * (y / h)) + w * 0.55 * Math.exp(-y / (w * 0.36));
    const pts = Array.from({ length: 41 }, (_, i) => {
      const y = h * (i / 40) ** 2;
      return new Vector2(r(y), y);
    });
    const leaf = new SphereGeometry(1, 14, 8);
    const p = leaf.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 1;
      p.setXYZ(i, x, p.getY(i) * 0.05 + 0.34 * x - 0.3 * x * x, p.getZ(i) * 0.16 * (1 - 0.3 * x));
    }
    leaf.computeVertexNormals();
    return { trunk: new LatheGeometry(pts, 28), leaf };
  }, [w, h]);
  useEffect(
    () => () => {
      trunk.dispose();
      leaf.dispose();
    },
    [trunk, leaf],
  );
  const rings = Array.from({ length: Math.min(26, Math.floor(h / 0.36)) }, (_, i) => 0.7 + i * 0.36).filter((y) => y < h - 0.2);
  const size = Math.max(1.1, h * 0.16);
  return (
    <group>
      <mesh geometry={trunk} castShadow receiveShadow>
        <meshStandardMaterial color={el.color} roughness={0.92} />
      </mesh>
      {rings.map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.55]}>
          <torusGeometry args={[w * (0.46 - 0.16 * (y / h)) + w * 0.55 * Math.exp(-y / (w * 0.36)), w * 0.014, 6, 28]} />
          <meshStandardMaterial color={el.color} roughness={1} />
        </mesh>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} geometry={leaf} position={[0, h, 0]} rotation={[0, (i / 8) * Math.PI * 2, 0]} scale={size * (i % 2 ? 1 : 0.86)} castShadow>
          <meshStandardMaterial color={i % 2 ? "#5f9a3a" : "#77ad45"} roughness={0.85} side={DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

const UP = new Vector3(0, 1, 0);
const tip = new Vector3();
function Prop({ el, selected, onSelect, onDown }: { el: AnimElement; selected: boolean; onSelect: () => void; onDown: (e: ThreeEvent<PointerEvent>) => void }) {
  const { compiled, doc } = useEditorApi();
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = propAt(compiled, el.id, drawnAt(doc, usePlayer.getState().t, el.id));
    g.position.set(...s.p);
    if (el.grip === "arm" && el.attach) {
      // Along the forearm, like a racket: the handle in the palm, the head beyond it.
      const b = bodyAt(compiled, el.attach.to, drawnAt(doc, usePlayer.getState().t, el.attach.to));
      const side = el.attach.ball === "handL" ? "elbowL" : "elbowR";
      if (b) {
        const h = b.balls[el.attach.ball].p;
        g.position.set(...h);
        g.quaternion.setFromUnitVectors(UP, hit.set(...h).sub(tip.set(...limbs(b)[side])).normalize());
        g.scale.set(1, 1, 1);
        return;
      }
    }
    g.rotation.set(0, el.facing * DEG, -s.spin);
    const w = 1 / Math.sqrt(s.squash);
    g.scale.set(w, s.squash, w);
  });
  return (
    <group
      ref={ref}
      onPointerDown={onDown}
      onClick={(e) => {
        if (e.delta > 4) return;
        e.stopPropagation();
        onSelect();
      }}
    >
      {el.parts?.length ? el.parts.map((p, i) => <PrimitiveMesh key={i} shape={p.shape} color={p.color} emissive={p.glow ? p.color : undefined} selected={selected} position={p.pos} rotation={p.rot?.map((v) => v * DEG) as Vec3 | undefined} scale={p.size} />) : el.shape === "tree" ? <Tree el={el} /> : <PrimitiveMesh shape={el.shape} color={el.color} selected={selected} scale={el.shape === "plane" ? [el.size[0], el.size[1], 1] : el.size} />}
    </group>
  );
}

/** The arc each ball draws through the selected beat, with a dot on every frame: the spacing chart. */
function Arcs() {
  const { compiled, doc } = useEditorApi();
  const { arcs, sel, ball } = useView();
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const lines = useMemo(() => {
    if (!arcs || !beat) return [];
    const el = doc.elements.find((e) => e.id === beat.el);
    if (!el) return [];
    const dur = phases(beat).dur;
    const n = Math.min(240, Math.max(6, Math.round(dur * 24)));
    const balls: (Ball | null)[] = el.kind === "prop" ? [null] : ball ? [ball] : beat.rig ? ["hips", "head", ...(beat.rig.touch ? [beat.rig.touch.limb === "both" ? "handR" as const : beat.rig.touch.limb] : [])] : beat.free || beat.poses || moveOf(beat.move).region === "voice" ? ["head", "handL", "handR"] : moveOf(beat.move).region === "arms" ? ["handL", "handR"] : ["hips", "head", "footL"];
    return balls.map((b) => {
      const pts = new Float32Array((n + 1) * 3);
      for (let i = 0; i <= n; i++) pts.set(b ? ballAt(compiled, el.id, b, beat.start + (dur * i) / n) : centreAt(compiled, el.id, beat.start + (dur * i) / n), i * 3);
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pts, 3));
      // The keys of a drawn arc, as bigger dots.
      const own = b ? beat.free?.balls[b] : undefined;
      const marks = own?.length ? own.map((x) => x.t * dur) : b && beat.poses ? poseTimes(beat).map((x) => x.t) : [];
      const k = marks.length ? new BufferGeometry() : null;
      if (k) k.setAttribute("position", new BufferAttribute(new Float32Array(marks.flatMap((x) => ballAt(compiled, el.id, b!, beat.start + x))), 3));
      return { key: b ?? "prop", g, k, color: b ? BALL_COLOR[b] : el.color };
    });
  }, [arcs, beat, ball, compiled, doc.elements]);
  useEffect(() => () => lines.forEach((l) => (l.g.dispose(), l.k?.dispose())), [lines]);
  return lines.map((l) => (
    <group key={l.key} renderOrder={10}>
      <ArcLine geometry={l.g} color={l.color} />
      <points geometry={l.g} renderOrder={11}>
        <pointsMaterial color={l.color} size={6} map={DOT} alphaTest={0.4} sizeAttenuation={false} depthTest={false} transparent toneMapped={false} />
      </points>
      {l.k ? (
        <points geometry={l.k} renderOrder={12}>
          <pointsMaterial color={l.color} size={12} map={DOT} alphaTest={0.4} sizeAttenuation={false} depthTest={false} transparent opacity={0.9} toneMapped={false} />
        </points>
      ) : null}
    </group>
  ));
}
function ArcLine({ geometry, color }: { geometry: BufferGeometry; color: string }) {
  return (
    // @ts-expect-error -- in the canvas `line` is three's Line, which JSX types as the SVG element.
    <line geometry={geometry} renderOrder={10}>
      <lineBasicMaterial color={color} depthTest={false} transparent opacity={0.65} toneMapped={false} />
    </line>
  );
}

const RINGS = ["hips", "head", "handL", "handR", "footL", "footR", "nut"] as const;
/** The measured balls of the lesson, as rings over the sample. */
function Reference() {
  const { project } = useEditorApi();
  const rings = useRef<Group>(null);
  useFrame(({ camera }) => {
    const at = measuredAt(project.id, usePlayer.getState().t);
    for (const [i, m] of (rings.current?.children ?? []).entries()) {
      const p = at?.[RINGS[i]];
      m.visible = !!p;
      if (p) m.position.set(p[0], p[1], 0);
      m.quaternion.copy(camera.quaternion);
    }
  });
  return (
    <group ref={rings}>
      {RINGS.map((n) => (
        <mesh key={n} renderOrder={20}>
          <ringGeometry args={[0.095, 0.125, 28]} />
          <meshBasicMaterial color={n === "nut" ? "#ffd400" : BALL_COLOR[n]} depthTest={false} transparent toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const HANDLE_COLOR: Record<string, string> = { shoulderL: "#19d3c5", shoulderR: "#19d3c5", elbowL: "#23a7ff", elbowR: "#ff4b34", kneeL: "#1767ea", kneeR: "#b32a20" };
const BUILD = { slim: 0.8, average: 1, stocky: 1.32 } as const;
/** The grips of the pose tool: only the layer being worked on. A ring marks what rests on something. */
function PoseHandles({ onDown }: { onDown: (h: Handle, at: Vec3, e: ThreeEvent<PointerEvent>) => void }) {
  const { compiled, doc } = useEditorApi();
  const { sel, layer, handle, mode } = useView();
  const playing = usePlayer((s) => s.playing);
  const refs = useRef(new Map<Handle, Group>());
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const el = doc.elements.find((e) => e.id === beat?.el);
  const editing = useView((s) => s.editing);
  const on = editing && layer && mode === "action" && !playing && beat?.poses && el;
  const at = useRef(new Map<Handle, Vec3>());
  useFrame(({ camera }) => {
    if (!on) return;
    const t = drawnAt(doc, usePlayer.getState().t);
    const s = bodyAt(compiled, el.id, t, true);
    if (!s) return;
    const l = limbs(s, 1 + (BUILD[el.build] - 1) * 0.7);
    const times = poseTimes(beat);
    const near = beat.poses!.reduce((a, _, i) => (Math.abs(times[i].t + beat.start - t) < Math.abs(times[a].t + beat.start - t) ? i : a), 0);
    for (const [h, g] of refs.current) {
      const p = h in s.balls ? s.balls[h as Ball].p : l[h as keyof typeof l];
      at.current.set(h, p);
      g.position.set(...p);
      g.quaternion.copy(camera.quaternion);
      const k = camera.position.distanceTo(g.position) * Math.tan(((camera as PerspectiveCamera).fov * Math.PI) / 360) * 0.03;
      g.scale.setScalar(k);
      const ring = g.children[1];
      if (ring) ring.visible = !!beat.poses![near].contacts?.includes(h as Ball);
    }
  });
  if (!on) return null;
  return LAYER_HANDLES[layer].map((h) => (
    <group key={h} ref={(g) => void (g ? refs.current.set(h, g) : refs.current.delete(h))}>
      <mesh renderOrder={30}>
        <circleGeometry args={[1, 28]} />
        <meshBasicMaterial color={HANDLE_COLOR[h] ?? BALL_COLOR[h as Ball]} depthTest={false} transparent opacity={handle === h ? 1 : 0.82} toneMapped={false} />
      </mesh>
      <mesh renderOrder={29}>
        <ringGeometry args={[1.25, 1.55, 28]} />
        <meshBasicMaterial color="#16210c" depthTest={false} transparent toneMapped={false} />
      </mesh>
      <mesh renderOrder={28}>
        <circleGeometry args={[handle === h ? 1.28 : 1.14, 28]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} transparent toneMapped={false} />
      </mesh>
      {/* A bigger, unseen target, so a finger can hit it. */}
      <mesh onPointerDown={(e) => at.current.has(h) && onDown(h, at.current.get(h)!, e)} onClick={(e) => e.stopPropagation()}>
        <circleGeometry args={[2, 20]} />
        <meshBasicMaterial depthTest={false} depthWrite={false} transparent opacity={0} />
      </mesh>
    </group>
  ));
}

/** The poses as they were drawn, behind what physics makes of them. */
function Ghost() {
  const { doc } = useEditorApi();
  const { sel, layer, mode } = useView();
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const show = !!layer && mode === "action" && !!beat?.poses && !!beat.physics;
  const raw = useMemo(() => (show ? compile({ ...doc, beats: doc.beats.map((b) => (b.id === beat!.id ? { ...b, physics: 0 } : b)) }) : null), [show, doc, beat]);
  const line = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(22 * 3), 3));
    return g;
  }, []);
  useEffect(() => () => line.dispose(), [line]);
  useFrame(() => {
    if (!raw || !beat) return;
    const s = bodyAt(raw, beat.el, drawnAt(doc, usePlayer.getState().t), !usePlayer.getState().playing);
    if (!s) return;
    const l = limbs(s);
    const b = s.balls;
    const pairs: [Vec3, Vec3][] = [[b.hips.p, b.chest.p], [b.chest.p, b.head.p], [l.shoulderL, l.elbowL], [l.elbowL, b.handL.p], [l.shoulderR, l.elbowR], [l.elbowR, b.handR.p], [l.hipL, l.kneeL], [l.kneeL, b.footL.p], [l.hipR, l.kneeR], [l.kneeR, b.footR.p], [l.shoulderL, l.shoulderR]];
    pairs.flat().forEach((p, i) => line.attributes.position.setXYZ(i, ...p));
    line.attributes.position.needsUpdate = true;
  });
  if (!show) return null;
  return (
    <lineSegments geometry={line} renderOrder={9} frustumCulled={false}>
      <lineBasicMaterial color="#5a2fd0" depthTest={false} transparent opacity={0.55} toneMapped={false} />
    </lineSegments>
  );
}

const hit = new Vector3();
const plane = new Plane();
const ray = new Raycaster();
const ndc = new Vector2();

function World() {
  const { doc, project, compiled, live, commit } = useEditorApi();
  const view = useView();
  const { camera, gl, controls } = useThree();
  const env = placeWithSet(project.environments.find((e) => e.id === doc.envId));
  const dots = view.look === "dots";
  const beat = view.sel?.kind === "beat" ? doc.beats.find((b) => b.id === view.sel!.id) : undefined;

  /** Follow the pointer on a plane through `at`, from press to release. */
  const drag = (e: ThreeEvent<PointerEvent>, at: Vec3, ground: boolean, move: (d: Vec3) => void, done = commit) => {
    // While looking, a drag turns the view and nothing else.
    if (!useView.getState().editing) {
      if (!ground) return;
      const [x, y] = [e.nativeEvent.clientX, e.nativeEvent.clientY];
      const tried = (ev: PointerEvent) => void (Math.hypot(ev.clientX - x, ev.clientY - y) > 8 && (mayEdit(), stop()));
      const stop = () => (window.removeEventListener("pointermove", tried), window.removeEventListener("pointerup", stop));
      window.addEventListener("pointermove", tried);
      window.addEventListener("pointerup", stop);
      return;
    }
    e.stopPropagation();
    if (ground) plane.setFromNormalAndCoplanarPoint(new Vector3(0, 1, 0), new Vector3(...at));
    else plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()).negate(), new Vector3(...at));
    const p = plane.clone();
    const from = (ev: { clientX: number; clientY: number }) => {
      const r = gl.domElement.getBoundingClientRect();
      ray.setFromCamera(ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      return ray.ray.intersectPlane(p, hit)?.clone();
    };
    const first = from(e.nativeEvent);
    if (!first) return;
    const orbit = controls as unknown as { enabled: boolean } | null;
    if (orbit) orbit.enabled = false;
    usePlayer.getState().play(false);
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      const q = from(ev);
      if (!q) return;
      const d: Vec3 = [q.x - first.x, q.y - first.y, q.z - first.z];
      if (!moved && Math.hypot(...d) < 0.03) return;
      moved = true;
      move(d);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (orbit) orbit.enabled = true;
      if (moved) done();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  /** Pull part of a key pose: the one that is open, or the nearest. The playhead goes to it. */
  const onHandle = (h: Handle, e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || !beat?.poses?.length) return;
    const times = poseTimes(beat);
    const now = usePlayer.getState().t - beat.start;
    const i = times.reduce((a, x, n) => (Math.abs(x.t - now) < Math.abs(times[a].t - now) ? n : a), 0);
    const key = beat.poses[i];
    const at = beat.start + times[i].t;
    usePlayer.getState().play(false);
    usePlayer.getState().seek(at);
    view.set({ handle: h, pose: key.id, ball: h in BALL_COLOR ? (h as Ball) : null });
    const body = bodyAt(compiled, beat.el, at, true);
    if (!body) return;
    const l = limbs(body);
    const from = h in body.balls ? body.balls[h as Ball].p : l[h as keyof typeof l];
    drag(e, from, false, (d) =>
      live((doc) => {
        const b = doc.beats.find((x) => x.id === beat.id);
        const n = b?.poses?.findIndex((k) => k.id === key.id) ?? -1;
        if (!b?.poses || n < 0) return;
        const next = pullHandle(key, h, toBeat(compiled, beat, d), body);
        // A contact kept from one pose to the next is one place: it moves in all of them.
        if (h in next.balls && next.contacts?.includes(h as Ball)) {
          for (const way of [-1, 1]) for (let j = n + way; b.poses[j]?.contacts?.includes(h as Ball); j += way) b.poses[j] = { ...b.poses[j], balls: { ...b.poses[j].balls, [h]: next.balls[h as Ball] } };
        }
        b.poses[n] = next;
      }),
    );
  };

  /** Drag a ball: the nearest key pose of the selected beat takes the change. */
  const onBall = (el: AnimElement) => (ball: Ball, e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    if (view.look === "body" || beat?.el !== el.id) {
      if (view.sel?.kind === "element" && view.sel.id === el.id) onBase(el)(e);
      else if (view.look !== "body") view.set({ ball });
      return;
    }
    view.set({ ball });
    // Its drawings are pulled by their handles.
    if (beat.rig) return;
    if (beat.poses && !beat.free?.balls[ball]) return onHandle(ball, e);
    const now = usePlayer.getState().t;
    const t = now - beat.start;
    const m = moveOf(beat.move);
    // Steps, arm moves and speech have no whole-body key poses to pull at: pulling a ball draws that beat free.
    if (beat.free || m.gait || m.region !== "body") {
      const dur = phases(beat).dur;
      const o = originOf(compiled, beat);
      const drawn = beat.free ?? freeFrom(compiled, beat);
      if (!o || !drawn || t < -0.02 || t > dur + 0.02) return;
      const list = drawn.balls[ball] ?? [];
      const u = Math.min(1, Math.max(0.01, t / dur));
      const near = list.reduce((a, k, i) => (Math.abs(k.t - u) < Math.abs((list[a]?.t ?? 9) - u) ? i : a), 0);
      const own = list.length && Math.abs(list[near].t - u) * dur < 0.055;
      const at = own ? beat.start + list[near].t * dur : now;
      if (own) usePlayer.getState().seek(at);
      const p = ballAt(compiled, el.id, ball, at);
      const local = (w: Vec3) => rotY([w[0] - o.root[0], w[1] - o.root[1], w[2] - o.root[2]], -o.yaw).map((v) => v / o.height) as Vec3;
      drag(e, p, false, (d) =>
        live((doc) => {
          const b = doc.beats.find((x) => x.id === beat.id);
          if (!b) return;
          const key = { t: own ? list[near].t : u, p: local([p[0] + d[0], p[1] + d[1], p[2] + d[2]]) };
          const keys = own ? list.map((k, i) => (i === near ? key : k)) : [...list, key].sort((a, c) => a.t - c.t);
          setFree(b, { ...drawn, balls: { ...drawn.balls, [ball]: keys } });
        }),
      );
      return;
    }
    const keys = compiled.keys.get(beat.id) ?? [];
    const key = keys.reduce((a, k) => (Math.abs(k.t - t) < Math.abs(a.t - t) ? k : a), keys[0]);
    if (!key) return;
    const was = beat.edits?.[key.name]?.[ball] ?? [0, 0, 0];
    usePlayer.getState().seek(beat.start + key.t);
    drag(e, ballAt(compiled, el.id, ball, beat.start + key.t), false, (d) =>
      live((doc) => {
        const b = doc.beats.find((x) => x.id === beat.id);
        if (!b) return;
        b.edits = { ...b.edits, [key.name]: { ...b.edits?.[key.name], [ball]: [was[0] + d[0], was[1] + d[1], was[2] + d[2]] } };
      }),
    );
  };
  /** Drag an element over the ground: where it stands when the shot opens. */
  const onBase = (el: AnimElement) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || view.sel?.kind !== "element" || view.sel.id !== el.id || el.attach) return;
    const shot = heldShot(doc, usePlayer.getState().t);
    const mark = shot?.marks[el.id];
    const from = mark?.pos ?? el.pos;
    drag(e, from, true, (d) =>
      live((doc) => {
        const to: Vec3 = [from[0] + d[0], from[1], from[2] + d[2]];
        const m = mark && doc.shots.find((s) => s.id === shot!.id)?.marks[el.id];
        const x = doc.elements.find((x) => x.id === el.id);
        if (m) m.pos = to;
        else if (x) x.pos = to;
      }),
    );
  };

  const sky = dots ? "#000000" : (env?.horizonColor ?? env?.skyColor ?? doc.sky);
  return (
    <>
      <color attach="background" args={[sky]} />
      {dots ? null : (
        <>
          <fog attach="fog" args={env?.horizonColor ? [sky, 24, 68] : [sky, 22, 60]} />
          <hemisphereLight args={env?.horizonColor ? [env.skyColor, env.horizonColor, 2.7] : ["#ffffff", "#b9c79f", 1.5]} />
          {env?.horizonColor && !mainPicture(env) ? <SkyDome top={env.skyColor} low={env.horizonColor} /> : null}
          <directionalLight position={[5, 11, 8]} color={env?.horizonColor ? "#ffe6c9" : "#ffffff"} intensity={2.1} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} shadow-bias={-0.0006} shadow-normalBias={0.03} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={(e) => e.delta <= 4 && letGo()}>
            <circleGeometry args={[70, 48]} />
            <meshStandardMaterial color={env?.floorColor ?? doc.floor} roughness={1} />
          </mesh>
          {env && mainPicture(env) ? <Backdrop url={mainPicture(env)!} /> : null}
          {view.camera === "free" ? <gridHelper args={[40, 40, "#7ea04c", "#a9bf83"]} position={[0, 0.004, 0]} /> : null}
          {env?.objects.map((o) => (
            <PrimitiveMesh key={o.id} shape={o.shape} color={o.color} emissive={o.glow ? o.color : undefined} position={o.position} rotation={[o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG]} scale={o.shape === "plane" ? [o.scale[0], o.scale[1], 1] : o.scale} />
          ))}
        </>
      )}
      {doc.elements.map((el) => {
        const selected = view.sel?.kind === "element" && view.sel.id === el.id;
        const onSelect = () => useView.getState().set({ sel: { kind: "element", id: el.id }, ball: null });
        if (el.kind === "character") return <Entrance key={el.id} el={el} always={selected}><BallBody el={el} wear={el.wear ?? wearOf(project.characters.find((c) => c.id === el.refId), project.characters.findIndex((c) => c.id === el.refId))} selected={selected} onSelect={() => (view.look === "body" || beat?.el !== el.id ? onSelect() : undefined)} onBallDown={onBall(el)} /></Entrance>;
        return dots && !el.attach ? null : <Prop key={el.id} el={el} selected={selected} onSelect={onSelect} onDown={onBase(el)} />;
      })}
      <RigHandles drag={drag} />
      <Ghosts />
      <InBetweens />
      <PoseHandles onDown={(h, _, e) => onHandle(h, e)} />
      <Ghost />
      {hasReference(project.id) && view.reference ? <Reference /> : null}
      <Arcs />
      <SunFollows />
    </>
  );
}

/** Whoever comes in later is not there yet, unless they are being worked on. */
function Entrance({ el, always, children }: { el: AnimElement; always: boolean; children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  const { doc } = useEditorApi();
  useFrame(() => {
    if (ref.current) ref.current.visible = always || onStage(doc, el, usePlayer.getState().t);
  });
  return <group ref={ref}>{children}</group>;
}

/** A sky that changes from the ground up, for a sunset or a night. */
function SkyDome({ top, low }: { top: string; low: string }) {
  const ref = useRef<Mesh>(null);
  const map = useMemo(() => {
    const [a, b] = [new Color(low), new Color(top)];
    const px = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) {
      const c = a.clone().lerp(b, Math.min(1, Math.max(0, (i / 63 - 0.5) / 0.13))).convertLinearToSRGB();
      px.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
    }
    const t = new DataTexture(px, 1, 64);
    t.colorSpace = SRGBColorSpace;
    t.magFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  }, [top, low]);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ camera }) => ref.current?.position.copy(camera.position));
  return (
    <mesh ref={ref} raycast={() => null} renderOrder={-10}>
      <sphereGeometry args={[64, 24, 24]} />
      <meshBasicMaterial map={map} side={BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** The picture of the place, far behind the stage all the way round, so any shot has it at its back. */
function Backdrop({ url }: { url: string }) {
  const ref = useRef<Mesh>(null);
  const [map, setMap] = useState<Texture | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let gone = false;
    let made: Texture | undefined;
    new TextureLoader().load(url, (t) => {
      if (gone) return t.dispose();
      made = t;
      t.colorSpace = SRGBColorSpace;
      // Four times round, every other one mirrored, so the edges always meet.
      t.wrapS = MirroredRepeatWrapping;
      t.repeat.set(4, 1);
      setMap(t);
      invalidate();
    }, undefined, () => {});
    return () => {
      gone = true;
      made?.dispose();
      setMap(null);
    };
  }, [url, invalidate]);
  useFrame(({ camera }) => ref.current?.position.set(camera.position.x, height * 0.28, camera.position.z));
  const img = map?.image as { width: number; height: number } | undefined;
  const R = 62;
  const height = img?.width ? ((Math.PI / 2) * R * img.height) / img.width : 1;
  return map ? (
    <mesh ref={ref} raycast={() => null}>
      <cylinderGeometry args={[R, R, height, 64, 1, true]} />
      <meshBasicMaterial map={map} side={BackSide} fog={false} toneMapped={false} depthWrite={false} />
    </mesh>
  ) : null;
}

/** For the camera: where held drawings stand. Nothing when everything moves, so it can ride along a little late. */
const stopped = (doc: AnimDoc) => (doc.hold || doc.beats.some((b) => b.held) ? (id: string, t: number) => heldTime(doc, t, id) : undefined);

/** Keeps the light on whoever the shot is about, so shadows stay sharp far from the middle of the world. */
function SunFollows() {
  const { compiled, doc } = useEditorApi();
  const scene = useThree((s) => s.scene);
  useFrame(() => {
    const t = usePlayer.getState().t;
    const id = heldShot(doc, t)?.on[0] ?? doc.elements.find((e) => e.kind === "character")?.id;
    const b = id ? bodyAt(compiled, id, heldTime(doc, t, id)) : null;
    if (!b) return;
    scene.traverse((o) => {
      const l = o as import("three").DirectionalLight;
      if (!l.isDirectionalLight) return;
      l.position.set(b.root[0] + 5, 11, b.root[2] + 8);
      l.target.position.set(b.root[0], 0, b.root[2]);
      l.target.updateMatrixWorld();
    });
  });
  return null;
}

export function Stage3D({ className, children }: { className?: string; children?: React.ReactNode }) {
  const { aspect } = useEditorApi();
  const free = useView((s) => s.camera === "free");
  const orbit = useView((s) => s.orbit);
  const thirds = useView((s) => s.thirds || s.mode === "layout");
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const n = box.current;
    if (!n) return;
    const fit = () => {
      const { width: w, height: h } = n.getBoundingClientRect();
      setSize(free ? [w, h] : w / h > aspect ? [h * aspect, h] : [w, w / aspect]);
    };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(n);
    return () => o.disconnect();
  }, [aspect, free]);
  return (
    <div className={cn("flex-col", className)} onClick={(e) => e.target === e.currentTarget && letGo()}>
      <div ref={box} className="flex min-h-0 min-w-0 flex-1" onClick={(e) => e.target === e.currentTarget && letGo()}>
      <div data-stage className="relative m-auto overflow-hidden rounded-[18px] bg-black shadow-card" style={{ width: size[0], height: size[1] }}>
        {size[0] ? (
          <Canvas shadows="percentage" frameloop="demand" dpr={[1, 2]} camera={{ position: [3, 2.2, 8], fov: 40, near: 0.05, far: 200 }} gl={{ preserveDrawingBuffer: true, antialias: true }} onPointerMissed={(e) => e.type === "click" && letGo()}>
            <Clock />
            <ShotCamera />
            <World />
          </Canvas>
        ) : null}
        {children}
        <PoseBar />
        {orbit ? (
          <button onClick={() => useView.getState().set({ orbit: false })} className="absolute left-3 top-3 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-foreground shadow-card hover:bg-white">
            Back to the shot camera
          </button>
        ) : null}
        {thirds && !free && !orbit ? (
          <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 3 3" preserveAspectRatio="none" aria-hidden>
            {[1, 2].map((i) => (
              <g key={i} stroke="#fff" strokeOpacity={0.7} strokeWidth={1}>
                <line x1={i} y1={0} x2={i} y2={3} vectorEffect="non-scaling-stroke" />
                <line x1={0} y1={i} x2={3} y2={i} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
        ) : null}
      </div>
      </div>
      <RigBar />
    </div>
  );
}

/** Switches the pose tool on, and says which part of the body it works on. */
function PoseBar() {
  const { compiled, doc, edit } = useEditorApi();
  const { sel, layer, mode, set } = useView();
  const editing = useView((s) => s.editing);
  const playing = usePlayer((s) => s.playing);
  const beat = sel?.kind === "beat" ? doc.beats.find((b) => b.id === sel.id) : undefined;
  const el = doc.elements.find((e) => e.id === beat?.el);
  if (!editing || mode !== "action" || !beat || beat.rig || el?.kind !== "character" || !canPose(beat)) return null;
  const open = (l: PoseLayer) => {
    let poses = beat.poses;
    if (!poses) {
      // Any other motion is first told again in a few poses.
      const made = posesFrom(compiled, beat);
      if (!made) return;
      poses = made;
      edit((d) => {
        const b = d.beats.find((x) => x.id === beat.id);
        if (b) setPoses(b, made);
      });
    }
    usePlayer.getState().play(false);
    const now = usePlayer.getState().t - beat.start;
    const near = poses.reduce((a, k) => (Math.abs(k.t * beat.dur - now) < Math.abs(a.t * beat.dur - now) ? k : a), poses[0]);
    usePlayer.getState().seek(beat.start + near.t * beat.dur);
    set({ layer: l, pose: near.id, handle: null, look: "body" });
  };
  return (
    <div className="absolute inset-x-0 bottom-2 flex justify-center">
      <div role="radiogroup" aria-label="Pose tool" className="flex max-w-[96%] gap-0.5 rounded-xl bg-white/95 p-1 shadow-card">
        {layer ? null : (
          <button onClick={() => open("body")} className="h-7 rounded-lg px-3 text-xs font-bold text-foreground hover:bg-black/5">
            Pose tool
          </button>
        )}
        {layer
          ? POSE_LAYERS.map((l) => (
              <button key={l} role="radio" aria-checked={layer === l} onClick={() => open(l)} className={cn("h-7 truncate rounded-lg px-2.5 text-xs font-bold", layer === l && !playing ? "bg-brand-700 text-white" : "text-foreground/80 hover:bg-black/5")}>
                {POSE_LAYER_LABEL[l]}
              </button>
            ))
          : null}
        {layer ? (
          <button onClick={() => set({ layer: null, handle: null })} className="h-7 rounded-lg px-2.5 text-xs font-bold text-foreground/70 hover:bg-black/5">
            Done
          </button>
        ) : null}
      </div>
    </div>
  );
}
